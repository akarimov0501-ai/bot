import io
from datetime import date, timedelta
from decimal import Decimal

import anyio
import httpx
import pytest
from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.types import Update
from openpyxl import load_workbook
from sqlalchemy import select, update

from test_debts import OPERATOR, OTHER, OWNER, _client, _entry, _h, _setup
from test_tutorial import _FakeBotSession

from app.bot.main_bot import dispatcher
from app.bot.state import reset_memory_bot_states
from app.core.config import settings
from app.core.redis import reset_memory_rate_limits
from app.db.base import utcnow
from app.db.session import AsyncSessionLocal
from app.models.core import CustomBot, FeatureFlag, Subscription, User
from app.models.shop import ShopDebtEntry, ShopDebtor, ShopOrder, ShopStaff
from app.services import debt_customers, debt_export
from app.services.debts import today_tashkent
from app.workers import scheduler

CUSTOMER, STRANGER = 71010, 71011
BASE = "/shops/nasiya-shop/debts"


@pytest.fixture
def sent(monkeypatch):
    """Asosiy bot yuborgan xabarlar: [(telegram_id, matn, tugmalar)]."""
    messages: list[tuple[int, str, list[str]]] = []

    async def fake_notice(telegram_id, text, reply_markup=None):
        rows = reply_markup.inline_keyboard if reply_markup else []
        messages.append((telegram_id, text, [b.callback_data for row in rows for b in row]))
        return True

    monkeypatch.setattr(debt_customers, "send_tg_notice", fake_notice)
    monkeypatch.setattr(scheduler, "_send_tg_notice", fake_notice)
    monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", "")
    scheduler.reset_memory_reminders()
    reset_memory_rate_limits()
    reset_memory_bot_states()
    return messages


class _Chat:
    """Botga xabar va tugma yuboradi, oxirgi ko'rsatilgan matn va tugmalarni qaytaradi."""

    def __init__(self) -> None:
        self.session = _FakeBotSession()
        self.bot = Bot(
            token=settings.BOT_TOKEN,
            session=self.session,
            default=DefaultBotProperties(parse_mode=ParseMode.HTML),
        )
        self.seq = 1

    async def _feed(self, payload: dict, **kwargs) -> tuple[str, list[str]]:
        self.seq += 1
        self.session.calls.clear()
        body = {"update_id": self.seq, **payload}
        await dispatcher.feed_update(
            self.bot, Update.model_validate(body, context={"bot": self.bot}), **kwargs
        )
        shown = [d for m, d in self.session.calls if m in ("sendMessage", "editMessageText")]
        if not shown:
            alerts = [d.get("text", "") for m, d in self.session.calls if m == "answerCallbackQuery"]
            return "ALERT: " + "".join(alerts), []
        rows = (shown[0].get("reply_markup") or {}).get("inline_keyboard", [])
        return shown[0]["text"], [b["callback_data"] for r in rows for b in r if "callback_data" in b]

    async def say(self, tg_id: int, text: str, **kwargs):
        person = {"id": tg_id, "is_bot": False, "first_name": f"Odam{tg_id}"}
        chat = {"id": tg_id, "type": "private"}
        message = {"message_id": self.seq, "date": 1, "chat": chat, "from": person, "text": text}
        return await self._feed({"message": message}, **kwargs)

    async def tap(self, tg_id: int, data: str, **kwargs):
        person = {"id": tg_id, "is_bot": False, "first_name": f"Odam{tg_id}"}
        message = {"message_id": 5, "date": 1, "chat": {"id": tg_id, "type": "private"}, "text": "x"}
        query = {
            "id": str(self.seq),
            "from": person,
            "chat_instance": "1",
            "data": data,
            "message": message,
        }
        return await self._feed({"callback_query": query}, **kwargs)


async def _set_plan(plan: str) -> None:
    async with AsyncSessionLocal() as db:
        await db.execute(
            update(Subscription)
            .where(Subscription.target_id == 1)
            .values(plan=plan, joined_at=utcnow(), pro_ends_at=utcnow() + timedelta(days=30))
        )
        await db.commit()


async def _set_mode(mode: str) -> None:
    async with AsyncSessionLocal() as db:
        await db.merge(FeatureFlag(key="debt_ledger", mode=mode))
        await db.commit()


async def _debtor(client: httpx.AsyncClient, name: str = "Akmal <aka>", **extra) -> int:
    resp = await client.post(f"{BASE}/debtors", headers=_h(OWNER), json={"name": name, **extra})
    assert resp.status_code == 201, resp.text
    return resp.json()["debtor"]["id"]


async def _write(client: httpx.AsyncClient, debtor_id: int, *args, **extra) -> httpx.Response:
    return await client.post(
        f"{BASE}/debtors/{debtor_id}/entries", headers=_h(OWNER), json=_entry(*args, **extra)
    )


async def _invite(client: httpx.AsyncClient, debtor_id: int) -> str:
    resp = await client.post(f"{BASE}/debtors/{debtor_id}/invite", headers=_h(OWNER))
    assert resp.status_code == 200, resp.text
    return resp.json()["url"].split("?start=")[1]


async def _link(client: httpx.AsyncClient, chat: _Chat, debtor_id: int, tg_id: int = CUSTOMER) -> None:
    start = await _invite(client, debtor_id)
    await chat.tap(tg_id, f"mydebt:join:{start.removeprefix('debt_')}")


def test_customer_links_sees_and_answers(sent):
    async def scenario():
        chat = _Chat()
        async with _client() as client:
            await _setup(client)
            debtor_id = await _debtor(client)
            await _write(client, debtor_id, "debt", 50000, "1", note="<un>")
            assert sent == []  # ulanmagan mijozga xabar yo'q

            start = await _invite(client, debtor_id)
            assert start == await _invite(client, debtor_id)  # qayta so'ralsa, o'sha havola

            # Sub-botda havola ishlamaydi, asosiy botda esa tasdiqlashdan oldin summa ko'rinmaydi
            sub_bot = CustomBot(
                owner_id=1, bot_id=5, bot_username="x", encrypted_token="x", target_type="shop", target_id=1
            )
            _, buttons = await chat.say(CUSTOMER, f"/start {start}", custom_bot=sub_bot)
            assert not any(b.startswith("mydebt") for b in buttons)
            text, buttons = await chat.say(CUSTOMER, f"/start {start}")
            assert "Akmal &lt;aka&gt;" in text and "50 000" not in text
            join = buttons[0]
            assert join == f"mydebt:join:{start.removeprefix('debt_')}"

            text, buttons = await chat.tap(CUSTOMER, join)
            assert "50 000 so'm" in text and "&lt;un&gt;" in text
            assert "mydebt:yes:1" in buttons and "mydebt:no:1" in buttons
            assert [m[0] for m in sent] == [OWNER]
            assert f"Odam{CUSTOMER}" in sent[0][1]

            # Havola bir martalik, begona odam hech narsa ko'rmaydi
            assert "ishlatilgan" in (await chat.say(STRANGER, f"/start {start}"))[0]
            for data in (join, f"mydebt:who:{debtor_id}", "mydebt:yes:1", "mydebt:no:1"):
                text, _ = await chat.tap(STRANGER, data)
                assert text.startswith("ALERT:") and "50 000" not in text
            r = await client.post(f"{BASE}/debtors/{debtor_id}/invite", headers=_h(OWNER))
            assert r.status_code == 400

            # E'tiroz sotuvchiga bir marta boradi, keyin tasdiqlash mumkin, tasdiq qaytarilmaydi
            sent.clear()
            await chat.tap(CUSTOMER, "mydebt:no:1")
            await chat.tap(CUSTOMER, "mydebt:no:1")
            assert [m[0] for m in sent] == [OWNER] and "noto'g'ri" in sent[0][1]
            await chat.tap(CUSTOMER, "mydebt:yes:1")
            assert "allaqachon" in (await chat.tap(CUSTOMER, "mydebt:no:1"))[0]
            detail = (await client.get(f"{BASE}/debtors/{debtor_id}", headers=_h(OWNER))).json()
            assert detail["debtor"]["linked"] is True
            assert detail["entries"][0]["customer_status"] == "confirmed"

            # Yangi yozuv, qayta yuborish va bekor qilish
            sent.clear()
            for _ in range(2):
                await _write(client, debtor_id, "debt", 7000, "2")
            assert len(sent) == 1
            assert sent[0][0] == CUSTOMER and "57 000" in sent[0][1]
            assert sent[0][2] == ["mydebt:yes:2", "mydebt:no:2"]
            await _write(client, debtor_id, "payment", 1000, "3")
            assert "To'lovingiz" in sent[1][1] and sent[1][2] == []
            for _ in range(2):
                await client.post(f"{BASE}/entries/3/cancel", headers=_h(OWNER))
            assert len(sent) == 3 and "bekor qildi" in sent[2][1]
            await client.post(f"{BASE}/entries/2/cancel", headers=_h(OWNER))
            assert "bekor qilgan" in (await chat.tap(CUSTOMER, "mydebt:yes:2"))[0]
            assert (await chat.tap(CUSTOMER, "mydebt:yes:3"))[0].startswith("ALERT: Yozuv topilmadi")

            _, buttons = await chat.tap(CUSTOMER, "buyer:menu")
            assert "mydebt:list" in buttons
            _, buttons = await chat.tap(CUSTOMER, "mydebt:list")
            assert f"mydebt:who:{debtor_id}" in buttons
            _, buttons = await chat.tap(STRANGER, "buyer:menu")
            assert buttons and "mydebt:list" not in buttons

            # Uzilgach mijoz ko'rmaydi va eski havola ishlamaydi
            r = await client.delete(f"{BASE}/debtors/{debtor_id}/customer", headers=_h(OWNER))
            assert r.json()["debtor"]["linked"] is False
            assert (await chat.tap(CUSTOMER, f"mydebt:who:{debtor_id}"))[0].startswith("ALERT:")
            assert await _invite(client, debtor_id) != start

    anyio.run(scenario)


def test_customer_access_follows_shop_owner(sent, monkeypatch):
    """Sinov holatida admin do'konining mijozi ko'radi, funksiya o'chsa hech kim ko'rmaydi."""
    monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", str(OWNER))

    async def scenario():
        chat = _Chat()
        async with _client() as client:
            await _setup(client, mode="admin")
            debtor_id = await _debtor(client)
            await _write(client, debtor_id, "debt", 5000, "1")
            await _link(client, chat, debtor_id)
            assert "5 000" in (await chat.tap(CUSTOMER, f"mydebt:who:{debtor_id}"))[0]

            await _set_mode("off")
            assert (await chat.tap(CUSTOMER, f"mydebt:who:{debtor_id}"))[0].startswith("ALERT:")
            assert (await chat.tap(CUSTOMER, "mydebt:yes:1"))[0].startswith("ALERT:")
            _, buttons = await chat.tap(CUSTOMER, "buyer:menu")
            assert "mydebt:list" not in buttons
            assert await scheduler.send_debt_reminders() == 0

    anyio.run(scenario)


def test_credit_limit_and_plan(sent):
    async def scenario():
        async with _client() as client:
            await _setup(client)
            debtor_id = await _debtor(client, "Ali", credit_limit=100000)
            url = f"{BASE}/debtors/{debtor_id}"
            h = _h(OWNER)
            assert (await _write(client, debtor_id, "debt", 60000, "1")).status_code == 201
            r = await _write(client, debtor_id, "debt", 40001, "2")
            assert r.status_code == 400 and "100 000" in r.json()["detail"]
            assert (await _write(client, debtor_id, "debt", 40000, "3")).status_code == 201
            # Chegara to'lganda qayta yuborilgan eski so'rov xato bermaydi
            assert (await _write(client, debtor_id, "debt", 40000, "3")).status_code == 201
            assert (await _write(client, debtor_id, "payment", 10000, "4")).status_code == 201

            # Eski ilova chegarani yubormaydi: saqlanib qoladi
            r = await client.put(url, headers=h, json={"name": "Ali", "phone": None})
            assert Decimal(r.json()["debtor"]["credit_limit"]) == 100000
            for bad in (0, -1, 1.5):
                r = await client.put(url, headers=h, json={"name": "Ali", "credit_limit": bad})
                assert r.status_code == 422

            # Bepul tarif: daftar ishlaydi, qo'shimchalari yopiq
            await _set_plan("free")
            assert (await client.get(BASE, headers=h)).json()["pro"] is False
            assert (await _write(client, debtor_id, "payment", 1000, "5")).status_code == 201
            for method, path, body in (
                ("POST", f"{url}/invite", None),
                ("POST", f"{BASE}/orders/1", {}),
                ("POST", f"{BASE}/export", None),
                ("PUT", url, {"name": "Ali", "credit_limit": 500000}),
                ("POST", f"{BASE}/debtors", {"name": "Vali", "credit_limit": 5}),
            ):
                assert (await client.request(method, path, headers=h, json=body)).status_code == 402
            same = await client.put(url, headers=h, json={"name": "Ali aka", "credit_limit": 100000})
            assert same.status_code == 200
            r = await client.put(url, headers=h, json={"name": "Ali", "credit_limit": None})
            assert r.json()["debtor"]["credit_limit"] is None

    anyio.run(scenario)


async def _order(number: int, total: str, status: str = "completed", phone: str = "901112233") -> int:
    async with AsyncSessionLocal() as db:
        order = ShopOrder(
            shop_id=1,
            order_number=number,
            total_amount=Decimal(total),
            pickup_type="pickup",
            payment_method="cash",
            customer_name="Dilnoza",
            customer_phone=phone,
            status=status,
        )
        db.add(order)
        await db.commit()
        return order.id


def test_order_moves_to_ledger_once(sent):
    async def scenario():
        async with _client() as client:
            await _setup(client)
            h = _h(OWNER)

            async def move(order_id: int, headers=h, base=BASE, **body) -> httpx.Response:
                return await client.post(f"{base}/orders/{order_id}", headers=headers, json=body)

            pending = await _order(101, "5000", status="preparing")
            assert (await move(pending)).status_code == 400

            order_id = await _order(102, "49999.50")
            due = (today_tashkent() + timedelta(days=7)).isoformat()
            for _ in range(2):
                r = await move(order_id, due_date=due)
                assert r.status_code == 200
                assert len(r.json()["entries"]) == 1
            body = r.json()
            assert (body["debtor"]["name"], body["debtor"]["phone"]) == ("Dilnoza", "+998901112233")
            assert Decimal(body["debtor"]["balance"]) == 50000  # tiyin butun so'mga yaxlitlanadi
            assert body["entries"][0]["note"] == "Buyurtma #102"
            assert body["entries"][0]["due_date"] == due
            assert (await client.get(f"{BASE}/orders", headers=h)).json() == [order_id]

            # Shu telefonli mijozning keyingi buyurtmasi o'sha hisobga tushadi
            r = await move(await _order(103, "1000", phone="+998 90 111-22-33"))
            assert Decimal(r.json()["debtor"]["balance"]) == 51000

            # Yozuv bekor qilinsa, buyurtmani qayta o'tkazish mumkin
            await client.post(f"{BASE}/entries/1/cancel", headers=h)
            r = await move(order_id)
            assert Decimal(r.json()["debtor"]["balance"]) == 51000

            assert (await move(await _order(104, "1000", phone="yo'q"))).status_code == 200
            assert (await move(await _order(105, "0"))).status_code == 400
            other = "/shops/boshqa-shop/debts"
            assert (await move(order_id, _h(OTHER), other)).status_code == 404

            await client.get("/me", headers=_h(OPERATOR))
            async with AsyncSessionLocal() as db:
                user_id = (
                    await db.execute(select(User.id).where(User.telegram_id == OPERATOR))
                ).scalar_one()
                db.add(ShopStaff(shop_id=1, user_id=user_id, role="operator"))
                await db.commit()
            assert (await move(order_id, _h(OPERATOR))).status_code == 403

    anyio.run(scenario)


async def _shift_due(entry_id: int, due: date) -> None:
    async with AsyncSessionLocal() as db:
        (await db.get(ShopDebtEntry, entry_id)).due_date = due
        await db.commit()


def test_reminders(sent):
    async def scenario():
        chat = _Chat()
        async with _client() as client:
            await _setup(client)
            today = today_tashkent()
            linked, unlinked = await _debtor(client), await _debtor(client, "Vali", phone="901234567")
            await _link(client, chat, linked)
            tomorrow = (today + timedelta(days=1)).isoformat()
            later = (today + timedelta(days=5)).isoformat()
            await _write(client, linked, "debt", 30000, "1", due_date=tomorrow)
            await _write(client, linked, "debt", 9000, "2", due_date=later)
            await _write(client, unlinked, "debt", 20000, "3", due_date=tomorrow)
            await _write(client, unlinked, "debt", 40000, "4", due_date=later)
            await _write(client, linked, "payment", 10000, "5")
            sent.clear()

            # Ertaga muddati bor, ulangan mijozga faqat to'lanmagan qismi haqida bir marta
            assert await scheduler.send_debt_reminders() == 1
            assert sent[0][0] == CUSTOMER and "20 000" in sent[0][1] and "ertaga" in sent[0][1]
            assert await scheduler.send_debt_reminders() == 0
            sent.clear()

            # Muddat o'tdi: sotuvchiga ikkala mijoz bitta xabarda. Juda eskisi eslatilmaydi
            await _shift_due(1, today - timedelta(days=1))
            await _shift_due(3, today - timedelta(days=2))
            await _shift_due(4, today - timedelta(days=30))
            assert await scheduler.send_debt_reminders() == 1
            tg_id, text, _ = sent[0]
            assert tg_id == OWNER
            assert "Akmal &lt;aka&gt;" in text and "+998901234567" in text and "40 000" not in text
            assert await scheduler.send_debt_reminders() == 0

            # Yopilgan nasiya va bepul tarifda eslatma yo'q
            scheduler.reset_memory_reminders()
            await _write(client, linked, "payment", 20000, "6")
            await _write(client, unlinked, "payment", 60000, "7")
            assert await scheduler.send_debt_reminders() == 0
            await _write(client, unlinked, "debt", 100, "8", due_date=tomorrow)
            await _shift_due(6, today - timedelta(days=1))
            await _set_plan("free")
            assert await scheduler.send_debt_reminders() == 0

    anyio.run(scenario)


def test_daily_report_has_debt_line(sent):
    async def scenario():
        async with _client() as client:
            await _setup(client)
            await _order(101, "5000")
            assert await scheduler.send_daily_shop_reports() == 1
            assert "Nasiya" not in sent[0][1]

            debtor_id = await _debtor(client)
            await _write(client, debtor_id, "debt", 90000, "1")
            await _write(client, debtor_id, "debt", 50000, "2")
            await _write(client, debtor_id, "payment", 15000, "3")
            async with AsyncSessionLocal() as db:
                (await db.get(ShopDebtEntry, 1)).created_at = utcnow() - timedelta(days=3)
                await db.commit()
            scheduler.reset_memory_reminders()
            sent.clear()
            await scheduler.send_daily_shop_reports()
            line = sent[0][1].splitlines()[-1]
            assert "berildi 50 000" in line and "qaytdi 15 000" in line and "125 000" in line

    anyio.run(scenario)


def test_excel_export(sent, monkeypatch):
    files: list[tuple[int, bytes, str]] = []
    delivered = True

    async def fake_document(telegram_id, data, filename, caption):
        files.append((telegram_id, data, filename))
        return delivered

    monkeypatch.setattr(debt_export, "send_tg_document", fake_document)

    async def scenario():
        nonlocal delivered
        async with _client() as client:
            await _setup(client)
            debtor_id = await _debtor(client, "=1+1", phone="901234567")
            await _write(client, debtor_id, "debt", 50000, "1", note="=HYPERLINK(1)\x07")
            await _write(client, debtor_id, "payment", 20000, "2")
            r = await client.post(f"{BASE}/export", headers=_h(OWNER))
            assert r.status_code == 204
            tg_id, data, filename = files[0]
            assert tg_id == OWNER and filename.startswith("nasiya-nasiya-shop-")

            book = load_workbook(io.BytesIO(data))
            name, phone, balance = [c for c in book["Mijozlar"][2]][:3]
            assert (name.value, name.data_type) == ("=1+1", "s")  # formula emas, oddiy matn
            assert (phone.value, balance.value) == ("+998901234567", 30000)
            rows = list(book["Yozuvlar"].iter_rows(min_row=2, values_only=True))
            assert [(r[2], r[3], r[4]) for r in rows] == [
                ("Nasiya", 50000, "=HYPERLINK(1)"),
                ("To'lov", 20000, None),
            ]
            assert rows[0][6] == f"User{OWNER}"

            delivered = False
            assert (await client.post(f"{BASE}/export", headers=_h(OWNER))).status_code == 503

            chat = _Chat()
            delivered = True
            _, buttons = await chat.tap(OWNER, "debt:menu:1")
            assert "debt:xls:1" in buttons
            await chat.tap(OWNER, "debt:xls:1")
            assert len(files) == 3
            _, buttons = await chat.tap(OWNER, f"debt:who:1:{debtor_id}")
            assert f"debt:link:1:{debtor_id}" in buttons
            text, _ = await chat.tap(OWNER, f"debt:link:1:{debtor_id}")
            async with AsyncSessionLocal() as db:
                token = (await db.get(ShopDebtor, debtor_id)).invite_token
            assert token and f"?start=debt_{token}" in text

    anyio.run(scenario)
