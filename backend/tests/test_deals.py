from datetime import timedelta
from decimal import Decimal

import anyio
import httpx
import pytest
from sqlalchemy import select

from test_debt_reminders import _Chat
from test_debts import OTHER, OWNER, _client, _h, _setup

from app.bot.state import reset_memory_bot_states
from app.core.config import settings
from app.core.redis import reset_memory_rate_limits
from app.db.session import AsyncSessionLocal
from app.models.core import FeatureFlag
from app.models.shop import Shop, ShopOrder, ShopOrderItem, ShopProduct
from app.services.debts import today_tashkent
from app.services.receipt import format_order_receipt_html
from app.workers.scheduler import run_deal_updates

BUYER = 73001
SHOP = "/shops/nasiya-shop"


def _day(offset: int) -> str:
    return (today_tashkent() + timedelta(days=offset)).isoformat()


async def _set_mode(mode: str) -> None:
    async with AsyncSessionLocal() as db:
        await db.merge(FeatureFlag(key="product_deals", mode=mode))
        await db.commit()


async def _start(client: httpx.AsyncClient) -> None:
    await _setup(client)
    await _set_mode("all")


async def _create(client: httpx.AsyncClient, **extra) -> httpx.Response:
    body = {"name": "Tort", "price": 80000, "compare_at_price": 100000, **extra}
    return await client.post(f"{SHOP}/products", headers=_h(OWNER), json=body)


async def _patch(client: httpx.AsyncClient, product_id: int, **body) -> httpx.Response:
    return await client.patch(f"{SHOP}/products/{product_id}", headers=_h(OWNER), json=body)


async def _storefront(client: httpx.AsyncClient) -> dict[int, dict]:
    resp = await client.get(SHOP, headers=_h(BUYER))
    return {p["id"]: p for p in resp.json()["products"]}


async def _order(client: httpx.AsyncClient, product_id: int, **item) -> httpx.Response:
    reset_memory_rate_limits()
    return await client.post(
        f"{SHOP}/orders",
        headers=_h(BUYER),
        json={
            "items": [{"product_id": product_id, "quantity": 2, **item}],
            "pickup_type": "pickup",
            "customer_name": "Xaridor",
            "customer_phone": "+998901234567",
        },
    )


async def _age(product_id: int, days: int) -> None:
    """Sanalarni orqaga suradi: `days` kun o'tgandek."""
    async with AsyncSessionLocal() as db:
        product = await db.get(ShopProduct, product_id)
        for field in ("discount_ends_on", "expires_on"):
            value = getattr(product, field)
            if value:
                setattr(product, field, value - timedelta(days=days))
        await db.commit()


@pytest.fixture(autouse=True)
def _no_admins(monkeypatch):
    monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", "")
    reset_memory_bot_states()


@pytest.mark.parametrize(
    ("extra", "code"),
    [
        ({"discount_reason": "season_end"}, 201),
        ({"discount_reason": "season_end", "discount_ends_on": 0}, 201),
        ({"discount_ends_on": 3}, 201),
        ({"discount_reason": "defect", "discount_note": "Qopqog'i tirnalgan"}, 201),
        ({"discount_reason": "expiring", "expires_on": 0}, 201),
        ({"discount_reason": "defect"}, 400),
        ({"discount_reason": "defect", "discount_note": "   "}, 400),
        ({"discount_reason": "other"}, 400),
        ({"discount_reason": "expiring"}, 400),
        ({"discount_reason": "expiring", "expires_on": -1}, 400),
        ({"discount_ends_on": -1}, 400),
        ({"discount_reason": "season_end", "compare_at_price": None}, 400),
        ({"discount_reason": "sovga"}, 422),
    ],
)
def test_reason_rules(extra, code):
    async def scenario():
        async with _client() as client:
            await _start(client)
            body = {k: _day(v) if isinstance(v, int) else v for k, v in extra.items()}
            resp = await _create(client, **body)
            assert resp.status_code == code
            if code == 201:
                assert all(resp.json()[k] == v for k, v in body.items())

    anyio.run(scenario)


def test_update_keeps_deal_consistent():
    async def scenario():
        async with _client() as client:
            await _start(client)
            pid = (
                await _create(client, discount_reason="expiring", expires_on=_day(2))
            ).json()["id"]
            # Boshqa maydon o'zgarsa, sabab saqlanadi
            assert (await _patch(client, pid, name="Yangi")).json()["discount_reason"] == "expiring"
            # Sabab o'zgarsa, yaroqlilik sanasi olib tashlanadi
            p = (await _patch(client, pid, discount_reason="last_items", discount_ends_on=_day(1))).json()
            assert (p["expires_on"], p["discount_ends_on"]) == (None, _day(1))
            assert (await _patch(client, pid, discount_reason="defect")).status_code == 400
            # Chegirma tugasa, sabab ham ketadi
            p = (await _patch(client, pid, price=100000)).json()
            assert [p[k] for k in ("compare_at_price", "discount_reason", "discount_ends_on")] == [None] * 3
            assert (await _patch(client, pid, discount_reason="season_end")).status_code == 400

    anyio.run(scenario)


def test_discount_ends_and_price_returns():
    async def scenario():
        async with _client() as client:
            await _start(client)
            ids = [
                (await _create(client, discount_reason="season_end", discount_ends_on=_day(0))).json()["id"]
                for _ in range(3)
            ]
            assert await run_deal_updates() == 0  # oxirgi kuni hali amal qiladi
            assert (await _order(client, ids[0], expected_price=80000)).status_code == 201

            # Buyurtma: vazifa hali ishlamagan bo'lsa ham eski narx qaytadi, xaridor bexabar qolmaydi
            await _age(ids[0], 1)
            stale = await _order(client, ids[0], expected_price=80000)
            assert stale.status_code == 409 and "100 000 so'm" in stale.json()["detail"]
            fresh = await _order(client, ids[0], expected_price=100000)
            assert Decimal(fresh.json()["total_amount"]) == 200000
            assert fresh.json()["items"][0]["discount_info"] is None

            await _age(ids[1], 1)
            p = (await _storefront(client))[ids[1]]
            assert (Decimal(p["price"]), p["compare_at_price"], p["discount_reason"]) == (100000, None, None)

            await _age(ids[2], 1)
            assert await run_deal_updates() == 1
            await _create(client, name="Botdagi", discount_reason="season_end", discount_ends_on=_day(0))
            await _age(ids[2] + 1, 1)
            menu = (await _Chat().tap(BUYER, "buyer:shop:1"))[0]
            assert "Botdagi — <b>100,000 so'm</b>" in menu
            assert await run_deal_updates() == 0

    anyio.run(scenario)


def test_expired_product_leaves_sale():
    async def scenario():
        async with _client() as client:
            await _start(client)
            pid = (await _create(client, discount_reason="expiring", expires_on=_day(0))).json()["id"]
            info = (await _order(client, pid)).json()["items"][0]["discount_info"]
            assert info == f"Muddati yaqin ({today_tashkent():%d.%m.%Y} gacha)"

            await _age(pid, 1)
            assert (await _order(client, pid)).status_code == 400
            p = (await _storefront(client))[pid]
            assert p["is_available"] is False and Decimal(p["price"]) == 80000

            # Sana yangilanmaguncha sotuvga qaytmaydi: ilovada ham, botda ham
            assert (await _patch(client, pid, is_available=True)).status_code == 400
            chat = _Chat()
            text, _ = await chat.tap(OWNER, f"sm:prod:{pid}")
            assert "Muddati yaqin" in text
            assert await chat.tap(OWNER, f"sm:ptoggle:{pid}") == ("", [])
            assert (await _patch(client, pid, name="Tort 2")).status_code == 200
            ok = await _patch(client, pid, is_available=True, expires_on=_day(5))
            assert ok.status_code == 200 and ok.json()["is_available"] is True

    anyio.run(scenario)


def test_reason_in_order_receipt_and_bot():
    async def scenario():
        async with _client() as client:
            await _start(client)
            pid = (
                await _create(client, discount_reason="defect", discount_note="Qirrasi <singan>")
            ).json()["id"]
            order_id = (await _order(client, pid)).json()["id"]
            # Mahsulot keyin o'zgarsa ham buyurtmadagi sabab qoladi
            await _patch(client, pid, discount_note="Boshqa gap")
            mine = (await client.get("/my-orders", headers=_h(BUYER))).json()
            assert mine[0]["items"][0]["discount_info"] == "Kichik nuqson: Qirrasi <singan>"
            async with AsyncSessionLocal() as db:
                items = (await db.execute(select(ShopOrderItem))).scalars().all()
                text = format_order_receipt_html(
                    await db.get(Shop, 1), await db.get(ShopOrder, order_id), list(items)
                )
            assert "🏷 Kichik nuqson: Qirrasi &lt;singan&gt;" in text

            chat = _Chat()
            assert "🏷 Kichik nuqson" in (await chat.tap(BUYER, "buyer:shop:1"))[0]

            # Botda narx eski narxdan oshirilsa, chegirma tugaydi
            await _patch(client, pid, discount_reason="season_end", discount_ends_on=_day(1))
            await chat.tap(OWNER, f"sm:pedit_price:{pid}")
            await chat.say(OWNER, "150000")
            await _age(pid, 5)
            p = (await _storefront(client))[pid]
            assert (Decimal(p["price"]), p["discount_reason"]) == (150000, None)

    anyio.run(scenario)


def test_switched_off_feature_changes_nothing():
    async def scenario():
        async with _client() as client:
            await _start(client)
            ended = (await _create(client, discount_reason="season_end", discount_ends_on=_day(0))).json()["id"]
            expired = (await _create(client, discount_reason="expiring", expires_on=_day(0))).json()["id"]
            await _age(ended, 1)
            await _age(expired, 1)
            await _set_mode("off")

            assert await run_deal_updates() == 0
            products = await _storefront(client)
            assert Decimal(products[ended]["price"]) == 80000
            assert products[expired]["is_available"] is True
            for p in products.values():
                assert [p[k] for k in ("discount_reason", "discount_ends_on", "expires_on")] == [None] * 3
            assert (await _create(client, discount_reason="season_end")).status_code == 404
            assert (await _create(client)).status_code == 201
            order = await _order(client, ended, expected_price=1)
            assert order.status_code == 201 and order.json()["items"][0]["discount_info"] is None

    anyio.run(scenario)


def test_admin_mode_works_per_shop_owner(monkeypatch):
    monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", str(OWNER))

    async def scenario():
        async with _client() as client:
            await _start(client)
            await _set_mode("admin")
            pid = (await _create(client, discount_reason="last_items")).json()["id"]
            # Xaridor admin emas, lekin admin do'konidagi sababni ko'radi
            assert (await _storefront(client))[pid]["discount_reason"] == "last_items"
            resp = await client.post(
                "/shops/boshqa-shop/products",
                headers=_h(OTHER),
                json={"name": "X", "price": 1, "compare_at_price": 2, "discount_reason": "last_items"},
            )
            assert resp.status_code == 404

    anyio.run(scenario)
