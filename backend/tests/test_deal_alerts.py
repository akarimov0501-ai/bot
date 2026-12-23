from datetime import timedelta

import anyio
import httpx
import pytest
from sqlalchemy import select, update

from test_debt_reminders import _Chat
from test_debts import _client, _h
from test_market import BUYER, CAKES, HIDDEN, MEAT, _add, _find, _set_mode, _start

from app.bot.state import reset_memory_bot_states
from app.core.config import settings
from app.db.base import utcnow
from app.db.session import AsyncSessionLocal
from app.models.shop import DealAlert, Shop, ShopProduct
from app.workers.scheduler import send_deal_alerts

FERGANA, TASHKENT = "Farg'ona viloyati", "Toshkent shahri"
DEAL = {"compare_at_price": 100000, "discount_reason": "season_end"}


@pytest.fixture
def outbox(monkeypatch) -> list[tuple[int, str, str]]:
    sent: list[tuple[int, str, str]] = []

    async def message(telegram_id, text, reply_markup=None):
        sent.append((telegram_id, text, reply_markup.inline_keyboard[0][0].web_app.url))
        return True

    monkeypatch.setattr("app.workers.scheduler.send_main_bot_message", message)
    return sent


@pytest.fixture(autouse=True)
def _no_admins(monkeypatch):
    monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", "")
    reset_memory_bot_states()


async def _begin(client: httpx.AsyncClient) -> None:
    await _start(client)
    await _set_mode("market_deals", "all")


async def _subscribe(client: httpx.AsyncClient, who: int, region: str, district=None) -> httpx.Response:
    return await client.put("/market/alert", headers=_h(who), json={"region": region, "district": district})


async def _patch(client: httpx.AsyncClient, owner: int, slug: str, pid: int, **body) -> None:
    resp = await client.patch(f"/shops/{slug}/products/{pid}", headers=_h(owner), json=body)
    assert resp.status_code == 200, resp.text


async def _shift(days: int) -> None:
    """`days` kun o'tgandek: chegirma va xabar vaqtlari orqaga suriladi."""
    async with AsyncSessionLocal() as db:
        for product in (await db.execute(select(ShopProduct))).scalars():
            if product.discounted_at:
                product.discounted_at -= timedelta(days=days)
        for alert in (await db.execute(select(DealAlert))).scalars():
            alert.seen_until -= timedelta(days=days)
        await db.commit()


def test_deals_section():
    async def scenario():
        async with _client() as client:
            await _begin(client)
            await _add(client, CAKES, "Keks", 50000, **DEAL)
            await _add(client, MEAT, "Qazi", 60000, compare_at_price=90000, discount_reason="last_items")
            await _add(client, MEAT, "Sababsiz", 60000, compare_at_price=90000)
            await _add(client, HIDDEN, "Yopiq do'kondagi", 60000, **DEAL)

            assert await _find(client, deals=True) == ["Qazi", "Keks"]
            assert await _find(client, reason="season_end") == ["Keks"]
            assert await _find(client, deals=True, region=TASHKENT, sort="cheap") == ["Qazi"]
            assert await _find(client, deals=True, q="keks") == ["Keks"]
            assert await _find(client, reason="defect") == []
            bad = await client.get("/market/products", headers=_h(BUYER), params={"reason": "x"})
            assert bad.status_code == 422

            await _set_mode("product_deals", "off")
            assert await _find(client, deals=True) == []
            await _set_mode("market_deals", "off")
            for params in ({"deals": True}, {"reason": "defect"}):
                resp = await client.get("/market/products", headers=_h(BUYER), params=params)
                assert resp.status_code == 404
            assert "Keks" in await _find(client)
            assert (await _subscribe(client, BUYER, FERGANA)).status_code == 404

    anyio.run(scenario)


def test_alert_settings():
    async def scenario():
        async with _client() as client:
            await _begin(client)
            url, me = "/market/alert", _h(BUYER)
            assert (await client.get(url, headers=me)).json() is None
            assert (await client.get(url)).status_code == 401
            assert (await _subscribe(client, BUYER, "Yo'q viloyat")).status_code == 400
            assert (await _subscribe(client, BUYER, FERGANA, "Yunusobod tumani")).status_code == 400
            assert (await _subscribe(client, BUYER, FERGANA, "")).json() == {"region": FERGANA, "district": None}
            await _subscribe(client, BUYER, TASHKENT, "Yunusobod tumani")
            saved = {"region": TASHKENT, "district": "Yunusobod tumani"}
            assert (await client.get(url, headers=me)).json() == saved
            assert (await client.delete(url, headers=me)).status_code == 204
            assert (await client.get(url, headers=me)).json() is None

            # Botdagi tugma ham o'chiradi
            await _subscribe(client, BUYER, FERGANA)
            await _Chat().tap(BUYER, "dealalert:off")
            assert (await client.get(url, headers=me)).json() is None

    anyio.run(scenario)


def test_daily_digest(outbox):
    async def scenario():
        async with _client() as client:
            await _begin(client)
            old = await _add(client, CAKES, "Eski chegirma", 50000, **DEAL)
            await _subscribe(client, BUYER, FERGANA)
            await _subscribe(client, MEAT, TASHKENT, "Chilonzor tumani")
            assert await send_deal_alerts() == 0  # yozilishdan oldingi chegirma yangi emas

            pid = await _add(client, CAKES, "Keks <mini>", 50000, **DEAL)
            await _add(client, MEAT, "Boshqa viloyat", 50000, **DEAL)
            await _add(client, HIDDEN, "Yopiq do'kon", 50000, **DEAL)
            assert await send_deal_alerts() == 1
            to, text, url = outbox.pop()
            assert to == BUYER and "deals=1" in url and "region=Farg%27ona+viloyati" in url
            assert "Keks &lt;mini&gt;" in text and "50 000 so'm" in text and "−50%" in text
            assert "Mavsum oxiri" in text and "Madina Tortlari" in text
            assert "Eski chegirma" not in text and "Boshqa viloyat" not in text and "Yopiq" not in text
            assert await send_deal_alerts() == 0

            # Sababni o'chirib qayta yozish yoki matnni tahrirlash xabarni takrorlamaydi
            for product_id in (pid, old):
                await _patch(client, CAKES, "madina", product_id, compare_at_price=None)
                await _patch(client, CAKES, "madina", product_id, **DEAL)
                await _patch(client, CAKES, "madina", product_id, discount_note="Yangi izoh")
            assert await send_deal_alerts() == 0
            await _shift(8)
            await _patch(client, CAKES, "madina", pid, compare_at_price=None)
            await _patch(client, CAKES, "madina", pid, **DEAL)
            assert await send_deal_alerts() == 1 and "Keks" in outbox.pop()[1]

    anyio.run(scenario)


def test_digest_is_short_and_fair(outbox):
    async def scenario():
        async with _client() as client:
            await _begin(client)
            async with AsyncSessionLocal() as db:
                await db.execute(update(Shop).values(region=FERGANA, is_public=True))
                await db.commit()
            await _subscribe(client, BUYER, FERGANA)
            for i in range(5):
                await _add(client, CAKES, f"Tort{i}", 90000 - i * 1000, **DEAL)
            await _add(client, MEAT, "Qazi", 95000, **DEAL)
            gone = await _add(client, MEAT, "Sotuvda yo'q", 1000, **DEAL)
            await _patch(client, MEAT, "qassob", gone, is_available=False)
            assert await send_deal_alerts() == 1
            text = outbox.pop()[1]
            shown = [name for name in ("Tort4", "Tort3", "Tort2", "Tort1", "Tort0", "Qazi") if name in text]
            assert shown == ["Tort4", "Tort3", "Tort2", "Qazi"]
            assert text.index("Tort4") < text.index("Tort3") < text.index("Qazi")
            assert "yana 2 ta" in text and "Sotuvda yo'q" not in text

    anyio.run(scenario)


def test_digest_respects_switches(outbox, monkeypatch):
    async def scenario():
        async with _client() as client:
            await _begin(client)
            await _subscribe(client, BUYER, FERGANA)
            await _add(client, CAKES, "Keks", 50000, **DEAL)
            for key in ("market_deals", "marketplace", "product_deals"):
                await _set_mode(key, "off")
                assert await send_deal_alerts() == 0
                await _set_mode(key, "all")
            await _set_mode("market_deals", "admin")
            assert await send_deal_alerts() == 0
            monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", str(BUYER))
            # O'chiq paytda kelgan chegirma yo'qolmaydi
            assert await send_deal_alerts() == 1
            async with AsyncSessionLocal() as db:
                alert = (await db.execute(select(DealAlert))).scalar_one()
                assert alert.seen_until.replace(tzinfo=None) <= utcnow().replace(tzinfo=None)

    anyio.run(scenario)
