"""Xabar yo'qolmasligi: zaxira bot, kanalsiz do'kon cheki, takrorlanmaslik va nazorat vazifalari.

Telegram'ga chiqadigan barcha so'rovlar aiohttp sessiyasi darajasida ushlanadi, shuning uchun testlar
ichki funksiyalarga emas, haqiqatan yuborilgan xabarlarga qaraydi.
"""
import logging
import os
import time
from collections.abc import Callable
from datetime import datetime, timedelta, timezone
from typing import Optional
from zoneinfo import ZoneInfo

import anyio
import httpx
import pytest
from aiogram import Bot
from aiogram.client.session.aiohttp import AiohttpSession
from aiogram.exceptions import (
    TelegramBadRequest,
    TelegramForbiddenError,
    TelegramNetworkError,
    TelegramRetryAfter,
)
from aiogram.types import Message as TgMessage, Update, User as TgUser
from sqlalchemy import select, update

os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///./test_ecotizim.db")
os.environ.setdefault("ALLOW_DEV_AUTH", "true")
os.environ.setdefault("LOCAL_MEDIA_DIR", "./test_media")

from app.bot.main_bot import dispatcher  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.core.redis import reset_memory_rate_limits  # noqa: E402
from app.core.security import encrypt_token  # noqa: E402
from app.db.base import Base, utcnow  # noqa: E402
from app.db.session import AsyncSessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models.core import CustomBot, User  # noqa: E402
from app.models.shop import Shop, ShopOrder  # noqa: E402

MAIN_BOT = 700001
SUB_BOT = 700002
OWNER = 81001
BUYER = 81002
STRANGER = 81003
CHANNEL = -1007770001
OWNER_H = {"Authorization": f"tma dev:{OWNER}:Ega"}
BUYER_H = {"Authorization": f"tma dev:{BUYER}:Xaridor"}
TASHKENT = ZoneInfo("Asia/Tashkent")


class FakeTelegram:
    def __init__(self) -> None:
        self.calls: list[tuple[int, str, dict]] = []
        # (bot_id, metod, chat_id) -> ko'tariladigan xato yoki None
        self.rule: Callable[[int, object, int], Optional[Exception]] = lambda *_: None
        self._seq = 1000

    async def handle(self, bot: Bot, method, timeout=None):
        name = method.__api_method__
        data = method.model_dump(exclude_none=True)
        self.calls.append((bot.id, name, data))
        if name in ("sendMessage", "editMessageText"):
            chat_id = int(data["chat_id"])
            exc = self.rule(bot.id, method, chat_id)
            if exc is not None:
                raise exc
            self._seq += 1
            return TgMessage(
                message_id=self._seq if name == "sendMessage" else data["message_id"],
                date=int(time.time()),
                chat={"id": chat_id, "type": "channel" if chat_id < 0 else "private"},
                from_user=TgUser(id=bot.id, is_bot=True, first_name="Bot"),
                text=data.get("text", ""),
            )
        exc = self.rule(bot.id, method, 0) if name == "answerCallbackQuery" else None
        if exc is not None:
            raise exc
        return True

    def of(self, name: str, chat_id: int) -> list[tuple[int, dict]]:
        return [(b, d) for b, n, d in self.calls if n == name and int(d.get("chat_id", 0)) == chat_id]

    def sent(self, chat_id: int) -> list[tuple[int, dict]]:
        return self.of("sendMessage", chat_id)


@pytest.fixture
def tg(monkeypatch) -> FakeTelegram:
    fake = FakeTelegram()

    async def make_request(_self, bot, method, timeout=None):
        return await fake.handle(bot, method, timeout)

    monkeypatch.setattr(AiohttpSession, "make_request", make_request)
    monkeypatch.setattr(settings, "BOT_TOKEN", f"{MAIN_BOT}:AAH_main_bot_token_for_tests")
    return fake


def forbidden(method, text="Forbidden: bot was blocked by the user"):
    return TelegramForbiddenError(method=method, message=text)


async def _reset() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    reset_memory_rate_limits()
    from app.workers.scheduler import reset_memory_reminders

    reset_memory_reminders()


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


async def _make_shop(client: httpx.AsyncClient, *, channel: bool = False, sub_bot: bool = False) -> int:
    body = {
        "name": "Sinov Do'kon",
        "slug": "sinov",
        "region": "Toshkent shahri",
        "district": "Yunusobod",
        "category_type": "Oziq-ovqat",
    }
    if channel:
        body["channel_id"] = str(CHANNEL)
    shop = (await client.post("/api/v1/shops", headers=OWNER_H, json=body)).json()
    prod = await client.post(
        "/api/v1/shops/sinov/products", headers=OWNER_H, json={"name": "Non", "price": 5000}
    )
    assert prod.status_code == 201
    if sub_bot:
        async with AsyncSessionLocal() as db:
            owner = (await db.execute(select(User).where(User.telegram_id == OWNER))).scalar_one()
            db.add(
                CustomBot(
                    owner_id=owner.id,
                    bot_id=SUB_BOT,
                    bot_username="SinovSubBot",
                    encrypted_token=encrypt_token(f"{SUB_BOT}:AAH_sub_bot_token_for_tests"),
                    target_type="shop",
                    target_id=shop["id"],
                )
            )
            await db.commit()
    return prod.json()["id"]


async def _order(client: httpx.AsyncClient, product_id: int, **extra) -> dict:
    resp = await client.post(
        "/api/v1/shops/sinov/orders",
        headers=BUYER_H,
        json={
            "items": extra.pop("items", [{"product_id": product_id, "quantity": 2}]),
            "pickup_type": "pickup",
            "customer_name": "Xaridor",
            "customer_phone": "+998901112233",
            **extra,
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _click(actor: int, chat_id: int, message_id: int, order_id: int, status: str) -> None:
    bot = Bot(token=settings.BOT_TOKEN)
    payload = {
        "update_id": int(time.time() * 1000) % 10**9,
        "callback_query": {
            "id": "cb",
            "from": {"id": actor, "is_bot": False, "first_name": "U"},
            "chat_instance": "ci",
            "data": f"order_status:{order_id}:{status}",
            "message": {
                "message_id": message_id,
                "date": int(time.time()),
                "chat": {"id": chat_id, "type": "channel" if chat_id < 0 else "private"},
                "text": "Chek",
            },
        },
    }
    await dispatcher.feed_update(bot, Update.model_validate(payload, context={"bot": bot}))


# --------------------------------------------------------------------- chek


def test_order_without_channel_reaches_owner_chat(tg):
    async def scenario():
        await _reset()
        async with _client() as c:
            order = await _order(c, await _make_shop(c))
        receipts = tg.sent(OWNER)
        assert len(receipts) == 1
        bot_id, data = receipts[0]
        assert bot_id == MAIN_BOT
        assert f"#{order['order_number']}" in data["text"]
        callbacks = [b["callback_data"] for row in data["reply_markup"]["inline_keyboard"] for b in row]
        assert f"order_status:{order['id']}:accepted" in callbacks

    anyio.run(scenario)


def test_working_channel_does_not_duplicate_to_owner(tg):
    async def scenario():
        await _reset()
        async with _client() as c:
            await _order(c, await _make_shop(c, channel=True))
        assert len(tg.sent(CHANNEL)) == 1
        assert tg.sent(OWNER) == []

    anyio.run(scenario)


def test_channel_receipt_falls_back_to_main_bot(tg):
    """Shaxsiy bot kanalda admin emas -> chek asosiy bot orqali kanalga boradi."""

    def rule(bot_id, method, chat_id):
        if bot_id == SUB_BOT and chat_id == CHANNEL:
            return TelegramBadRequest(method=method, message="Bad Request: chat not found")

    tg.rule = rule

    async def scenario():
        await _reset()
        async with _client() as c:
            await _order(c, await _make_shop(c, channel=True, sub_bot=True))
        assert [b for b, _ in tg.sent(CHANNEL)] == [SUB_BOT, MAIN_BOT]
        assert tg.sent(OWNER) == []

    anyio.run(scenario)


def test_broken_channel_sends_receipt_and_one_warning_to_owner(tg):
    def rule(bot_id, method, chat_id):
        if chat_id == CHANNEL:
            return forbidden(method, "Forbidden: bot is not a member of the channel chat")

    tg.rule = rule

    async def scenario():
        await _reset()
        async with _client() as c:
            pid = await _make_shop(c, channel=True)
            await _order(c, pid)
            await _order(c, pid)
        texts = [d["text"] for _, d in tg.sent(OWNER)]
        assert sum("Jami summa" in t for t in texts) == 2
        assert sum("Kanalga chek yuborib bo'lmadi" in t for t in texts) == 1

    anyio.run(scenario)


def test_timeout_is_not_resent_through_another_bot(tg):
    """Timeout'da xabar yetgan bo'lishi mumkin: o'sha kanalga ikkinchi bot orqali takrorlanmaydi."""

    def rule(bot_id, method, chat_id):
        if chat_id == CHANNEL:
            return TelegramNetworkError(method=method, message="Request timeout error")

    tg.rule = rule

    async def scenario():
        await _reset()
        async with _client() as c:
            await _order(c, await _make_shop(c, channel=True, sub_bot=True))
        assert [b for b, _ in tg.sent(CHANNEL)] == [SUB_BOT]
        assert len(tg.sent(OWNER)) == 1

    anyio.run(scenario)


def test_retry_after_is_respected(tg, monkeypatch):
    waits: list[float] = []

    async def fake_sleep(seconds):
        waits.append(seconds)

    monkeypatch.setattr("app.services.notify.asyncio.sleep", fake_sleep)
    state = {"first": True}

    def rule(bot_id, method, chat_id):
        if chat_id == OWNER and state.pop("first", False):
            return TelegramRetryAfter(method=method, message="Too Many Requests", retry_after=3)

    tg.rule = rule

    async def scenario():
        await _reset()
        async with _client() as c:
            await _order(c, await _make_shop(c))
        assert len(tg.sent(OWNER)) == 2
        assert waits and waits[0] >= 3

    anyio.run(scenario)


def test_huge_order_receipt_fits_telegram_limit(tg):
    def rule(bot_id, method, chat_id):
        if len(getattr(method, "text", "")) > 4096:
            return TelegramBadRequest(method=method, message="Bad Request: message is too long")

    tg.rule = rule

    async def scenario():
        await _reset()
        async with _client() as c:
            pid = await _make_shop(c)
            order = await _order(
                c, pid, items=[{"product_id": pid, "quantity": 1}] * 200, note="<b>&" * 2000
            )
        (_, data), = tg.sent(OWNER)
        assert len(data["text"]) <= 4096
        assert f"{int(float(order['total_amount'])):,}" in data["text"]
        assert "+998901112233" in data["text"]

    anyio.run(scenario)


def test_telegram_outage_does_not_break_checkout(tg):
    tg.rule = lambda b, method, chat: TelegramNetworkError(method=method, message="down")

    async def scenario():
        await _reset()
        async with _client() as c:
            await _order(c, await _make_shop(c, channel=True))

    anyio.run(scenario)


# ------------------------------------------------------------------- status


def test_customer_status_falls_back_to_main_bot_and_remembers(tg):
    def rule(bot_id, method, chat_id):
        if bot_id == SUB_BOT and chat_id == BUYER:
            return forbidden(method, "Forbidden: bot can't initiate conversation with a user")

    tg.rule = rule

    async def scenario():
        await _reset()
        async with _client() as c:
            order = await _order(c, await _make_shop(c, sub_bot=True))
            url = f"/api/v1/shops/sinov/orders/{order['id']}/status"
            tg.calls.clear()
            await c.patch(url, headers=OWNER_H, json={"status": "accepted"})
            assert [b for b, _ in tg.sent(BUYER)] == [SUB_BOT, MAIN_BOT]
            # Ikkinchi safar yetib boradigan bot birinchi tanlanadi
            tg.calls.clear()
            await c.patch(url, headers=OWNER_H, json={"status": "preparing"})
            assert [b for b, _ in tg.sent(BUYER)] == [MAIN_BOT]

    anyio.run(scenario)


def test_same_status_twice_notifies_customer_once(tg):
    async def scenario():
        await _reset()
        async with _client() as c:
            order = await _order(c, await _make_shop(c))
            tg.calls.clear()
            await _click(OWNER, OWNER, 1001, order["id"], "accepted")
            await _click(OWNER, OWNER, 1001, order["id"], "accepted")
            url = f"/api/v1/shops/sinov/orders/{order['id']}/status"
            await c.patch(url, headers=OWNER_H, json={"status": "accepted"})
        assert len(tg.sent(BUYER)) == 1

    anyio.run(scenario)


def test_expired_button_answer_still_notifies_customer(tg):
    def rule(bot_id, method, chat_id):
        if method.__api_method__ == "answerCallbackQuery":
            return TelegramBadRequest(method=method, message="Bad Request: query is too old")

    tg.rule = rule

    async def scenario():
        await _reset()
        async with _client() as c:
            order = await _order(c, await _make_shop(c))
        await _click(OWNER, OWNER, 1001, order["id"], "accepted")
        assert len(tg.sent(BUYER)) == 1

    anyio.run(scenario)


def test_owner_chat_click_updates_and_stranger_is_rejected(tg):
    async def scenario():
        await _reset()
        async with _client() as c:
            order = await _order(c, await _make_shop(c))

        async def status() -> ShopOrder:
            async with AsyncSessionLocal() as db:
                return (await db.execute(select(ShopOrder).where(ShopOrder.id == order["id"]))).scalar_one()

        await _click(STRANGER, STRANGER, 1001, order["id"], "accepted")
        assert (await status()).status == "new"
        await _click(OWNER, OWNER, 1001, order["id"], "accepted")
        row = await status()
        assert row.status == "accepted"
        assert row.first_response_at is not None

    anyio.run(scenario)


def test_receipt_is_edited_by_the_bot_that_sent_it(tg):
    """Chek asosiy bot yuborgan; keyin shaxsiy bot ulansa ham tahrirni asosiy bot qiladi."""

    async def scenario():
        await _reset()
        async with _client() as c:
            order = await _order(c, await _make_shop(c, channel=True))
            async with AsyncSessionLocal() as db:
                owner = (await db.execute(select(User).where(User.telegram_id == OWNER))).scalar_one()
                shop = (await db.execute(select(Shop))).scalar_one()
                db.add(
                    CustomBot(
                        owner_id=owner.id,
                        bot_id=SUB_BOT,
                        bot_username="Keyin",
                        encrypted_token=encrypt_token(f"{SUB_BOT}:AAH_sub_bot_token_for_tests"),
                        target_type="shop",
                        target_id=shop.id,
                    )
                )
                await db.commit()
            await c.patch(
                f"/api/v1/shops/sinov/orders/{order['id']}/status",
                headers=OWNER_H,
                json={"status": "accepted"},
            )
        assert [b for b, _ in tg.of("editMessageText", CHANNEL)] == [MAIN_BOT]

    anyio.run(scenario)


# ------------------------------------------------------------------ kontakt


def test_start_and_block_update_bot_contacts(tg):
    async def scenario():
        from app.models.messaging import BotContact

        await _reset()
        bot = Bot(token=settings.BOT_TOKEN)
        user = {"id": BUYER, "is_bot": False, "first_name": "X"}
        chat = {"id": BUYER, "type": "private"}

        async def feed(**body):
            await dispatcher.feed_update(
                bot, Update.model_validate({"update_id": 1, **body}, context={"bot": bot})
            )

        async def contact() -> BotContact:
            async with AsyncSessionLocal() as db:
                return (await db.execute(select(BotContact))).scalar_one()

        def member(old: str, new: str) -> dict:
            def side(st):
                extra = {"until_date": 0} if st == "kicked" else {}
                return {"status": st, "user": {"id": MAIN_BOT, "is_bot": True, "first_name": "B"}, **extra}

            return {
                "chat": chat,
                "from": user,
                "date": int(time.time()),
                "old_chat_member": side(old),
                "new_chat_member": side(new),
            }

        start = {"message_id": 1, "date": int(time.time()), "chat": chat, "from": user, "text": "/start"}
        await feed(message={**start, "entities": [{"type": "bot_command", "offset": 0, "length": 6}]})
        row = await contact()
        assert (row.bot_id, row.can_message) == (MAIN_BOT, True)

        await feed(my_chat_member=member("member", "kicked"))
        row = await contact()
        assert row.can_message is False and row.blocked_at is not None

        await feed(my_chat_member=member("kicked", "member"))
        row = await contact()
        assert row.can_message is True and row.blocked_at is None

    anyio.run(scenario)


# ------------------------------------------------------------------- worker


async def _age_order(order_id: int, **delta) -> None:
    async with AsyncSessionLocal() as db:
        await db.execute(
            update(ShopOrder).where(ShopOrder.id == order_id).values(created_at=utcnow() - timedelta(**delta))
        )
        await db.commit()


def test_worker_resends_receipt_lost_during_outage(tg):
    from app.workers.scheduler import resend_undelivered_receipts

    tg.rule = lambda b, method, chat: TelegramNetworkError(method=method, message="down")

    async def scenario():
        await _reset()
        async with _client() as c:
            order = await _order(c, await _make_shop(c))
        tg.rule = lambda *_: None
        tg.calls.clear()
        assert await resend_undelivered_receipts() == 0  # hali yangi, birinchi urinish tugamagan bo'lishi mumkin
        await _age_order(order["id"], minutes=10)
        assert await resend_undelivered_receipts() == 1
        assert await resend_undelivered_receipts() == 0
        assert len(tg.sent(OWNER)) == 1

    anyio.run(scenario)


def test_worker_ignores_old_and_already_delivered_orders(tg):
    from app.workers.scheduler import resend_undelivered_receipts

    async def scenario():
        await _reset()
        async with _client() as c:
            pid = await _make_shop(c, channel=True)
            delivered = await _order(c, pid)
            tg.rule = lambda b, method, chat: TelegramNetworkError(method=method, message="down")
            old = await _order(c, pid)
        tg.rule = lambda *_: None
        tg.calls.clear()
        await _age_order(delivered["id"], minutes=30)
        await _age_order(old["id"], hours=30)
        assert await resend_undelivered_receipts() == 0
        assert tg.calls == []

    anyio.run(scenario)


def test_unanswered_orders_are_reminded_once_in_one_message(tg):
    from app.workers.scheduler import remind_unanswered_orders

    noon = datetime.now(TASHKENT).replace(hour=12, minute=0)

    async def scenario():
        from app.models.messaging import OrderMessage

        await _reset()
        async with _client() as c:
            pid = await _make_shop(c, channel=True)
            first, second = await _order(c, pid), await _order(c, pid)
        async with AsyncSessionLocal() as db:
            old = (noon - timedelta(minutes=40)).astimezone(timezone.utc)  # SQLite zonani saqlamaydi
            await db.execute(update(ShopOrder).values(created_at=old))
            await db.execute(update(OrderMessage).values(created_at=old))
            await db.commit()
        tg.calls.clear()
        assert await remind_unanswered_orders(now=noon.replace(hour=3) + timedelta(days=1)) == 0  # tun
        assert await remind_unanswered_orders(now=noon) == 1
        assert await remind_unanswered_orders(now=noon) == 0
        (_, data), = tg.sent(OWNER)
        assert f"#{first['order_number']}" in data["text"] and f"#{second['order_number']}" in data["text"]

    anyio.run(scenario)


def test_shop_open_hours():
    from app.workers.scheduler import is_shop_open

    monday = datetime(2026, 12, 21, tzinfo=TASHKENT)  # dushanba
    day = {"enabled": True, "open": "09:00", "close": "18:00", "days": [1]}
    assert is_shop_open(day, monday.replace(hour=9))
    assert not is_shop_open(day, monday.replace(hour=18))
    assert not is_shop_open(day, monday.replace(hour=12) + timedelta(days=1))
    night = {"enabled": True, "open": "20:00", "close": "02:00", "days": [1]}
    assert is_shop_open(night, monday.replace(hour=23))
    assert is_shop_open(night, monday.replace(hour=1) + timedelta(days=1))  # dushanba smenasi davomi
    assert not is_shop_open(night, monday.replace(hour=1))
    # 00:00–00:00 — 24 soat
    always = {"enabled": True, "open": "00:00", "close": "00:00", "days": [1]}
    assert is_shop_open(always, monday)
    assert is_shop_open(always, monday.replace(hour=23, minute=59))
    assert not is_shop_open(always, monday + timedelta(days=1))
    # Ish vaqti sozlanmagan: kechasi bezovta qilinmaydi
    assert is_shop_open(None, monday.replace(hour=12))
    assert not is_shop_open(None, monday.replace(hour=3))


# ------------------------------------------------------- kanal tekshiruvi


def test_channel_check_endpoint(tg):
    async def scenario():
        await _reset()
        async with _client() as c:
            await _make_shop(c)
            url = "/api/v1/shops/sinov/channel/test"
            ok = await c.post(url, headers=OWNER_H, json={"channel_id": str(CHANNEL)})
            assert ok.status_code == 200 and ok.json()["ok"] is True
            assert len(tg.sent(CHANNEL)) == 1

            tg.rule = lambda b, method, chat: TelegramBadRequest(method=method, message="chat not found")
            bad = await c.post(url, headers=OWNER_H, json={"channel_id": str(CHANNEL)})
            assert bad.status_code == 200 and bad.json()["ok"] is False
            assert "admin" in bad.json()["message"]

            other = await c.post(url, headers=BUYER_H, json={"channel_id": str(CHANNEL)})
            assert other.status_code == 403

    anyio.run(scenario)


def test_bot_token_is_not_logged(caplog):
    """httpx INFO darajada to'liq URL (demak bot tokenini) yozadi."""

    async def scenario():
        transport = httpx.MockTransport(lambda _: httpx.Response(200, json={}))
        async with httpx.AsyncClient(transport=transport) as c:
            await c.get("https://api.telegram.org/bot111:SECRETTOKEN/getMe")

    logging.getLogger().setLevel(logging.INFO)
    with caplog.at_level(logging.INFO, logger="root"):
        anyio.run(scenario)
    assert "SECRETTOKEN" not in caplog.text
