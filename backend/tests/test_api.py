import hashlib
import hmac
import io
import json
import os
import time
from datetime import timedelta
from urllib.parse import urlencode

import anyio
import httpx
import pytest
from PIL import Image
from sqlalchemy import select

# Test bazasi uchun muhit o'zgaruvchilarini ilovadan oldin o'rnatamiz
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///./test_ecotizim.db"
os.environ["ALLOW_DEV_AUTH"] = "true"
os.environ["LOCAL_MEDIA_DIR"] = "./test_media"

from app.core.config import settings
from app.core.redis import reset_memory_rate_limits
from app.core.security import (
    decrypt_token,
    derive_custom_webhook_secret,
    encrypt_token,
    verify_telegram_init_data,
)
from app.db.base import Base, utcnow
from app.db.session import AsyncSessionLocal, engine
from app.main import app
from app.models.core import CustomBot, Subscription, User
from app.models.shop import Shop, ShopOrder, ShopOrderItem
from app.services.media import compress_to_webp
from app.services.receipt import build_order_keyboard, format_order_receipt_html


def _build_signed_init_data(bot_token: str, user_obj: dict, auth_date: int | None = None) -> str:
    payload = {
        "auth_date": str(auth_date if auth_date is not None else int(time.time())),
        "query_id": "AAHdF6IQAAAAAN0XohDhrOrc",
        "user": json.dumps(user_obj, separators=(",", ":")),
    }
    data_check_string = "\n".join(f"{k}={v}" for k, v in sorted(payload.items()))
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    sig = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
    payload["hash"] = sig
    return urlencode(payload)


async def _reset_db() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    reset_memory_rate_limits()


def test_init_data_hmac_and_fernet_roundtrip():
    token = settings.BOT_TOKEN
    signed = _build_signed_init_data(token, {"id": 555001, "first_name": "Ali", "username": "ali_uz"})
    verified = verify_telegram_init_data(signed, token)
    assert verified is not None
    assert verified.telegram_id == 555001
    assert verified.full_name == "Ali"

    # Soxta hash rad etilishi kerak
    tampered = signed[:-4] + "0000"
    assert verify_telegram_init_data(tampered, token) is None

    # Muddati o'tgan auth_date rad etilishi kerak
    expired = _build_signed_init_data(token, {"id": 555001, "first_name": "Ali"}, auth_date=1000)
    assert verify_telegram_init_data(expired, token, max_age_seconds=3600) is None

    # Fernet AES-256 shifrlash
    secret = "999888777:AAH_sample_sub_bot_token_12345"
    encrypted = encrypt_token(secret)
    assert encrypted != secret
    assert decrypt_token(encrypted) == secret


def test_pillow_webp_compression_under_150kb():
    # Katta shovqinli rasm yaratib 150 KB dan kichik WebP ga siqamiz
    img = Image.effect_noise((1600, 1200), 100.0).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    raw_bytes = buf.getvalue()

    webp_bytes = compress_to_webp(raw_bytes, max_kb=150)
    assert len(webp_bytes) <= 150 * 1024
    with Image.open(io.BytesIO(webp_bytes)) as out_img:
        assert out_img.format == "WEBP"


def test_full_ecosystem_api_flows():
    async def scenario():
        await _reset_db()
        transport = httpx.ASGITransport(app=app)
        owner_headers = {"Authorization": "tma dev:10001:Madina"}
        buyer_headers = {"Authorization": "tma dev:20002:Aziz"}

        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            ready_resp = await client.get("/health/ready")
            assert ready_resp.status_code == 200
            assert ready_resp.json()["database"] == "ok"

            # 1. Do'kon yaratish + 14 kunlik Trial
            shop_resp = await client.post(
                "/api/v1/shops",
                headers=owner_headers,
                json={
                    "name": "Fargona Tort",
                    "slug": "fargona-tort",
                    "is_public": True,
                    "region": "Farg'ona viloyati",
                    "district": "Farg'ona shahri",
                    "category_type": "Tort va pishiriqlar",
                },
            )
            assert shop_resp.status_code == 201
            shop = shop_resp.json()
            assert shop["slug"] == "fargona-tort"

            # Private do'kon umumiy katalogda ko'rinmasligi kerak
            priv_resp = await client.post(
                "/api/v1/shops",
                headers=owner_headers,
                json={
                    "name": "Yopiq Do'kon",
                    "slug": "yopiq-dokon",
                    "is_public": False,
                    "region": "Farg'ona viloyati",
                    "district": "Marg'ilon shahri",
                    "category_type": "Kiyim",
                },
            )
            assert priv_resp.status_code == 201

            cat_resp = await client.get("/api/v1/catalog", params={"region": "Farg'ona viloyati"})
            assert cat_resp.status_code == 200
            slugs = [s["slug"] for s in cat_resp.json()]
            assert "fargona-tort" in slugs
            assert "yopiq-dokon" not in slugs

            # 2. Konstruktor theme_config saqlash
            theme_payload = shop["theme_config"]
            theme_payload["theme"]["primary_color"] = "#10B981"
            theme_resp = await client.put(
                "/api/v1/shops/fargona-tort/theme",
                headers=owner_headers,
                json={"theme_config": theme_payload},
            )
            assert theme_resp.status_code == 200
            assert theme_resp.json()["theme_config"]["theme"]["primary_color"] == "#10B981"

            # 3. Mahsulotlar + Trial tugaganda 10 ta bepul limit tekshiruvi
            cat_create = await client.post(
                "/api/v1/shops/fargona-tort/categories",
                headers=owner_headers,
                json={"name": "Tortlar", "emoji": "🎂", "sort_order": 1},
            )
            cat_id = cat_create.json()["id"]

            for i in range(1, 11):
                pr = await client.post(
                    "/api/v1/shops/fargona-tort/products",
                    headers=owner_headers,
                    json={
                        "category_id": cat_id,
                        "name": f"Tort #{i}",
                        "price": 150000,
                        "unit": "1 kg",
                        "is_available": i != 10,  # 10-chi mahsulot stop-listda
                    },
                )
                assert pr.status_code == 201

            # Trialni sun'iy tugatamiz -> 11-mahsulot 402 qaytarishi kerak
            async with AsyncSessionLocal() as db:
                sub_res = await db.execute(
                    select(Subscription).where(
                        Subscription.module == "shop", Subscription.target_id == shop["id"]
                    )
                )
                sub = sub_res.scalar_one()
                sub.plan = "free"
                sub.trial_ends_at = utcnow() - timedelta(days=1)
                await db.commit()

            blocked_pr = await client.post(
                "/api/v1/shops/fargona-tort/products",
                headers=owner_headers,
                json={"category_id": cat_id, "name": "Tort #11", "price": 120000},
            )
            assert blocked_pr.status_code == 402

            # Hamyonni to'ldirib PRO tarifga o'tish
            await client.post(
                "/api/v1/wallet/topup",
                headers=owner_headers,
                json={"amount": 100000, "description": "Test to'ldirish"},
            )
            upg = await client.post(
                f"/api/v1/subscriptions/shop/{shop['id']}/upgrade",
                headers=owner_headers,
            )
            assert upg.status_code == 200
            assert upg.json()["plan"] == "pro"

            # Endi 11-mahsulot qo'shiladi!
            ok_pr = await client.post(
                "/api/v1/shops/fargona-tort/products",
                headers=owner_headers,
                json={"category_id": cat_id, "name": "Tort #11", "price": 120000},
            )
            assert ok_pr.status_code == 201

            # 4. Buyurtma yaratish: backend narx hisoblaydi, stop-listni bloklaydi, rate limit (3/min)
            sf = (await client.get("/api/v1/shops/fargona-tort")).json()
            avail_prod = sf["products"][0]
            stop_prod = sf["products"][9]

            stop_order = await client.post(
                "/api/v1/shops/fargona-tort/orders",
                headers={"Authorization": "tma dev:20099:StopTester"},
                json={
                    "items": [{"product_id": stop_prod["id"], "quantity": 1}],
                    "pickup_type": "pickup",
                    "payment_method": "cash",
                    "customer_name": "StopTester",
                    "customer_phone": "+998901112299",
                },
            )
            assert stop_order.status_code == 400

            for idx in range(3):
                ord_resp = await client.post(
                    "/api/v1/shops/fargona-tort/orders",
                    headers=buyer_headers,
                    json={
                        "items": [{"product_id": avail_prod["id"], "quantity": 2}],
                        "pickup_type": "pickup",
                        "payment_method": "cash",
                        "customer_name": "Aziz",
                        "customer_phone": "+998901112233",
                        "payment_receipt_url": "/media/receipts/test-chek.webp",
                    },
                )
                assert ord_resp.status_code == 201
                ord_json = ord_resp.json()
                assert float(ord_json["total_amount"]) == 300000.0
                assert ord_json["order_number"] == 101 + idx

            last_order_id = ord_json["id"]

            # 4-chi buyurtma 1 daqiqada rate-limit (429) bo'lishi kerak
            rl_resp = await client.post(
                "/api/v1/shops/fargona-tort/orders",
                headers=buyer_headers,
                json={
                    "items": [{"product_id": avail_prod["id"], "quantity": 1}],
                    "pickup_type": "pickup",
                    "payment_method": "cash",
                    "customer_name": "Aziz",
                    "customer_phone": "+998901112233",
                },
            )
            assert rl_resp.status_code == 429

            # Buyurtma statusini "completed" ga o'tkazish + kanal cheki HTML tekshiruvi
            comp_resp = await client.patch(
                f"/api/v1/shops/fargona-tort/orders/{last_order_id}/status",
                headers=owner_headers,
                json={"status": "completed"},
            )
            assert comp_resp.status_code == 200
            assert comp_resp.json()["status"] == "completed"

            async with AsyncSessionLocal() as db:
                db_shop = (await db.execute(select(Shop).where(Shop.id == shop["id"]))).scalar_one()
                assert db_shop.last_order_number == 103
                db_order = (
                    await db.execute(select(ShopOrder).where(ShopOrder.id == last_order_id))
                ).scalar_one()
                db_items = list(
                    (await db.execute(select(ShopOrderItem).where(ShopOrderItem.order_id == last_order_id)))
                    .scalars()
                    .all()
                )
                receipt_html = format_order_receipt_html(db_shop, db_order, db_items)
                assert "🏁 Yakunlandi / Yetkazildi" in receipt_html
                assert "To'lov chekini ko'rish" in receipt_html
                assert f"{settings.WEBHOOK_BASE_URL.rstrip('/')}/media/receipts/test-chek.webp" in receipt_html

                kb = build_order_keyboard(db_order.id, "completed")
                kb_callbacks = [b.callback_data for row in kb.inline_keyboard for b in row]
                assert f"order_status:{db_order.id}:completed" in kb_callbacks

            # 5. Custom sub-bot initData tekshiruvi
            custom_token = "888777666:AAH_custom_bot_secret_token"
            async with AsyncSessionLocal() as db:
                owner_res = await db.execute(select(User).where(User.telegram_id == 10001))
                owner_u = owner_res.scalar_one()
                db.add(
                    CustomBot(
                        owner_id=owner_u.id,
                        bot_id=888777666,
                        bot_username="MadinaTortBot",
                        encrypted_token=encrypt_token(custom_token),
                        target_type="shop",
                        target_id=shop["id"],
                    )
                )
                await db.commit()

            custom_init_data = _build_signed_init_data(
                custom_token, {"id": 40004, "first_name": "SubBotBuyer"}
            )
            me_custom = await client.get(
                "/api/v1/me",
                headers={
                    "Authorization": f"tma {custom_init_data}",
                    "X-Bot-Id": "888777666",
                },
            )
            assert me_custom.status_code == 200
            assert me_custom.json()["telegram_id"] == 40004

    anyio.run(scenario)


def test_shop_constructor_validation_and_category_cleanup():
    async def scenario():
        await _reset_db()
        transport = httpx.ASGITransport(app=app)
        owner_headers = {"Authorization": "tma dev:10002:Konstruktor"}

        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            create_resp = await client.post(
                "/api/v1/shops",
                headers=owner_headers,
                json={
                    "name": "Test Konstruktor",
                    "slug": "test-konstruktor",
                    "is_public": True,
                    "region": "Farg'ona viloyati",
                    "district": "Farg'ona shahri",
                    "category_type": "Tort va pishiriqlar",
                },
            )
            assert create_resp.status_code == 201

            # Har ikkala to'lov usulini o'chirish rad etilishi kerak
            bad_pay = await client.patch(
                "/api/v1/shops/test-konstruktor",
                headers=owner_headers,
                json={"payment_cash_enabled": False, "payment_card_enabled": False},
            )
            assert bad_pay.status_code == 400

            # Karta to'lovini karta raqamisiz yoqish rad etilishi kerak
            bad_card = await client.patch(
                "/api/v1/shops/test-konstruktor",
                headers=owner_headers,
                json={"payment_card_enabled": True, "payment_card_number": ""},
            )
            assert bad_card.status_code == 400

            # To'g'ri karta ma'lumotlari bilan saqlash
            ok_patch = await client.patch(
                "/api/v1/shops/test-konstruktor",
                headers=owner_headers,
                json={
                    "payment_card_enabled": True,
                    "payment_card_number": "8600 1234 5678 9012",
                    "payment_card_holder": "TEST EGASI",
                },
            )
            assert ok_patch.status_code == 200
            assert ok_patch.json()["payment_card_enabled"] is True

            # Kategoriya va mahsulot yaratish
            cat_resp = await client.post(
                "/api/v1/shops/test-konstruktor/categories",
                headers=owner_headers,
                json={"name": "Pishiriqlar", "emoji": "🥐", "sort_order": 1},
            )
            assert cat_resp.status_code == 201
            cat_id = cat_resp.json()["id"]

            prod_resp = await client.post(
                "/api/v1/shops/test-konstruktor/products",
                headers=owner_headers,
                json={"category_id": cat_id, "name": "Kruassan", "price": 25000},
            )
            assert prod_resp.status_code == 201
            prod_id = prod_resp.json()["id"]

            # Mahsulotni tahrirlash
            edit_prod = await client.patch(
                f"/api/v1/shops/test-konstruktor/products/{prod_id}",
                headers=owner_headers,
                json={"name": "Shokoladli kruassan", "price": 30000, "description": "Yangi"},
            )
            assert edit_prod.status_code == 200
            assert edit_prod.json()["name"] == "Shokoladli kruassan"

            # Qisman theme_config normalizatsiya qilinishi va promo havola saqlanishi kerak
            norm_theme = await client.put(
                "/api/v1/shops/test-konstruktor/theme",
                headers=owner_headers,
                json={
                    "theme_config": {
                        "theme": {"mode": "light", "primary_color": "#0284C7"},
                        "branding": {
                            "promo_banners": [
                                {"id": 1, "title": "Aksiya", "link_category_id": cat_id}
                            ]
                        },
                        "sections_order": ["hero", "invalid_section"],
                    }
                },
            )
            assert norm_theme.status_code == 200
            tc = norm_theme.json()["theme_config"]
            assert tc["sections_order"] == [
                "hero",
                "announcement",
                "promos",
                "categories",
                "products",
                "footer",
            ]

            # Kategoriya o'chirilganda mahsulot category_id=None va promo link_category_id tozalanishi kerak
            del_cat = await client.delete(
                f"/api/v1/shops/test-konstruktor/categories/{cat_id}",
                headers=owner_headers,
            )
            assert del_cat.status_code == 204

            sf = (await client.get("/api/v1/shops/test-konstruktor")).json()
            assert sf["products"][0]["category_id"] is None
            assert "link_category_id" not in sf["shop"]["theme_config"]["branding"]["promo_banners"][0]
            assert "pro_ends_at" in sf

            # O'zbekcha tutuq belgisi bilan slug yaratish + footer kontaktlarini saqlash + o'chirish
            uz_shop = await client.post(
                "/api/v1/shops",
                headers=owner_headers,
                json={
                    "name": "Farg'ona Shirinliklari",
                    "is_public": False,
                    "region": "Farg'ona viloyati",
                    "district": "Farg'ona shahri",
                    "category_type": "Tort va pishiriqlar",
                },
            )
            assert uz_shop.status_code == 201
            assert uz_shop.json()["slug"] == "fargona-shirinliklari"

            # Begona foydalanuvchi o'chira olmasligi kerak (403)
            other_del = await client.delete(
                "/api/v1/shops/fargona-shirinliklari",
                headers={"Authorization": "tma dev:99999:Begona"},
            )
            assert other_del.status_code == 403

            # Egasi o'chira olishi kerak (204)
            own_del = await client.delete(
                "/api/v1/shops/fargona-shirinliklari",
                headers=owner_headers,
            )
            assert own_del.status_code == 204
            missing_get = await client.get("/api/v1/shops/fargona-shirinliklari")
            assert missing_get.status_code == 404

    anyio.run(scenario)


def test_bot_buyer_seller_menu_and_custom_bot_flows(monkeypatch):
    from aiogram import Bot
    from aiogram.client.default import DefaultBotProperties
    from aiogram.client.session.base import BaseSession
    from aiogram.enums import ParseMode
    from aiogram.types import Message as TgMessage, Update, User as TgUser

    from app.bot.main_bot import dispatcher
    from app.bot.state import reset_memory_bot_states
    from app.models.shop import Shop, ShopProduct

    class FakeBotSession(BaseSession):
        def __init__(self):
            super().__init__()
            self.calls: list[tuple[str, dict]] = []
            self._msg_seq = 100

        async def make_request(self, bot, method, timeout=None):
            method_name = method.__api_method__
            data = method.model_dump(exclude_none=True)
            self.calls.append((method_name, data))
            if method_name in ("sendMessage", "editMessageText"):
                self._msg_seq += 1
                return TgMessage(
                    message_id=self._msg_seq,
                    date=int(time.time()),
                    chat={"id": int(data.get("chat_id", 10001)), "type": "private"},
                    from_user=TgUser(id=999, is_bot=True, first_name="SuperBot"),
                    text=data.get("text", ""),
                )
            return True

        async def stream_content(self, url, headers=None, timeout=30, chunk_size=65536, raise_for_status=True):
            yield b""

        async def close(self):
            pass

    async def scenario():
        await _reset_db()
        reset_memory_bot_states()
        transport = httpx.ASGITransport(app=app)
        seller_headers = {"Authorization": "tma dev:50001:Sotuvchi"}

        # Mock Telegram Bot API HTTP so'rovlarini (getMe, setWebhook, setChatMenuButton, deleteWebhook)
        custom_bot_token = "777666555:AAH_valid_test_subbot_token_98765"

        def tg_mock_handler(request: httpx.Request) -> httpx.Response:
            url_str = str(request.url)
            if url_str.endswith("/getMe"):
                return httpx.Response(
                    200,
                    json={"ok": True, "result": {"id": 777666555, "is_bot": True, "username": "VodiyTortBot"}},
                )
            if url_str.endswith("/setWebhook") or url_str.endswith("/setChatMenuButton") or url_str.endswith("/deleteWebhook"):
                return httpx.Response(200, json={"ok": True, "result": True})
            return httpx.Response(404, json={"ok": False, "description": "Not found"})

        orig_async_client = httpx.AsyncClient

        class MockedTgClient(orig_async_client):
            def __init__(self, *args, **kwargs):
                if "transport" not in kwargs:
                    kwargs["transport"] = httpx.MockTransport(tg_mock_handler)
                super().__init__(*args, **kwargs)

        async with orig_async_client(transport=transport, base_url="http://test") as api_client:
            # 1. Sotuvchi API orqali ochiq do'kon yaratadi
            sh = (
                await api_client.post(
                    "/api/v1/shops",
                    headers=seller_headers,
                    json={
                        "name": "Vodiy Tort",
                        "slug": "vodiy-tort",
                        "is_public": True,
                        "region": "Farg'ona viloyati",
                        "district": "Marg'ilon shahri",
                        "category_type": "Tort va pishiriqlar",
                    },
                )
            ).json()

            # 2. Botda /start -> Xaridor va Sotuvchi tugmalari chiqishi kerak
            session = FakeBotSession()
            bot = Bot(
                token=settings.BOT_TOKEN,
                session=session,
                default=DefaultBotProperties(parse_mode=ParseMode.HTML),
            )
            upd_seq = 1

            async def send_msg(tg_id: int, text: str, full_name: str = "User"):
                nonlocal upd_seq
                upd_seq += 1
                payload = {
                    "update_id": upd_seq,
                    "message": {
                        "message_id": upd_seq,
                        "date": int(time.time()),
                        "chat": {"id": tg_id, "type": "private"},
                        "from": {"id": tg_id, "is_bot": False, "first_name": full_name},
                        "text": text,
                    },
                }
                await dispatcher.feed_update(bot, Update.model_validate(payload, context={"bot": bot}))

            async def send_cb(tg_id: int, data: str, full_name: str = "User"):
                nonlocal upd_seq
                upd_seq += 1
                payload = {
                    "update_id": upd_seq,
                    "callback_query": {
                        "id": f"cb_{upd_seq}",
                        "from": {"id": tg_id, "is_bot": False, "first_name": full_name},
                        "chat_instance": "ci_1",
                        "data": data,
                        "message": {
                            "message_id": 101,
                            "date": int(time.time()),
                            "chat": {"id": tg_id, "type": "private"},
                            "text": "msg",
                        },
                    },
                }
                await dispatcher.feed_update(bot, Update.model_validate(payload, context={"bot": bot}))

            await send_msg(60001, "/start", "Xaridor")
            start_call = next(c for c in session.calls if c[0] == "sendMessage" and "Kerakli bo'limni" in c[1]["text"])
            start_btns = [b["text"] for row in start_call[1]["reply_markup"]["inline_keyboard"] for b in row]
            assert "🛒 Xaridor" in start_btns
            assert "🏪 Sotuvchi" in start_btns

            # 3. Xaridor: Mini do'kon tugmasi + Viloyat -> Shahar -> Soha bo'yicha botda qidiruv
            session.calls.clear()
            await send_cb(60001, "buyer:menu", "Xaridor")
            buyer_menu_call = session.calls[0]
            buyer_rows = buyer_menu_call[1]["reply_markup"]["inline_keyboard"]
            assert any("web_app" in b for row in buyer_rows for b in row)

            session.calls.clear()
            await send_cb(60001, "buyer:regions", "Xaridor")
            reg_btns = [b for row in session.calls[0][1]["reply_markup"]["inline_keyboard"] for b in row]
            assert any(b["text"] == "Farg'ona viloyati" for b in reg_btns)

            await send_cb(60001, "buyer:r:0", "Xaridor")
            await send_cb(60001, "buyer:d:0", "Xaridor")
            session.calls.clear()
            await send_cb(60001, "buyer:c:0", "Xaridor")
            found_texts = [c[1]["text"] for c in session.calls if c[0] == "sendMessage"]
            assert any("Vodiy Tort" in t for t in found_texts)

            # 4. Sotuvchi: Menyuni botdan bosqichma-bosqich boshqarish (Nomi -> Narxi -> Birlik -> Kategoriya -> Rasmsiz)
            await send_cb(50001, "seller:menu", "Sotuvchi")
            await send_cb(50001, f"sm:menu:{sh['id']}", "Sotuvchi")
            await send_cb(50001, f"sm:add:{sh['id']}", "Sotuvchi")
            await send_msg(50001, "Napoleon 2 kg", "Sotuvchi")
            await send_msg(50001, "240000", "Sotuvchi")
            await send_cb(50001, "sm:addunit:1", "Sotuvchi")  # 1 kg
            await send_cb(50001, "sm:addcat:none", "Sotuvchi")
            await send_cb(50001, "sm:addsave", "Sotuvchi")

            sf = (await api_client.get("/api/v1/shops/vodiy-tort")).json()
            assert len(sf["products"]) == 1
            assert sf["products"][0]["name"] == "Napoleon 2 kg"
            assert float(sf["products"][0]["price"]) == 240000.0

            # Stop-list toggle bot ichida
            prod_id = sf["products"][0]["id"]
            await send_cb(50001, f"sm:ptoggle:{prod_id}", "Sotuvchi")
            sf_after = (await api_client.get("/api/v1/shops/vodiy-tort")).json()
            assert sf_after["products"][0]["is_available"] is False

            # 5. Shaxsiy botni botning o'zidan ulash (token yuborib) + API orqali uzish
            monkeypatch.setattr("app.services.custom_bot.httpx.AsyncClient", MockedTgClient)
            await send_cb(50001, f"sb:connect:{sh['id']}", "Sotuvchi")
            session.calls.clear()
            await send_msg(50001, custom_bot_token, "Sotuvchi")
            conn_msgs = [c[1]["text"] for c in session.calls if c[0] == "sendMessage"]
            assert any("@VodiyTortBot" in m for m in conn_msgs)

            bots_list = (await api_client.get("/api/v1/custom-bots", headers=seller_headers)).json()
            assert len(bots_list) == 1
            assert bots_list[0]["bot_username"] == "VodiyTortBot"

            # Sub-bot webhook /start -> faqat o'sha do'konni ochishi kerak
            session.calls.clear()
            async with AsyncSessionLocal() as db:
                cb_rec = (await db.execute(select(CustomBot).where(CustomBot.bot_id == 777666555))).scalar_one()
                sub_start = {
                    "update_id": 999,
                    "message": {
                        "message_id": 999,
                        "date": int(time.time()),
                        "chat": {"id": 60002, "type": "private"},
                        "from": {"id": 60002, "is_bot": False, "first_name": "SubBuyer"},
                        "text": "/start",
                    },
                }
                await dispatcher.feed_update(
                    bot,
                    Update.model_validate(sub_start, context={"bot": bot}),
                    custom_bot=cb_rec,
                )
            sub_msgs = [c[1]["text"] for c in session.calls if c[0] == "sendMessage"]
            assert any("Vodiy Tort" in m for m in sub_msgs)

            # Botni API orqali uzish (204)
            del_bot = await api_client.delete(
                f"/api/v1/custom-bots/{bots_list[0]['id']}",
                headers=seller_headers,
            )
            assert del_bot.status_code == 204
            assert (await api_client.get("/api/v1/custom-bots", headers=seller_headers)).json() == []

    anyio.run(scenario)


def test_security_wallet_topup_and_custom_webhook_secret(monkeypatch):
    async def scenario():
        await _reset_db()
        transport = httpx.ASGITransport(app=app)
        owner_headers = {"Authorization": "tma dev:70001:AdminOwner"}

        captured_webhook_payloads: list[dict] = []
        custom_bot_token = "777888999:AAH_secure_custom_bot_token_12345"

        def tg_mock_handler(request: httpx.Request) -> httpx.Response:
            url_str = str(request.url)
            if url_str.endswith("/getMe"):
                return httpx.Response(
                    200,
                    json={"ok": True, "result": {"id": 777888999, "is_bot": True, "username": "SecureShopBot"}},
                )
            if url_str.endswith("/setWebhook"):
                captured_webhook_payloads.append(json.loads(request.content.decode("utf-8")))
                return httpx.Response(200, json={"ok": True, "result": True})
            if url_str.endswith("/setChatMenuButton") or url_str.endswith("/deleteWebhook"):
                return httpx.Response(200, json={"ok": True, "result": True})
            return httpx.Response(404, json={"ok": False})

        orig_async_client = httpx.AsyncClient

        class MockedTgClient(orig_async_client):
            def __init__(self, *args, **kwargs):
                if "transport" not in kwargs:
                    kwargs["transport"] = httpx.MockTransport(tg_mock_handler)
                super().__init__(*args, **kwargs)

        monkeypatch.setattr("app.services.custom_bot.httpx.AsyncClient", MockedTgClient)

        async def fake_feed_update(bot_token: str, update_payload: dict, custom_bot=None):
            return None

        monkeypatch.setattr("app.bot.webhook.feed_update", fake_feed_update)

        async with orig_async_client(transport=transport, base_url="http://test") as client:
            sh = (
                await client.post(
                    "/api/v1/shops",
                    headers=owner_headers,
                    json={
                        "name": "Secure Shop",
                        "slug": "secure-shop",
                        "is_public": False,
                        "region": "Toshkent shahri",
                        "district": "Chilonzor tumani",
                        "category_type": "Kiyim-kechak",
                    },
                )
            ).json()

            # Custom bot ulashda setWebhook ga secret_token yuborilishi shart
            reg_resp = await client.post(
                "/api/v1/custom-bots",
                headers=owner_headers,
                json={"token": custom_bot_token, "target_type": "shop", "target_id": sh["id"]},
            )
            assert reg_resp.status_code == 201
            expected_secret = derive_custom_webhook_secret(777888999)
            assert expected_secret
            assert len(captured_webhook_payloads) == 1
            assert captured_webhook_payloads[0]["secret_token"] == expected_secret

            # Production muhitida xavfsizlik tekshiruvlari
            monkeypatch.setattr(settings, "ENV", "production")
            monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", "70001")

            regular_init = _build_signed_init_data(
                settings.BOT_TOKEN, {"id": 70002, "first_name": "OddiyUser"}
            )
            admin_init = _build_signed_init_data(
                settings.BOT_TOKEN, {"id": 70001, "first_name": "AdminOwner"}
            )

            # Oddiy foydalanuvchi productionda hamyonni to'ldira olmasligi kerak (403)
            denied_topup = await client.post(
                "/api/v1/wallet/topup",
                headers={"Authorization": f"tma {regular_init}"},
                json={"amount": 50000, "description": "Hack"},
            )
            assert denied_topup.status_code == 403

            # ADMIN_TELEGRAM_IDS dagi admin to'ldira olishi kerak (200)
            admin_topup = await client.post(
                "/api/v1/wallet/topup",
                headers={"Authorization": f"tma {admin_init}"},
                json={"amount": 50000, "description": "Admin topup"},
            )
            assert admin_topup.status_code == 200
            assert float(admin_topup.json()["balance"]) == 50000.0

            # Custom bot webhook secret_token tekshiruvi (production)
            no_secret = await client.post("/webhook/custom/777888999", json={"update_id": 1})
            assert no_secret.status_code == 403

            wrong_secret = await client.post(
                "/webhook/custom/777888999",
                headers={"X-Telegram-Bot-Api-Secret-Token": "wrong-token"},
                json={"update_id": 2},
            )
            assert wrong_secret.status_code == 403

            valid_secret = await client.post(
                "/webhook/custom/777888999",
                headers={"X-Telegram-Bot-Api-Secret-Token": expected_secret},
                json={"update_id": 3},
            )
            assert valid_secret.status_code == 200
            assert valid_secret.json() == {"ok": True}

    anyio.run(scenario)


def test_order_status_callback_authorization():
    from aiogram import Bot
    from aiogram.client.default import DefaultBotProperties
    from aiogram.client.session.base import BaseSession
    from aiogram.enums import ParseMode
    from aiogram.types import (
        ChatMemberAdministrator,
        ChatMemberMember,
        Message as TgMessage,
        Update,
        User as TgUser,
    )

    from app.bot.main_bot import dispatcher

    class AuthCheckSession(BaseSession):
        def __init__(self, admin_ids: set[int]):
            super().__init__()
            self.admin_ids = admin_ids
            self.calls: list[tuple[str, dict]] = []

        async def make_request(self, bot, method, timeout=None):
            method_name = method.__api_method__
            data = method.model_dump(exclude_none=True)
            self.calls.append((method_name, data))
            if method_name == "getChatMember":
                uid = int(data["user_id"])
                tg_user = TgUser(id=uid, is_bot=False, first_name=f"U{uid}")
                if uid in self.admin_ids:
                    return ChatMemberAdministrator.model_construct(
                        status="administrator",
                        user=tg_user,
                        can_be_edited=False,
                        is_anonymous=False,
                        can_manage_chat=True,
                    )
                return ChatMemberMember(user=tg_user)
            if method_name in ("sendMessage", "editMessageText"):
                return TgMessage(
                    message_id=200,
                    date=int(time.time()),
                    chat={"id": int(data.get("chat_id", -100123456)), "type": "channel"},
                    from_user=TgUser(id=999, is_bot=True, first_name="SuperBot"),
                    text=data.get("text", ""),
                )
            return True

        async def stream_content(self, url, headers=None, timeout=30, chunk_size=65536, raise_for_status=True):
            yield b""

        async def close(self):
            pass

    async def scenario():
        await _reset_db()
        transport = httpx.ASGITransport(app=app)
        owner_headers = {"Authorization": "tma dev:80001:ShopOwner"}
        buyer_headers = {"Authorization": "tma dev:80002:Buyer"}
        channel_id = -1001234567890
        channel_admin_id = 80003
        stranger_id = 80004

        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            sh = (
                await client.post(
                    "/api/v1/shops",
                    headers=owner_headers,
                    json={
                        "name": "Kanal Do'kon",
                        "slug": "kanal-dokon",
                        "is_public": True,
                        "region": "Farg'ona viloyati",
                        "district": "Farg'ona shahri",
                        "category_type": "Oziq-ovqat",
                        "channel_id": str(channel_id),
                    },
                )
            ).json()
            pr = (
                await client.post(
                    "/api/v1/shops/kanal-dokon/products",
                    headers=owner_headers,
                    json={"name": "Non", "price": 5000},
                )
            ).json()
            ord_json = (
                await client.post(
                    "/api/v1/shops/kanal-dokon/orders",
                    headers=buyer_headers,
                    json={
                        "items": [{"product_id": pr["id"], "quantity": 2}],
                        "pickup_type": "pickup",
                        "payment_method": "cash",
                        "customer_name": "Buyer",
                        "customer_phone": "+998901112233",
                    },
                )
            ).json()
            order_id = ord_json["id"]

        session = AuthCheckSession(admin_ids={channel_admin_id})
        bot = Bot(
            token=settings.BOT_TOKEN,
            session=session,
            default=DefaultBotProperties(parse_mode=ParseMode.HTML),
        )
        seq = 1

        async def click_status(actor_id: int, chat_id: int, chat_type: str, target_status: str):
            nonlocal seq
            seq += 1
            payload = {
                "update_id": seq,
                "callback_query": {
                    "id": f"cb_{seq}",
                    "from": {"id": actor_id, "is_bot": False, "first_name": f"User{actor_id}"},
                    "chat_instance": "ci_auth",
                    "data": f"order_status:{order_id}:{target_status}",
                    "message": {
                        "message_id": 500,
                        "date": int(time.time()),
                        "chat": {"id": chat_id, "type": chat_type},
                        "text": "Chek",
                    },
                },
            }
            await dispatcher.feed_update(bot, Update.model_validate(payload, context={"bot": bot}))

        # 1. Begona foydalanuvchi shaxsiy chatdan bosa -> rad etiladi
        await click_status(stranger_id, stranger_id, "private", "accepted")
        async with AsyncSessionLocal() as db:
            o = (await db.execute(select(ShopOrder).where(ShopOrder.id == order_id))).scalar_one()
            assert o.status == "new"

        # 2. Kanaldagi oddiy obunachi (admin emas) bosa -> rad etiladi
        await click_status(stranger_id, channel_id, "channel", "accepted")
        async with AsyncSessionLocal() as db:
            o = (await db.execute(select(ShopOrder).where(ShopOrder.id == order_id))).scalar_one()
            assert o.status == "new"

        # 3. Kanal admini do'kon kanalidan bosa -> qabul qilinadi
        await click_status(channel_admin_id, channel_id, "channel", "accepted")
        async with AsyncSessionLocal() as db:
            o = (await db.execute(select(ShopOrder).where(ShopOrder.id == order_id))).scalar_one()
            assert o.status == "accepted"

        # 4. Do'kon egasi "completed" holatiga o'tkaza oladi
        await click_status(80001, channel_id, "channel", "completed")
        async with AsyncSessionLocal() as db:
            o = (await db.execute(select(ShopOrder).where(ShopOrder.id == order_id))).scalar_one()
            assert o.status == "completed"

    anyio.run(scenario)
