from datetime import date, timedelta
from decimal import Decimal

import anyio
import httpx
import pytest
from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.types import Update
from sqlalchemy import select

from test_api import _reset_db
from test_tutorial import _FakeBotSession

from app.bot.debts import parse_amount_note, parse_quick_entry
from app.bot.main_bot import dispatcher
from app.bot.state import reset_memory_bot_states
from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.main import app
from app.models.core import CustomBot, FeatureFlag, User
from app.models.shop import ShopDebtEntry, ShopDebtor, ShopStaff
from app.services.debts import calculate_debt_state, today_tashkent

OWNER, OTHER, MANAGER, OPERATOR = 71001, 71002, 71003, 71004
TODAY = date(2026, 12, 22)


def _h(telegram_id: int) -> dict[str, str]:
    return {"Authorization": f"tma dev:{telegram_id}:User{telegram_id}"}


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test/api/v1")


async def _setup(client: httpx.AsyncClient, mode: str = "all") -> None:
    await _reset_db()
    async with AsyncSessionLocal() as db:
        db.add(FeatureFlag(key="debt_ledger", mode=mode))
        await db.commit()
    for telegram_id, slug in ((OWNER, "nasiya-shop"), (OTHER, "boshqa-shop")):
        resp = await client.post(
            "/shops",
            headers=_h(telegram_id),
            json={
                "name": slug,
                "slug": slug,
                "region": "Toshkent shahri",
                "district": "Yunusobod",
                "category_type": "Boshqa",
            },
        )
        assert resp.status_code == 201


def _entry(kind: str, amount: int, request_id: str, **extra) -> dict:
    return {"kind": kind, "amount": amount, "request_id": f"request-{request_id}", **extra}


def test_payments_close_nearest_due_debts_first():
    def entry(id_, kind, amount, due=None, cancelled=False):
        return ShopDebtEntry(
            id=id_,
            kind=kind,
            amount=Decimal(amount),
            due_date=due,
            cancelled_at=TODAY if cancelled else None,
        )

    past, future = TODAY - timedelta(days=3), TODAY + timedelta(days=5)
    entries = [
        entry(1, "debt", 100),
        entry(2, "debt", 200, future),
        entry(3, "debt", 300, past),
        entry(4, "debt", 999, past, cancelled=True),
    ]
    state = calculate_debt_state(entries, TODAY)
    assert (state.balance, state.overdue_amount, state.next_due_date) == (600, 300, past)

    entries.append(entry(5, "payment", 250))
    state = calculate_debt_state(entries, TODAY)
    assert (state.balance, state.overdue_amount, state.next_due_date) == (350, 50, past)

    entries.append(entry(6, "payment", 50))
    state = calculate_debt_state(entries, TODAY)
    assert (state.balance, state.overdue_amount, state.next_due_date) == (300, 0, future)

    # Muddati bugun bo'lsa, hali o'tgan hisoblanmaydi
    assert calculate_debt_state([entry(1, "debt", 10, TODAY)], TODAY).overdue_amount == 0


def test_ledger_flow_and_rules():
    async def scenario():
        async with _client() as client:
            await _setup(client)
            base = "/shops/nasiya-shop/debts"
            h = _h(OWNER)

            created = await client.post(
                f"{base}/debtors", headers=h, json={"name": "  Akmal   aka ", "phone": "90 123 45 67"}
            )
            assert created.status_code == 201
            debtor = created.json()["debtor"]
            assert (debtor["name"], debtor["phone"]) == ("Akmal aka", "+998901234567")
            url = f"{base}/debtors/{debtor['id']}/entries"

            # Bir xil telefon boshqa ko'rinishda yozilsa ham takrorlanmaydi
            dup = await client.post(
                f"{base}/debtors", headers=h, json={"name": "X", "phone": "+998 90 123-45-67"}
            )
            assert dup.status_code == 409
            bad = await client.post(f"{base}/debtors", headers=h, json={"name": "X", "phone": "12"})
            assert bad.status_code == 400

            due = (today_tashkent() + timedelta(days=7)).isoformat()
            body = _entry("debt", 50000, "1", note="un", due_date=due)
            for _ in range(2):  # qayta yuborilsa ham bitta yozuv
                resp = await client.post(url, headers=h, json=body)
                assert resp.status_code == 201
                assert Decimal(resp.json()["debtor"]["balance"]) == 50000
                assert len(resp.json()["entries"]) == 1
            assert resp.json()["entries"][0]["created_by"] == f"User{OWNER}"

            for invalid, code in (
                (_entry("payment", 50001, "2"), 400),
                (_entry("debt", 0, "3"), 422),
                (_entry("debt", -5, "4"), 422),
                (_entry("gift", 5, "5"), 422),
                (_entry("debt", 5, "6", due_date="2020-01-01"), 400),
            ):
                assert (await client.post(url, headers=h, json=invalid)).status_code == code

            paid = await client.post(url, headers=h, json=_entry("payment", 20000, "7"))
            assert Decimal(paid.json()["debtor"]["balance"]) == 30000
            payment, debt = paid.json()["entries"]

            # To'lovi bor nasiyani bekor qilib bo'lmaydi, avval to'lov bekor qilinadi
            cancel = f"{base}/entries/{{}}/cancel"
            assert (await client.post(cancel.format(debt["id"]), headers=h)).status_code == 400
            r = await client.post(cancel.format(payment["id"]), headers=h)
            assert Decimal(r.json()["debtor"]["balance"]) == 50000
            r = await client.post(cancel.format(debt["id"]), headers=h)
            assert Decimal(r.json()["debtor"]["balance"]) == 0
            assert all(e["cancelled_by"] == f"User{OWNER}" for e in r.json()["entries"])
            assert len(r.json()["entries"]) == 2

            await client.post(url, headers=h, json=_entry("debt", 7000, "8"))
            summary = (await client.get(base, headers=h)).json()
            assert Decimal(summary["total_balance"]) == 7000
            assert summary["active_debtors"] == 1

            edited = await client.put(
                f"{base}/debtors/{debtor['id']}", headers=h, json={"name": "Akmal", "phone": None}
            )
            assert edited.json()["debtor"]["name"] == "Akmal"
            assert edited.json()["debtor"]["phone"] is None

    anyio.run(scenario)


def test_ledger_access(monkeypatch):
    monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", str(OWNER))

    async def scenario():
        async with _client() as client:
            await _setup(client, mode="admin")
            base = "/shops/nasiya-shop/debts"
            other = "/shops/boshqa-shop/debts"

            # Sinov holatida daftar faqat adminga ochiq
            assert (await client.get(base, headers=_h(OWNER))).status_code == 200
            assert (await client.get(other, headers=_h(OTHER))).status_code == 404

            async with AsyncSessionLocal() as db:
                (await db.get(FeatureFlag, "debt_ledger")).mode = "all"
                await db.commit()
            for telegram_id in (MANAGER, OPERATOR):
                await client.get("/me", headers=_h(telegram_id))
            async with AsyncSessionLocal() as db:
                for telegram_id, role in ((MANAGER, "manager"), (OPERATOR, "operator")):
                    user = (
                        await db.execute(select(User).where(User.telegram_id == telegram_id))
                    ).scalar_one()
                    db.add(ShopStaff(shop_id=1, user_id=user.id, role=role))
                await db.commit()

            for telegram_id, code in ((OWNER, 200), (MANAGER, 200), (OPERATOR, 403), (OTHER, 403)):
                assert (await client.get(base, headers=_h(telegram_id))).status_code == code
            assert (await client.get(base)).status_code == 401

            # Boshqa do'kon egasi o'z manzili orqali ham begona mijoz va yozuvga yetolmaydi
            r = await client.post(f"{base}/debtors", headers=_h(OWNER), json={"name": "Sir"})
            debtor_id = r.json()["debtor"]["id"]
            entries = f"debtors/{debtor_id}/entries"
            r = await client.post(
                f"{base}/{entries}", headers=_h(OWNER), json=_entry("debt", 5000, "1")
            )
            entry_id = r.json()["entries"][0]["id"]
            o = _h(OTHER)
            assert (await client.get(f"{other}/debtors/{debtor_id}", headers=o)).status_code == 404
            assert (
                await client.put(f"{other}/debtors/{debtor_id}", headers=o, json={"name": "X"})
            ).status_code == 404
            assert (
                await client.post(f"{other}/{entries}", headers=o, json=_entry("debt", 1, "2"))
            ).status_code == 404
            assert (
                await client.post(f"{other}/entries/{entry_id}/cancel", headers=o)
            ).status_code == 404

    anyio.run(scenario)


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Akmal aka 50 ming un va yog'", ("Akmal aka", 50000, "un va yog'")),
        ("Dilnoza 120000", ("Dilnoza", 120000, "")),
        ("G'ani, 1,5 mln so'm telefon", ("G'ani", 1500000, "telefon")),
        ("Vali: 1 200 000", ("Vali", 1200000, "")),
        ("Ali 50000 2 kg un", ("Ali", 50000, "2 kg un")),
        ("50000", None),
        ("Ali", None),
        ("Ali 0", None),
        ("Ali 0.5", None),
        ("Ali 99999999999", None),
    ],
)
def test_parse_quick_entry(text, expected):
    assert parse_quick_entry(text) == expected


def test_parse_amount_note():
    assert parse_amount_note("50 ming naqd") == (50000, "naqd")
    assert parse_amount_note("naqd") is None


def test_bot_quick_entry(monkeypatch):
    monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", "")

    async def scenario():
        reset_memory_bot_states()
        async with _client() as client:
            await _setup(client)
        session = _FakeBotSession()
        bot = Bot(
            token=settings.BOT_TOKEN,
            session=session,
            default=DefaultBotProperties(parse_mode=ParseMode.HTML),
        )
        seq = 1

        async def feed(payload: dict, **kwargs) -> tuple[str, list[str]]:
            """Yangilanish yuboradi va botning oxirgi matni bilan tugmalarini qaytaradi."""
            nonlocal seq
            seq += 1
            session.calls.clear()
            update = Update.model_validate({"update_id": seq, **payload}, context={"bot": bot})
            await dispatcher.feed_update(bot, update, **kwargs)
            shown = [d for m, d in session.calls if m in ("sendMessage", "editMessageText")]
            if not shown:
                return "", []
            rows = (shown[-1].get("reply_markup") or {}).get("inline_keyboard", [])
            return shown[-1]["text"], [b["callback_data"] for r in rows for b in r if "callback_data" in b]

        def person(tg_id: int) -> dict:
            return {"id": tg_id, "is_bot": False, "first_name": "Tester"}

        async def say(text: str, tg_id: int = OWNER):
            chat = {"id": tg_id, "type": "private"}
            return await feed(
                {"message": {"message_id": seq, "date": 1, "chat": chat, "from": person(tg_id), "text": text}}
            )

        async def tap(data: str, tg_id: int = OWNER, **kwargs):
            message = {"message_id": 5, "date": 1, "chat": {"id": tg_id, "type": "private"}, "text": "x"}
            return await feed(
                {
                    "callback_query": {
                        "id": str(seq),
                        "from": person(tg_id),
                        "chat_instance": "1",
                        "data": data,
                        "message": message,
                    }
                },
                **kwargs,
            )

        async def balances() -> dict[str, int]:
            async with AsyncSessionLocal() as db:
                result = {}
                for d in (await db.execute(select(ShopDebtor))).scalars().all():
                    entries = (
                        await db.execute(select(ShopDebtEntry).where(ShopDebtEntry.debtor_id == d.id))
                    ).scalars().all()
                    result[d.name] = int(calculate_debt_state(entries, today_tashkent()).balance)
                return result

        _, buttons = await tap("seller:menu")
        assert "debt:menu:1" in buttons
        text, buttons = await tap("debt:menu:1")
        assert "Nasiya daftari" in text and "debt:new:1" in buttons

        # Yangi mijoz
        await tap("debt:new:1")
        text, _ = await say("tushunarsiz")
        assert "Tushunmadim" in text
        text, buttons = await say("Akmal <aka> 50 ming non")
        assert "50 000 so'm" in text and "Akmal &lt;aka&gt;" in text and "debt:ok:7" in buttons
        assert await balances() == {}  # tasdiqlanmaguncha yozilmaydi
        text, _ = await tap("debt:ok:7")
        assert "Yozildi" in text
        await tap("debt:ok:7")  # ikkinchi bosish hech narsa yozmaydi
        assert await balances() == {"Akmal <aka>": 50000}

        # Shu ismli mijoz bor: ustiga yozish
        await tap("debt:new:1")
        _, buttons = await say("akmal <AKA> 10000")
        assert "debt:pick:1" in buttons and "debt:pick:0" in buttons
        await tap("debt:pick:1")
        await tap("debt:ok:0")
        assert await balances() == {"Akmal <aka>": 60000}

        # Qisman to'lov va qoldiqdan ortiq to'lov
        text, buttons = await tap("debt:who:1:1")
        assert "60 000" in text and "debt:add:1:1:1" in buttons
        await tap("debt:add:1:1:1")
        await say("15 000 naqd")
        await tap("debt:ok:0")
        assert await balances() == {"Akmal <aka>": 45000}
        await tap("debt:add:1:1:1")
        await say("100000")
        await tap("debt:ok:0")
        assert await balances() == {"Akmal <aka>": 45000}

        # Begona odam, sub-bot va o'chirilgan funksiya
        text, _ = await tap("debt:menu:1", tg_id=OTHER)
        assert text == ""
        sub_bot = CustomBot(owner_id=1, bot_id=5, bot_username="x", encrypted_token="x", target_type="shop", target_id=1)
        text, _ = await tap("debt:menu:1", custom_bot=sub_bot)
        assert text == ""
        async with AsyncSessionLocal() as db:
            (await db.get(FeatureFlag, "debt_ledger")).mode = "off"
            await db.commit()
        text, _ = await tap("debt:menu:1")
        assert text == ""
        _, buttons = await tap("seller:menu")
        assert buttons and "debt:menu:1" not in buttons

    anyio.run(scenario)
