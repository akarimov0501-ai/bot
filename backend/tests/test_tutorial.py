import html
import os
import re
import time

import anyio
from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.client.session.base import BaseSession
from aiogram.enums import ParseMode
from aiogram.types import Message as TgMessage, Update, User as TgUser

os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///./test_ecotizim.db")
os.environ.setdefault("ALLOW_DEV_AUTH", "true")
os.environ.setdefault("LOCAL_MEDIA_DIR", "./test_media")

from app.bot.main_bot import dispatcher  # noqa: E402
from app.bot.state import reset_memory_bot_states  # noqa: E402
from app.bot.tutorial import _build_steps, build_tutorial_step_payload  # noqa: E402
from app.core.config import settings  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import engine  # noqa: E402
from app.models.core import CustomBot  # noqa: E402
from app.core.security import encrypt_token  # noqa: E402


class _FakeBotSession(BaseSession):
    def __init__(self) -> None:
        super().__init__()
        self.calls: list[tuple[str, dict]] = []
        self._msg_seq = 500

    async def make_request(self, bot, method, timeout=None):
        method_name = method.__api_method__
        data = method.model_dump(exclude_none=True)
        self.calls.append((method_name, data))
        if method_name in ("sendMessage", "editMessageText"):
            self._msg_seq += 1
            return TgMessage(
                message_id=self._msg_seq,
                date=int(time.time()),
                chat={"id": int(data.get("chat_id", 90001)), "type": "private"},
                from_user=TgUser(id=999, is_bot=True, first_name="SuperBot"),
                text=data.get("text", ""),
            )
        return True

    async def stream_content(
        self, url, headers=None, timeout=30, chunk_size=65536, raise_for_status=True
    ):
        yield b""

    async def close(self) -> None:
        pass


async def _reset_db() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)


def test_tutorial_steps_count_and_ai_content() -> None:
    steps = _build_steps()
    assert 7 <= len(steps) <= 19
    assert len(steps) == 14

    all_text = "\n".join(f"{s.title}\n{s.body}\n{s.tip}" for s in steps)
    assert "AI" in all_text
    assert "ChatGPT" in all_text
    assert "Stop-list" in all_text
    assert "Promo-kod" in all_text
    assert "Broadcast" in all_text
    assert "Sub-Bot" in all_text

    # Out-of-bounds indices clamp cleanly
    t0, _ = build_tutorial_step_payload(-5)
    t_last, kb_last = build_tutorial_step_payload(999)
    assert "1/14" in t0
    assert "14/14" in t_last
    last_btns = [b.callback_data for row in kb_last.inline_keyboard for b in row if b.callback_data]
    assert "tutorial:done" in last_btns

    # Basic HTML tag balance check across all steps
    for idx in range(len(steps)):
        text, _ = build_tutorial_step_payload(idx)
        for tag in ("b", "i", "code"):
            opens = len(re.findall(rf"<{tag}>", text))
            closes = len(re.findall(rf"</{tag}>", text))
            assert opens == closes, f"Unbalanced <{tag}> in step {idx + 1}"


def test_bot_start_and_tutorial_flow() -> None:
    async def scenario() -> None:
        await _reset_db()
        reset_memory_bot_states()
        session = _FakeBotSession()
        bot = Bot(
            token=settings.BOT_TOKEN,
            session=session,
            default=DefaultBotProperties(parse_mode=ParseMode.HTML),
        )
        upd_seq = 1

        async def send_msg(tg_id: int, text: str) -> None:
            nonlocal upd_seq
            upd_seq += 1
            payload = {
                "update_id": upd_seq,
                "message": {
                    "message_id": upd_seq,
                    "date": int(time.time()),
                    "chat": {"id": tg_id, "type": "private"},
                    "from": {"id": tg_id, "is_bot": False, "first_name": "Tester"},
                    "text": text,
                },
            }
            await dispatcher.feed_update(bot, Update.model_validate(payload, context={"bot": bot}))

        async def send_cb(tg_id: int, data: str) -> None:
            nonlocal upd_seq
            upd_seq += 1
            payload = {
                "update_id": upd_seq,
                "callback_query": {
                    "id": f"cb_{upd_seq}",
                    "from": {"id": tg_id, "is_bot": False, "first_name": "Tester"},
                    "chat_instance": "ci_tut",
                    "data": data,
                    "message": {
                        "message_id": 202,
                        "date": int(time.time()),
                        "chat": {"id": tg_id, "type": "private"},
                        "text": "msg",
                    },
                },
            }
            await dispatcher.feed_update(bot, Update.model_validate(payload, context={"bot": bot}))

        # 1. Birinchi /start: Bosh menyu + Tutorial intro kartasi chiqishi kerak
        await send_msg(91001, "/start")
        sent_texts = [c[1]["text"] for c in session.calls if c[0] == "sendMessage"]
        assert any("Kerakli bo'limni tanlang" in t for t in sent_texts)
        assert any("qisqa Tutorial" in t for t in sent_texts)
        main_call = next(
            c for c in session.calls if c[0] == "sendMessage" and "Kerakli bo'limni" in c[1]["text"]
        )
        main_cbs = [
            b.get("callback_data")
            for row in main_call[1]["reply_markup"]["inline_keyboard"]
            for b in row
        ]
        assert "tutorial:home" in main_cbs

        # 2. Ikkinchi /start: Tutorial intro kartasi takroran chiqmaydi (lekin tugma menyuda qoladi)
        session.calls.clear()
        await send_msg(91001, "/start")
        sent_texts_2 = [c[1]["text"] for c in session.calls if c[0] == "sendMessage"]
        assert not any("qisqa Tutorial" in t for t in sent_texts_2)

        # 3. /tutorial buyrug'i -> 14 ta funksiya ro'yxati
        session.calls.clear()
        await send_msg(91001, "/tutorial")
        tut_home = session.calls[0][1]
        assert "14 ta asosiy funksiya" in tut_home["text"]
        tut_cbs = [
            b.get("callback_data")
            for row in tut_home["reply_markup"]["inline_keyboard"]
            for b in row
        ]
        assert "tutorial:step:0" in tut_cbs
        assert "tutorial:step:1" in tut_cbs
        assert "tutorial:step:13" in tut_cbs

        # 4. Qadamlar bo'yicha yurish (1 -> 2 AI -> 14 -> Yakunlash -> Yopish)
        session.calls.clear()
        await send_cb(91001, "tutorial:step:1")
        edit_ai = next(c[1] for c in session.calls if c[0] == "editMessageText")
        assert "2/14" in edit_ai["text"]
        assert "AI bilan do'konni avtomatik to'ldirish" in html.unescape(edit_ai["text"])

        session.calls.clear()
        await send_cb(91001, "tutorial:done")
        edit_done = next(c[1] for c in session.calls if c[0] == "editMessageText")
        assert "14 ta asosiy funksiya" in edit_done["text"]

        session.calls.clear()
        await send_cb(91001, "tutorial:dismiss")
        assert any(c[0] in ("deleteMessage", "editMessageText") for c in session.calls)

        # 5. Sub-bot /tutorial -> faqat xaridor qo'llanmasi chiqadi
        session.calls.clear()
        cb_obj = CustomBot(
            owner_id=1,
            bot_id=888111,
            bot_username="TestSubBot",
            encrypted_token=encrypt_token("888111:AAH_test_subbot"),
            target_type="shop",
            target_id=1,
            is_active=True,
        )
        upd_seq += 1
        await dispatcher.feed_update(
            bot,
            Update.model_validate(
                {
                    "update_id": upd_seq,
                    "message": {
                        "message_id": upd_seq,
                        "date": int(time.time()),
                        "chat": {"id": 91002, "type": "private"},
                        "from": {"id": 91002, "is_bot": False, "first_name": "Buyer"},
                        "text": "/tutorial",
                    },
                },
                context={"bot": bot},
            ),
            custom_bot=cb_obj,
        )
        sub_txt = session.calls[0][1]["text"]
        assert "Xaridor qo'llanmasi" in sub_txt

    anyio.run(scenario)
