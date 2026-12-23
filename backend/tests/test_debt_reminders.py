import io
from datetime import timedelta
from decimal import Decimal

import anyio
import httpx
import pytest
from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.types import Update
from openpyxl import load_workbook
from sqlalchemy import select

from test_debts import OTHER, OWNER, _client, _entry, _h, _setup
from test_tutorial import _FakeBotSession

from app.bot.main_bot import dispatcher
from app.bot.state import reset_memory_bot_states
from app.core.config import settings
from app.db.base import utcnow
from app.db.session import AsyncSessionLocal
from app.models.core import CustomBot, FeatureFlag, Subscription, User
from app.models.shop import ShopDebtEntry, ShopDebtor, ShopOrder, ShopStaff
from app.services.debts import today_tashkent
from app.workers.scheduler import (
    reset_memory_reminders,
    send_daily_shop_reports,
    send_debt_reminders,
)

CUSTOMER, STRANGER, OPERATOR = 72001, 72002, 72003
BASE = "/shops/nasiya-shop/debts"


@pytest.fixture
def outbox(monkeypatch) -> list[dict]:
    """Bot nomidan yuborilgan xabarlar va fayllar."""
    sent: list[dict] = []

    async def message(telegram_id, text, reply_markup=None):
        buttons = [b.callback_data for r in reply_markup.inline_keyboard for b in r] if reply_markup else []
        sent.append({"to": telegram_id, "text": text, "buttons": buttons})
        return True

    async def document(telegram_id, content, filename, caption):
        sent.append({"to": telegram_id, "content": content, "filename": filename})
        return True

    monkeypatch.setattr("app.services.debt_customers.send_main_bot_message", message)
    monkeypatch.setattr("app.workers.scheduler.send_main_bot_message", message)
    monkeypatch.setattr("app.services.debt_export.send_main_bot_document", document)
    monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", "")
    reset_memory_reminders()
    reset_memory_bot_states()
    return sent


async def _set_reminders(mode: str) -> None:
    async with AsyncSessionLocal() as db:
        await db.merge(FeatureFlag(key="debt_reminders", mode=mode))
        await db.commit()


async def _start(client: httpx.AsyncClient) -> None:
    await _setup(client)
    await _set_reminders("all")


async def _set_plan(plan: str) -> None:
    """free: qo'shilgan, lekin PRO si yo'q; unpaid: sinov tugagan; pro: faol obuna."""
    async with AsyncSessionLocal() as db:
        sub = (
            await db.execute(select(Subscription).where(Subscription.target_id == 1))
        ).scalar_one()
        sub.plan = plan
        sub.trial_ends_at = None
        sub.joined_at = None if plan == "unpaid" else utcnow()
        sub.pro_ends_at = utcnow() + timedelta(days=30) if plan == "pro" else None
        await db.commit()


async def _debtor(client: httpx.AsyncClient, name: str = "Akmal", **extra) -> int:
    r = await client.post(f"{BASE}/debtors", headers=_h(OWNER), json={"name": name, **extra})
    assert r.status_code == 201
    return r.json()["debtor"]["id"]


async def _link(client: httpx.AsyncClient, debtor_id: int, telegram_id: int = CUSTOMER) -> None:
    await client.get("/me", headers=_h(telegram_id))
    async with AsyncSessionLocal() as db:
        user = (await db.execute(select(User).where(User.telegram_id == telegram_id))).scalar_one()
        (await db.get(ShopDebtor, debtor_id)).customer_id = user.id
        await db.commit()


async def _add(client: httpx.AsyncClient, debtor_id: int, body: dict) -> httpx.Response:
    return await client.post(f"{BASE}/debtors/{debtor_id}/entries", headers=_h(OWNER), json=body)


async def _order(status: str = "completed", **extra) -> int:
    async with AsyncSessionLocal() as db:
        order = ShopOrder(
            **{
                "shop_id": 1,
                "order_number": 1,
                "total_amount": Decimal("45000.50"),
                "pickup_type": "pickup",
                "payment_method": "cash",
                "customer_name": "Vali aka",
                "customer_phone": "90 111 22 33",
                "status": status,
                **extra,
            }
        )
        db.add(order)
        await db.commit()
        return order.id


class _Chat:
    """Foydalanuvchining bot bilan chatini taqlid qiladi."""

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
        update = Update.model_validate({"update_id": self.seq, **payload}, context={"bot": self.bot})
        await dispatcher.feed_update(self.bot, update, **kwargs)
        shown = [d for m, d in self.session.calls if m in ("sendMessage", "editMessageText")]
        if not shown:
            return "", []
        rows = (shown[-1].get("reply_markup") or {}).get("inline_keyboard", [])
        return shown[-1]["text"], [b["callback_data"] for r in rows for b in r if "callback_data" in b]

    async def say(self, telegram_id: int, text: str, **kwargs):
        return await self._feed(
            {
                "message": {
                    "message_id": self.seq,
                    "date": 1,
                    "chat": {"id": telegram_id, "type": "private"},
                    "from": {"id": telegram_id, "is_bot": False, "first_name": "T"},
                    "text": text,
                    "entities": [
                        {"type": "bot_command", "offset": 0, "length": len(text.split()[0])}
                    ],
                }
            },
            **kwargs,
        )

    async def tap(self, telegram_id: int, data: str, **kwargs):
        chat = {"id": telegram_id, "type": "private"}
        return await self._feed(
            {
                "callback_query": {
                    "id": str(self.seq),
                    "from": {"id": telegram_id, "is_bot": False, "first_name": "T"},
                    "chat_instance": "1",
                    "data": data,
                    "message": {"message_id": 5, "date": 1, "chat": chat, "text": "x"},
                }
            },
            **kwargs,
        )


def test_customer_links_confirms_and_disputes(outbox):
    async def scenario():
        async with _client() as client:
            await _start(client)
            chat = _Chat()
            debtor_id = await _debtor(client)
            entries = (await _add(client, debtor_id, _entry("debt", 50000, "1", note="<un>"))).json()
            first = entries["entries"][0]["id"]
            assert outbox == []  # hali ulanmagan

            invite = f"{BASE}/debtors/{debtor_id}/invite"
            link = (await client.post(invite, headers=_h(OWNER))).json()["link"]
            assert (await client.post(invite, headers=_h(OWNER))).json()["link"] == link
            assert (await client.post(invite, headers=_h(OTHER))).status_code == 403
            start = f"/start {link.split('start=')[1]}"
            token = start.removeprefix("/start debt_")

            # Do'kon egasi o'zi ulanib qolmaydi, summa ulanmaguncha ko'rinmaydi
            text, buttons = await chat.say(OWNER, start)
            assert "mijoz uchun" in text and not buttons
            text, buttons = await chat.say(CUSTOMER, start)
            assert "nasiya-shop" in text and "50 000" not in text
            assert buttons == [f"mydebt:link:{token}"]
            sub_bot = CustomBot(
                owner_id=1, bot_id=5, bot_username="x", encrypted_token="x", target_type="shop", target_id=1
            )
            assert await chat.tap(CUSTOMER, buttons[0], custom_bot=sub_bot) == ("", [])

            text, buttons = await chat.tap(CUSTOMER, buttons[0])
            assert "50 000 so'm" in text and "&lt;un&gt;" in text
            assert f"mydebt:ans:{first}:1" in buttons

            # Havola bir martalik; begona odam daftarni ocholmaydi va javob berolmaydi
            assert "eskirgan" in (await chat.say(STRANGER, start))[0]
            assert await chat.tap(STRANGER, f"mydebt:link:{token}") == ("", [])
            assert await chat.tap(STRANGER, f"mydebt:show:{debtor_id}") == ("", [])
            assert await chat.tap(STRANGER, f"mydebt:ans:{first}:0") == ("", [])
            assert (await client.post(invite, headers=_h(OWNER))).status_code == 409

            # Tasdiqlangan yozuvni keyin "xato" deb bo'lmaydi
            await chat.tap(CUSTOMER, f"mydebt:ans:{first}:1")
            await chat.tap(CUSTOMER, f"mydebt:ans:{first}:0")
            assert outbox == []

            # Yangi yozuv mijozga boradi, takroriy so'rov ikkinchi xabar yubormaydi
            body = _entry("debt", 7000, "2")
            second = (await _add(client, debtor_id, body)).json()["entries"][0]["id"]
            await _add(client, debtor_id, body)
            assert [m["to"] for m in outbox] == [CUSTOMER]
            assert "57 000 so'm" in outbox[0]["text"]
            assert outbox[0]["buttons"] == [f"mydebt:ans:{second}:1", f"mydebt:ans:{second}:0"]

            for _ in range(2):
                await chat.tap(CUSTOMER, f"mydebt:ans:{second}:0")
            assert [m["to"] for m in outbox] == [CUSTOMER, OWNER]
            assert "7 000 so'm" in outbox[1]["text"]

            detail = (
                await client.post(f"{BASE}/entries/{second}/cancel", headers=_h(OWNER))
            ).json()
            await client.post(f"{BASE}/entries/{second}/cancel", headers=_h(OWNER))
            assert len(outbox) == 3 and "bekor qildi" in outbox[2]["text"]
            assert detail["debtor"]["telegram_linked"] is True
            assert [e["customer_status"] for e in detail["entries"]] == ["disputed", "confirmed"]

            _, buttons = await chat.tap(CUSTOMER, "buyer:menu")
            assert "mydebt:list" in buttons
            assert "50 000" not in (await chat.say(CUSTOMER, "/nasiya"))[0]
            assert "mydebt:list" not in (await chat.tap(STRANGER, "buyer:menu"))[1]

            # Mijoz o'zi uzilsa, xabar kelmaydi
            await chat.tap(CUSTOMER, f"mydebt:off:{debtor_id}:0")
            async with AsyncSessionLocal() as db:
                assert (await db.get(ShopDebtor, debtor_id)).customer_id is not None
            await chat.tap(CUSTOMER, f"mydebt:off:{debtor_id}:1")
            await _add(client, debtor_id, _entry("debt", 1000, "3"))
            assert len(outbox) == 3
            assert await chat.tap(CUSTOMER, f"mydebt:show:{debtor_id}") == ("", [])
            new_link = (await client.post(invite, headers=_h(OWNER))).json()["link"]
            assert new_link != link

    anyio.run(scenario)


def test_reminders_are_sent_once(outbox):
    async def scenario():
        async with _client() as client:
            await _start(client)
            today = today_tashkent()
            linked, plain = await _debtor(client, "Ulangan"), await _debtor(client, "Oddiy")
            for key, (debtor_id, amount, days) in enumerate(
                [(linked, 100, 5), (linked, 200, 1), (linked, 400, 0), (plain, 800, 1), (plain, 1600, 2)]
            ):
                due = (today + timedelta(days=days)).isoformat()
                r = await _add(client, debtor_id, _entry("debt", amount, str(key), due_date=due))
                assert r.status_code == 201
            # To'lov avval eng yaqin muddatni yopadi: bugungidan 100 qoladi
            await _add(client, linked, _entry("payment", 300, "pay"))
            await _link(client, linked)

            assert await send_debt_reminders() == 1
            assert outbox[0]["to"] == CUSTOMER
            text = outbox[0]["text"]
            assert "Bugun" in text and "<b>100 so'm</b>" in text and "<b>200 so'm</b>" in text
            assert "400" not in text and outbox[0]["buttons"] == [f"mydebt:show:{linked}"]
            assert await send_debt_reminders() == 0

            # Muddat o'tgach sotuvchiga bitta umumiy xabar boradi
            async with AsyncSessionLocal() as db:
                for e in (await db.execute(select(ShopDebtEntry))).scalars().all():
                    if e.due_date:
                        e.due_date -= timedelta(days=2)
                await db.commit()
            outbox.clear()
            assert await send_debt_reminders() == 1
            assert outbox[0]["to"] == OWNER and outbox[0]["buttons"] == ["debt:menu:1"]
            assert "Ulangan — <b>300 so'm</b>" in outbox[0]["text"]
            assert "Oddiy — <b>800 so'm</b>" in outbox[0]["text"]
            assert await send_debt_reminders() == 0

            # Obunasi tugagan do'kon va o'chirilgan funksiya eslatma yubormaydi
            reset_memory_reminders()
            await _set_reminders("off")
            assert await send_debt_reminders() == 0
            await _set_reminders("all")
            await _set_plan("unpaid")
            assert await send_debt_reminders() == 0
            # Do'koni yopilgan bo'lsa ham mijoz qarzini ko'radi va uzila oladi
            chat = _Chat()
            _, buttons = await chat.tap(CUSTOMER, f"mydebt:show:{linked}")
            assert f"mydebt:off:{linked}:0" in buttons

    anyio.run(scenario)


def test_credit_limit(outbox):
    async def scenario():
        async with _client() as client:
            await _start(client)
            debtor_id = await _debtor(client, credit_limit=10000)
            assert (await _add(client, debtor_id, _entry("debt", 10000, "1"))).status_code == 201
            over = await _add(client, debtor_id, _entry("debt", 1, "2"))
            assert over.status_code == 400 and "10 000 so'm" in over.json()["detail"]
            assert (await _add(client, debtor_id, _entry("payment", 4000, "3"))).status_code == 201
            assert (await _add(client, debtor_id, _entry("debt", 4000, "4"))).status_code == 201

            # Eski ilova chegarani yubormaydi: u o'zgarmaydi. null esa olib tashlaydi
            url = f"{BASE}/debtors/{debtor_id}"
            r = await client.put(url, headers=_h(OWNER), json={"name": "Akmal"})
            assert Decimal(r.json()["debtor"]["credit_limit"]) == 10000

            await _set_reminders("off")
            assert (await _add(client, debtor_id, _entry("debt", 1, "5"))).status_code == 201
            await _set_reminders("all")
            assert (await _add(client, debtor_id, _entry("debt", 1, "6"))).status_code == 400
            await client.put(url, headers=_h(OWNER), json={"name": "Akmal", "credit_limit": None})
            assert (await _add(client, debtor_id, _entry("debt", 1, "7"))).status_code == 201

    anyio.run(scenario)


def test_order_to_ledger(outbox):
    async def scenario():
        async with _client() as client:
            await _start(client)
            h = _h(OWNER)

            async def convert(order_id: int, **body) -> httpx.Response:
                return await client.post(f"{BASE}/orders/{order_id}", headers=h, json=body)

            order_id = await _order()
            due = (today_tashkent() + timedelta(days=7)).isoformat()
            r = await convert(order_id, due_date=due)
            assert r.status_code == 201
            detail = r.json()
            assert (detail["debtor"]["name"], detail["debtor"]["phone"]) == ("Vali aka", "+998901112233")
            entry = detail["entries"][0]
            assert (Decimal(entry["amount"]), entry["note"], entry["due_date"]) == (45001, "Buyurtma #1", due)
            assert (await convert(order_id)).status_code == 409
            assert (await client.get(f"{BASE}/orders", headers=h)).json() == {
                "order_ids": [order_id],
                "can_add": True,
            }

            # Bekor qilingach, qayta yozish mumkin; shu telefonli mijoz ikkinchi marta ochilmaydi
            await client.post(f"{BASE}/entries/{entry['id']}/cancel", headers=h)
            assert (await client.get(f"{BASE}/orders", headers=h)).json()["order_ids"] == []
            assert (await convert(order_id)).json()["debtor"]["id"] == detail["debtor"]["id"]

            # Noto'g'ri telefon buyurtmani to'xtatmaydi
            weird = await convert(await _order(order_number=2, customer_phone="yo'q raqam"))
            assert weird.status_code == 201 and weird.json()["debtor"]["phone"] is None

            assert (await convert(await _order(status="new", order_number=3))).status_code == 400
            assert (await convert(await _order(shop_id=2))).status_code == 404

            # Chegara oshsa, yangi hech narsa yozilmaydi
            url = f"{BASE}/debtors/{detail['debtor']['id']}"
            await client.put(url, headers=h, json={"name": "Vali", "phone": "901112233", "credit_limit": 50000})
            assert (await convert(await _order(order_number=4))).status_code == 400
            assert len((await client.get(url, headers=h)).json()["entries"]) == 2

    anyio.run(scenario)


def test_export_and_daily_report(outbox):
    async def scenario():
        async with _client() as client:
            await _start(client)
            debtor_id = await _debtor(client, "=1+1", phone="901234567")
            await _add(client, debtor_id, _entry("debt", 50000, "1", note="un\x01"))
            await _add(client, debtor_id, _entry("payment", 20000, "2"))

            assert (await client.post(f"{BASE}/export", headers=_h(OWNER))).status_code == 204
            assert outbox[0]["to"] == OWNER and outbox[0]["filename"].endswith(".xlsx")
            book = load_workbook(io.BytesIO(outbox[0]["content"]))
            name = book["Mijozlar"]["A2"]
            assert (name.value, name.data_type) == ("=1+1", "s")
            assert book["Mijozlar"]["C2"].value == 30000
            rows = list(book["Yozuvlar"].iter_rows(min_row=2, max_col=5, values_only=True))
            assert [r[1:] for r in rows] == [
                ("=1+1", "Nasiya", 50000, "un"),
                ("=1+1", "To'lov", 20000, None),
            ]

            outbox.clear()
            await _order()
            assert await send_daily_shop_reports() == 1
            assert "berildi <b>50 000 so'm</b>, qaytdi <b>20 000 so'm</b>" in outbox[0]["text"]
            assert "jami qarz <b>30 000 so'm</b>" in outbox[0]["text"]

            reset_memory_reminders()
            await _set_reminders("off")
            await send_daily_shop_reports()
            assert "Nasiya" not in outbox[1]["text"]

    anyio.run(scenario)


def test_stage_two_is_hidden_and_restricted(outbox):
    async def scenario():
        async with _client() as client:
            await _start(client)
            debtor_id = await _debtor(client)
            order_id = await _order()
            await client.get("/me", headers=_h(OPERATOR))
            async with AsyncSessionLocal() as db:
                user = (
                    await db.execute(select(User).where(User.telegram_id == OPERATOR))
                ).scalar_one()
                db.add(ShopStaff(shop_id=1, user_id=user.id, role="operator"))
                await db.commit()
            await _add(client, debtor_id, _entry("debt", 500, "1"))
            await _link(client, debtor_id)

            calls = [
                ("POST", f"debtors/{debtor_id}/invite", None),
                ("DELETE", f"debtors/{debtor_id}/telegram", None),
                ("GET", "orders", None),
                ("POST", f"orders/{order_id}", {}),
                ("POST", "export", None),
            ]
            for method, path, body in calls:
                for telegram_id in (OPERATOR, OTHER):
                    r = await client.request(
                        method, f"{BASE}/{path}", headers=_h(telegram_id), json=body
                    )
                    assert r.status_code == 403, path

            chat = _Chat()
            _, buttons = await chat.tap(OWNER, "debt:menu:1")
            assert "debt:xlsx:1" in buttons
            await _set_reminders("off")
            for method, path, body in calls:
                r = await client.request(method, f"{BASE}/{path}", headers=_h(OWNER), json=body)
                assert r.status_code == 404, path
            _, buttons = await chat.tap(OWNER, "debt:menu:1")
            assert "debt:new:1" in buttons and "debt:xlsx:1" not in buttons
            _, buttons = await chat.tap(OWNER, f"debt:who:1:{debtor_id}")
            assert buttons and not any("invite" in b for b in buttons)
            assert await chat.tap(OWNER, f"debt:invite:1:{debtor_id}") == ("", [])
            assert await chat.tap(CUSTOMER, f"mydebt:show:{debtor_id}") == ("", [])
            assert outbox == []

    anyio.run(scenario)


def test_seller_gets_invite_link_in_bot(outbox):
    async def scenario():
        async with _client() as client:
            await _start(client)
            debtor_id = await _debtor(client)
            chat = _Chat()
            _, buttons = await chat.tap(OWNER, f"debt:who:1:{debtor_id}")
            assert f"debt:invite:1:{debtor_id}" in buttons
            text, _ = await chat.tap(OWNER, f"debt:invite:1:{debtor_id}")
            assert f"https://t.me/{settings.BOT_USERNAME}?start=debt_" in text
            share = chat.session.calls[0][1]["reply_markup"]["inline_keyboard"][0][0]["url"]
            assert share.startswith("https://t.me/share/url?url=https%3A%2F%2Ft.me%2F")
            await chat.tap(OWNER, "debt:xlsx:1")
            assert outbox[0]["filename"].endswith(".xlsx")

    anyio.run(scenario)


def test_extras_need_pro_or_trial(outbox):
    async def scenario():
        async with _client() as client:
            await _start(client)
            h = _h(OWNER)
            today = today_tashkent()
            linked = await _debtor(client, "Ulangan", credit_limit=1000)
            other = await _debtor(client, "Oddiy")
            invite = (await client.post(f"{BASE}/debtors/{other}/invite", headers=h)).json()["link"]
            await _link(client, linked)
            r = await _add(client, linked, _entry("debt", 900, "1", due_date=today.isoformat()))
            entry_id = r.json()["entries"][0]["id"]
            order_id = await _order()
            assert (await client.get(BASE, headers=h)).json()["pro_active"] is True
            outbox.clear()

            await _set_plan("free")
            for path, body in (
                (f"debtors/{other}/invite", None),
                (f"orders/{order_id}", {}),
                ("export", None),
                ("debtors", {"name": "Yangi", "credit_limit": 5000}),
            ):
                r = await client.post(f"{BASE}/{path}", headers=h, json=body)
                assert r.status_code == 402 and "PRO" in r.json()["detail"], path
            url = f"{BASE}/debtors/{linked}"
            raised = {"name": "Ulangan", "credit_limit": 5000}
            assert (await client.put(url, headers=h, json=raised)).status_code == 402
            # Begona odam tarif holatini bilmaydi
            assert (await client.post(f"{BASE}/export", headers=_h(OTHER))).status_code == 403

            # Daftarning o'zi bepul: yozuvlar saqlanadi, chegara to'xtatmaydi, xabar ketmaydi
            assert (await client.get(BASE, headers=h)).json()["pro_active"] is False
            assert (await client.get(f"{BASE}/orders", headers=h)).json() == {
                "order_ids": [],
                "can_add": False,
            }
            assert (await _add(client, linked, _entry("debt", 5000, "2"))).status_code == 201
            assert (await _add(client, linked, _entry("payment", 100, "3"))).status_code == 201
            assert await send_debt_reminders() == 0
            await send_daily_shop_reports()
            assert not any("Nasiya" in m["text"] for m in outbox)
            outbox.clear()

            chat = _Chat()
            assert "debt:xlsx:1" in (await chat.tap(OWNER, "debt:menu:1"))[1]
            for data in ("debt:xlsx:1", f"debt:invite:1:{other}"):
                assert await chat.tap(OWNER, data) == ("", [])
            assert "Chegara" not in (await chat.tap(OWNER, f"debt:who:1:{linked}"))[0]
            assert "eskirgan" in (await chat.say(CUSTOMER, f"/start {invite.split('start=')[1]}"))[0]

            # Ulangan mijoz qarzini ko'raveradi, javob beradi va o'zi uzila oladi
            assert "5 800 so'm" in (await chat.tap(CUSTOMER, f"mydebt:show:{linked}"))[0]
            await chat.tap(CUSTOMER, f"mydebt:ans:{entry_id}:0")
            assert [m["to"] for m in outbox] == [OWNER]

            # PRO yoqilsa, ulanish va chegara o'z joyida, kutgan eslatma ham boradi
            outbox.clear()
            await _set_plan("pro")
            assert (await _add(client, linked, _entry("debt", 1, "4"))).status_code == 400
            assert await send_debt_reminders() == 1 and outbox[0]["to"] == CUSTOMER

            await _set_plan("free")
            r = await client.put(url, headers=h, json={"name": "Ulangan", "credit_limit": None})
            assert r.status_code == 200 and r.json()["debtor"]["credit_limit"] is None
            await chat.tap(CUSTOMER, f"mydebt:off:{linked}:1")
            r = await client.get(url, headers=h)
            assert r.json()["debtor"]["telegram_linked"] is False

    anyio.run(scenario)
