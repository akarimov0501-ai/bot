from datetime import date, timedelta
from decimal import Decimal

import anyio
import pytest
from sqlalchemy import update

from test_debt_customers import _Chat
from test_debts import OPERATOR, OTHER, OWNER, _client, _h, _setup

from app.bot.state import reset_memory_bot_states
from app.core.config import settings
from app.core.redis import reset_memory_rate_limits
from app.db.session import AsyncSessionLocal
from app.models.core import FeatureFlag
from app.models.shop import Shop, ShopOrder, ShopOrderItem, ShopProduct
from app.services import discounts
from app.services.receipt import format_order_receipt_html

SHOP = "/shops/nasiya-shop"
TODAY = date(2026, 12, 23)


@pytest.fixture(autouse=True)
def _clean(monkeypatch):
    monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", "")
    monkeypatch.setattr(discounts, "today", lambda: TODAY)
    reset_memory_rate_limits()
    reset_memory_bot_states()


async def _set_mode(mode: str) -> None:
    async with AsyncSessionLocal() as db:
        await db.merge(FeatureFlag(key="discount_reason", mode=mode))
        await db.commit()


async def _start(client, mode: str = "all") -> None:
    await _setup(client)
    await _set_mode(mode)


def _product(**extra) -> dict:
    return {"name": "Kefir", "price": 8000, "compare_at_price": 12000, **extra}


async def _add(client, **extra) -> dict:
    resp = await client.post(f"{SHOP}/products", headers=_h(OWNER), json=_product(**extra))
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _patch(client, product_id: int, user: int = OWNER, **fields):
    return await client.patch(f"{SHOP}/products/{product_id}", headers=_h(user), json=fields)


async def _shown(client, product_id: int) -> dict:
    products = (await client.get(SHOP)).json()["products"]
    return next(p for p in products if p["id"] == product_id)


async def _order(client, product_id: int):
    return await client.post(
        f"{SHOP}/orders",
        headers=_h(OTHER),
        json={
            "items": [{"product_id": product_id, "quantity": 2}],
            "pickup_type": "pickup",
            "customer_name": "Xaridor",
            "customer_phone": "+998901112233",
        },
    )


def _iso(days: int) -> str:
    return (TODAY + timedelta(days=days)).isoformat()


@pytest.mark.parametrize(
    "fields, expected",
    [
        ({"discount_reason": "season_end"}, "Mavsum oxiri"),
        ({"discount_reason": "defect", "discount_note": " qopqog'i chizilgan "}, "Kichik nuqson: qopqog'i chizilgan"),
        ({"discount_reason": "other", "discount_note": "Ko'chib ketyapmiz"}, "Ko'chib ketyapmiz"),
        ({"discount_reason": "expiring", "best_before": _iso(2)}, "Muddati yaqin: 25.12.2026 gacha yaroqli"),
        (
            {"discount_reason": "expiring", "best_before": _iso(0), "discount_note": "2 dona"},
            "Muddati yaqin: 23.12.2026 gacha yaroqli, 2 dona",
        ),
    ],
)
def test_reason_is_shown_to_buyer(fields, expected):
    async def scenario():
        async with _client() as client:
            await _start(client)
            created = await _add(client, **fields)
            assert created["discount_text"] == expected
            assert (await _shown(client, created["id"]))["discount_text"] == expected

    anyio.run(scenario)


@pytest.mark.parametrize(
    "fields",
    [
        {"discount_reason": "defect"},
        {"discount_reason": "defect", "discount_note": "   "},
        {"discount_reason": "other"},
        {"discount_reason": "expiring"},
        {"discount_reason": "expiring", "best_before": _iso(-1)},
        {"discount_ends_on": _iso(-1)},
        {"discount_reason": "season_end", "compare_at_price": None},
        {"discount_ends_on": _iso(3), "compare_at_price": None},
    ],
)
def test_incomplete_discount_is_rejected(fields):
    async def scenario():
        async with _client() as client:
            await _start(client)
            resp = await client.post(f"{SHOP}/products", headers=_h(OWNER), json=_product(**fields))
            assert resp.status_code == 400

    anyio.run(scenario)


def test_edit_keeps_or_clears_reason():
    async def scenario():
        async with _client() as client:
            await _start(client)
            pid = (await _add(client, discount_reason="expiring", best_before=_iso(2)))["id"]

            kept = (await _patch(client, pid, name="Kefir 1 l")).json()
            assert (kept["discount_reason"], kept["best_before"]) == ("expiring", _iso(2))

            # Boshqa sababga o'tganda yaroqlilik sanasi qolib ketmaydi
            changed = (await _patch(client, pid, discount_reason="last_items")).json()
            assert (changed["discount_text"], changed["best_before"]) == ("Oxirgi donalar", None)

            # Chegirma olib tashlansa, sabab ham ketadi
            await _patch(client, pid, discount_ends_on=_iso(5))
            cleared = (await _patch(client, pid, price=12000)).json()
            assert cleared["compare_at_price"] is None
            assert all(cleared[f] is None for f in discounts.DISCOUNT_FIELDS)

            assert (await _patch(client, pid, discount_reason="season_end")).status_code == 400

    anyio.run(scenario)


def test_price_returns_after_discount_ends(monkeypatch):
    async def scenario():
        async with _client() as client:
            await _start(client)
            pid = (await _add(client, discount_reason="season_end", discount_ends_on=_iso(1)))["id"]
            other = (await _add(client, name="Muddatsiz"))["id"]

            monkeypatch.setattr(discounts, "today", lambda: TODAY + timedelta(days=1))
            assert Decimal((await _shown(client, pid))["price"]) == 8000

            # Vitrina ochilmagan bo'lsa ham, buyurtma eski narxda olinadi
            monkeypatch.setattr(discounts, "today", lambda: TODAY + timedelta(days=2))
            order = (await _order(client, pid)).json()
            assert Decimal(order["total_amount"]) == 24000
            assert order["items"][0]["discount_text"] is None

            shown = await _shown(client, pid)
            assert (Decimal(shown["price"]), shown["compare_at_price"]) == (12000, None)
            assert shown["discount_reason"] is None and shown["discount_ends_on"] is None
            assert Decimal((await _shown(client, other))["price"]) == 8000

    anyio.run(scenario)


@pytest.mark.parametrize("mode", ["all", "off"])
def test_expired_product_is_withdrawn(monkeypatch, mode):
    async def scenario():
        async with _client() as client:
            await _start(client)
            pid = (await _add(client, discount_reason="expiring", best_before=_iso(0)))["id"]
            assert (await _shown(client, pid))["is_available"] is True

            await _set_mode(mode)
            monkeypatch.setattr(discounts, "today", lambda: TODAY + timedelta(days=1))
            assert (await _order(client, pid)).status_code == 400
            assert (await _shown(client, pid))["is_available"] is False

            # Sana yangilanmaguncha saytda ham, botda ham qayta sotuvga chiqmaydi
            assert (await _patch(client, pid, is_available=True)).status_code == 400
            text, _ = await _Chat().tap(OWNER, f"sm:ptoggle:{pid}")
            assert text.startswith("ALERT: ") and "yaroqlilik muddati" in text

            if mode == "all":
                renewed = await _patch(client, pid, best_before=_iso(9), is_available=True)
                assert renewed.json()["is_available"] is True
            else:
                cleared = await _patch(client, pid, compare_at_price=None, is_available=True)
                assert cleared.json()["is_available"] is True

    anyio.run(scenario)


def test_reason_is_kept_in_order_and_receipt():
    async def scenario():
        async with _client() as client:
            await _start(client)
            pid = (await _add(client, discount_reason="defect", discount_note="<b>chizilgan</b>"))["id"]
            order = (await _order(client, pid)).json()
            await _patch(client, pid, compare_at_price=None)

            orders = (await client.get(f"{SHOP}/orders", headers=_h(OWNER))).json()
            assert orders[0]["items"][0]["discount_text"] == "Kichik nuqson: <b>chizilgan</b>"

            async with AsyncSessionLocal() as db:
                saved = await db.get(ShopOrder, order["id"])
                shop = await db.get(Shop, saved.shop_id)
                item = await db.get(ShopOrderItem, order["items"][0]["id"])
                receipt = format_order_receipt_html(shop, saved, [item])
            assert "🏷 <i>Kichik nuqson: &lt;b&gt;chizilgan&lt;/b&gt;</i>" in receipt

    anyio.run(scenario)


def test_feature_modes(monkeypatch):
    async def scenario():
        async with _client() as client:
            await _start(client)
            pid = (await _add(client, discount_reason="season_end"))["id"]

            await _set_mode("off")
            shown = await _shown(client, pid)
            assert shown["discount_text"] is None and shown["discount_reason"] is None
            assert Decimal(shown["compare_at_price"]) == 12000
            assert (await _order(client, pid)).json()["items"][0]["discount_text"] is None
            assert (await _patch(client, pid, discount_reason="display")).status_code == 404
            # Eski turdagi chegirma o'zgarishsiz ishlaydi, saqlangan sabab yo'qolmaydi
            assert (await _patch(client, pid, price=9000)).status_code == 200

            # Admin o'z do'konida sinaydi, uning xaridori ham ko'radi, boshqa do'kon esa yo'q
            await _set_mode("admin")
            assert (await _shown(client, pid))["discount_text"] is None
            monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", str(OWNER))
            assert (await _shown(client, pid))["discount_text"] == "Mavsum oxiri"

    anyio.run(scenario)


def test_operator_cannot_change_discount():
    async def scenario():
        async with _client() as client:
            await _start(client)
            pid = (await _add(client, discount_reason="season_end"))["id"]
            await client.get("/me", headers=_h(OPERATOR))
            added = await client.post(
                f"{SHOP}/staff", headers=_h(OWNER), json={"telegram_id": OPERATOR, "role": "operator"}
            )
            assert added.status_code == 201
            assert (await _patch(client, pid, OPERATOR, discount_reason="display")).status_code == 403
            assert (await _patch(client, pid, OPERATOR, is_available=False)).status_code == 200

    anyio.run(scenario)


def test_bot_price_edit_drops_outdated_discount():
    async def scenario():
        async with _client() as client:
            await _start(client)
            pid = (await _add(client, discount_reason="season_end", discount_ends_on=_iso(5)))["id"]
            chat = _Chat()

            await chat.tap(OWNER, f"sm:pedit_price:{pid}")
            await chat.say(OWNER, "7000")
            assert (await _shown(client, pid))["discount_reason"] == "season_end"

            # Yangi narx eski narxdan baland: chegirma tugash kunida narx tushib ketmasligi kerak
            await chat.tap(OWNER, f"sm:pedit_price:{pid}")
            await chat.say(OWNER, "15000")
            shown = await _shown(client, pid)
            assert Decimal(shown["price"]) == 15000
            assert shown["compare_at_price"] is None and shown["discount_ends_on"] is None

    anyio.run(scenario)


def test_due_dates_touch_only_own_shop():
    async def scenario():
        async with _client() as client:
            await _start(client)
            pid = (await _add(client))["id"]
            async with AsyncSessionLocal() as db:
                await db.execute(update(ShopProduct).values(discount_ends_on=TODAY - timedelta(days=1)))
                await db.commit()
                await discounts.apply_due_dates(db, shop_id=2)
            async with AsyncSessionLocal() as db:
                assert (await db.get(ShopProduct, pid)).price == 8000

    anyio.run(scenario)
