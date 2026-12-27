import asyncio
import base64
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
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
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


def _build_signed_init_data(
    bot_token: str,
    user_obj: dict,
    auth_date: int | None = None,
    telegram_key: Ed25519PrivateKey | None = None,
) -> str:
    """`telegram_key` berilsa, Telegram kabi Ed25519 `signature` maydonini ham qo'shadi."""
    payload = {
        "auth_date": str(auth_date if auth_date is not None else int(time.time())),
        "query_id": "AAHdF6IQAAAAAN0XohDhrOrc",
        "user": json.dumps(user_obj, separators=(",", ":")),
    }
    if telegram_key is not None:
        signed_text = f"{bot_token.split(':')[0]}:WebAppData\n" + "\n".join(
            f"{k}={v}" for k, v in sorted(payload.items())
        )
        signature = telegram_key.sign(signed_text.encode())
        payload["signature"] = base64.urlsafe_b64encode(signature).decode().rstrip("=")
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


def test_full_ecosystem_api_flows(monkeypatch):
    telegram_key = Ed25519PrivateKey.generate()
    monkeypatch.setattr(
        "app.core.security.TELEGRAM_PUBLIC_KEY", telegram_key.public_key().public_bytes_raw()
    )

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

            # 1-qadam: Hamyonni to'ldirib bir martalik Qo'shilish to'lovini (15,000) to'lash -> Abadiy Bepul tarif
            await client.post(
                "/api/v1/wallet/topup",
                headers=owner_headers,
                json={"amount": 100000, "description": "Test to'ldirish"},
            )
            join_resp = await client.post(
                f"/api/v1/subscriptions/shop/{shop['id']}/upgrade",
                headers=owner_headers,
            )
            assert join_resp.status_code == 200
            assert join_resp.json()["plan"] == "free"
            assert join_resp.json()["joined_at"] is not None

            # 2-qadam: Maxsus PRO tarifga o'tish (40,000/oy)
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
                custom_token, {"id": 40004, "first_name": "SubBotBuyer"}, telegram_key=telegram_key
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
                        "theme": {"mode": "light", "primary_color": "#0284C7", "style": "premium"},
                        "branding": {
                            "promo_banners": [
                                {"id": 1, "title": "Aksiya", "link_category_id": cat_id}
                            ]
                        },
                        "blocks": [
                            {"id": "it1", "type": "image_text", "text": "Matn", "link_category_id": cat_id}
                        ],
                        "sections_order": ["hero", "invalid_section"],
                    }
                },
            )
            assert norm_theme.status_code == 200
            tc = norm_theme.json()["theme_config"]
            assert tc["theme"]["style"] == "premium"
            assert tc["sections_order"] == [
                "hero",
                "announcement",
                "promos",
                "categories",
                "products",
                "block:it1",
                "info",
                "footer",
            ]
            assert tc["blocks"][0]["link_category_id"] == cat_id

            # Kategoriya o'chirilganda mahsulot category_id=None va promo link_category_id tozalanishi kerak
            del_cat = await client.delete(
                f"/api/v1/shops/test-konstruktor/categories/{cat_id}",
                headers=owner_headers,
            )
            assert del_cat.status_code == 204

            sf = (await client.get("/api/v1/shops/test-konstruktor")).json()
            assert sf["products"][0]["category_id"] is None
            assert "link_category_id" not in sf["shop"]["theme_config"]["branding"]["promo_banners"][0]
            assert "link_category_id" not in sf["shop"]["theme_config"]["blocks"][0]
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


def test_payments_click_and_payme_webhooks_idempotent(monkeypatch):
    import base64
    from app.models.core import PaymentInvoice, WalletTransaction
    from app.services.payments import compute_click_complete_sign, compute_click_prepare_sign

    async def scenario():
        await _reset_db()
        monkeypatch.setattr(settings, "CLICK_MERCHANT_ID", "12345")
        monkeypatch.setattr(settings, "CLICK_SERVICE_ID", "67890")
        monkeypatch.setattr(settings, "CLICK_SECRET_KEY", "test_click_secret")
        monkeypatch.setattr(settings, "PAYME_MERCHANT_ID", "payme_m_1")
        monkeypatch.setattr(settings, "PAYME_KEY", "test_payme_key")

        transport = httpx.ASGITransport(app=app)
        user_headers = {"Authorization": "tma dev:91001:PayUser"}

        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # 1. Click invoice yaratish
            inv_resp = await client.post(
                "/api/v1/payments/invoices",
                headers=user_headers,
                json={"provider": "click", "amount": 49000},
            )
            assert inv_resp.status_code == 201
            inv = inv_resp.json()
            assert inv["is_configured"] is True
            assert "my.click.uz/services/pay" in inv["checkout_url"]
            inv_id = str(inv["id"])

            # Noto'g'ri sign -> error -1
            bad_prep = await client.post(
                "/api/v1/payments/click/prepare",
                data={
                    "click_trans_id": "9001",
                    "service_id": "67890",
                    "merchant_trans_id": inv_id,
                    "amount": "49000",
                    "action": "0",
                    "sign_time": "2026-12-11 18:00:00",
                    "sign_string": "bad_sign",
                },
            )
            assert bad_prep.json()["error"] == -1

            # To'g'ri prepare
            prep_sign = compute_click_prepare_sign(
                "9001", "67890", inv_id, "49000", "0", "2026-12-11 18:00:00"
            )
            ok_prep = await client.post(
                "/api/v1/payments/click/prepare",
                data={
                    "click_trans_id": "9001",
                    "service_id": "67890",
                    "merchant_trans_id": inv_id,
                    "amount": "49000",
                    "action": "0",
                    "sign_time": "2026-12-11 18:00:00",
                    "sign_string": prep_sign,
                },
            )
            assert ok_prep.json()["error"] == 0

            # Complete ni 2 marta yuboramiz -> idempotent bo'lishi shart!
            comp_sign = compute_click_complete_sign(
                "9001", "67890", inv_id, inv_id, "49000", "1", "2026-12-11 18:01:00"
            )
            for _ in range(2):
                comp = await client.post(
                    "/api/v1/payments/click/complete",
                    data={
                        "click_trans_id": "9001",
                        "service_id": "67890",
                        "merchant_trans_id": inv_id,
                        "merchant_prepare_id": inv_id,
                        "amount": "49000",
                        "action": "1",
                        "error": "0",
                        "sign_time": "2026-12-11 18:01:00",
                        "sign_string": comp_sign,
                    },
                )
                assert comp.json()["error"] == 0

            wallet1 = (await client.get("/api/v1/wallet", headers=user_headers)).json()
            assert float(wallet1["balance"]) == 49000.0
            assert len(wallet1["transactions"]) == 1

            # 2. Payme invoice yaratish va JSON-RPC webhook
            p_inv = (
                await client.post(
                    "/api/v1/payments/invoices",
                    headers=user_headers,
                    json={"provider": "payme", "amount": 50000},
                )
            ).json()
            assert "checkout.paycom.uz/" in p_inv["checkout_url"]
            p_inv_id = p_inv["id"]

            # Noto'g'ri Basic Auth -> -32504
            bad_auth = await client.post(
                "/api/v1/payments/payme",
                headers={"Authorization": "Basic d3Jvbmc6d3Jvbmc="},
                json={"id": 1, "method": "CheckPerformTransaction", "params": {}},
            )
            assert bad_auth.json()["error"]["code"] == -32504

            payme_auth = "Basic " + base64.b64encode(b"Paycom:test_payme_key").decode("ascii")
            chk = await client.post(
                "/api/v1/payments/payme",
                headers={"Authorization": payme_auth},
                json={
                    "id": 2,
                    "method": "CheckPerformTransaction",
                    "params": {"amount": 5000000, "account": {"invoice_id": p_inv_id}},
                },
            )
            assert chk.json()["result"]["allow"] is True

            crt = await client.post(
                "/api/v1/payments/payme",
                headers={"Authorization": payme_auth},
                json={
                    "id": 3,
                    "method": "CreateTransaction",
                    "params": {"id": "payme_tx_77", "amount": 5000000, "account": {"invoice_id": p_inv_id}},
                },
            )
            assert crt.json()["result"]["state"] == 1

            # PerformTransaction 2 marta -> idempotent!
            for req_id in (4, 5):
                perf = await client.post(
                    "/api/v1/payments/payme",
                    headers={"Authorization": payme_auth},
                    json={"id": req_id, "method": "PerformTransaction", "params": {"id": "payme_tx_77"}},
                )
                assert perf.json()["result"]["state"] == 2

            wallet2 = (await client.get("/api/v1/wallet", headers=user_headers)).json()
            assert float(wallet2["balance"]) == 99000.0
            assert len(wallet2["transactions"]) == 2

    anyio.run(scenario)


def test_subscription_worker_reminders_autorenew_and_grace_period():
    from decimal import Decimal
    from app.workers.scheduler import (
        check_expiring_subscriptions,
        enforce_custom_bot_grace_period,
        process_expired_pro_subscriptions,
        reset_memory_reminders,
    )

    async def scenario():
        await _reset_db()
        reset_memory_reminders()
        transport = httpx.ASGITransport(app=app)
        h_rich = {"Authorization": "tma dev:92001:RichOwner"}
        h_poor = {"Authorization": "tma dev:92002:PoorOwner"}

        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            sh_rich = (
                await client.post(
                    "/api/v1/shops",
                    headers=h_rich,
                    json={
                        "name": "Rich Shop",
                        "slug": "rich-shop",
                        "is_public": True,
                        "region": "Toshkent shahri",
                        "district": "Yunusobod",
                        "category_type": "Oziq-ovqat",
                    },
                )
            ).json()
            sh_poor = (
                await client.post(
                    "/api/v1/shops",
                    headers=h_poor,
                    json={
                        "name": "Poor Shop",
                        "slug": "poor-shop",
                        "is_public": True,
                        "region": "Toshkent shahri",
                        "district": "Chilonzor",
                        "category_type": "Kiyim-kechak",
                    },
                )
            ).json()

            # Rich owner hamyonida 100,000 so'm bor, Poor ownerda 10,000 so'm
            await client.post("/api/v1/wallet/topup", headers=h_rich, json={"amount": 100000})
            await client.post("/api/v1/wallet/topup", headers=h_poor, json={"amount": 10000})

            now = utcnow()
            async with AsyncSessionLocal() as db:
                # 1. Reminder testi: sh_rich trial tugashiga 2 kun qolgan
                sub_rich = (
                    await db.execute(select(Subscription).where(Subscription.target_id == sh_rich["id"]))
                ).scalar_one()
                sub_rich.trial_ends_at = now + timedelta(days=2)

                # sh_poor PRO muddati 4 kun oldin tugagan (grace period 3 kundan o'tgan)
                sub_poor = (
                    await db.execute(select(Subscription).where(Subscription.target_id == sh_poor["id"]))
                ).scalar_one()
                sub_poor.plan = "pro"
                sub_poor.pro_ends_at = now - timedelta(days=4)
                sub_poor.trial_ends_at = now - timedelta(days=34)

                poor_user = (await db.execute(select(User).where(User.telegram_id == 92002))).scalar_one()
                db.add(
                    CustomBot(
                        owner_id=poor_user.id,
                        bot_id=9200299,
                        bot_username="PoorShopBot",
                        encrypted_token=encrypt_token("9200299:AAH_poor_shop_bot_token_12345"),
                        target_type="shop",
                        target_id=sh_poor["id"],
                        is_active=True,
                    )
                )
                await db.commit()

            # Eslatma birinchi marta yuboriladi, ikkinchi marta takrorlanmaydi (dedup)
            sent1 = await check_expiring_subscriptions()
            sent2 = await check_expiring_subscriptions()
            assert sent1 == 1
            assert sent2 == 0

            # Endi sh_rich ni ham muddati tugagan PRO qilamiz -> auto_renew bo'lishi kerak
            async with AsyncSessionLocal() as db:
                sub_rich = (
                    await db.execute(select(Subscription).where(Subscription.target_id == sh_rich["id"]))
                ).scalar_one()
                sub_rich.plan = "pro"
                sub_rich.pro_ends_at = now - timedelta(hours=1)
                sub_rich.auto_renew = True
                await db.commit()

            res_pro = await process_expired_pro_subscriptions()
            assert res_pro["renewed"] == 1
            assert res_pro["downgraded"] == 1

            # Rich balansidan 15,000 yechilgan bo'lishi kerak (85,000 qoladi)
            w_rich = (await client.get("/api/v1/wallet", headers=h_rich)).json()
            assert float(w_rich["balance"]) == float(100000 - settings.PRO_SHOP_MONTHLY_PRICE)

            # 1-sub-bot Free tarifda ham abadiy bepul — grace period o'tganda ham pauza qilinmaydi
            paused = await enforce_custom_bot_grace_period()
            assert paused == 0
            async with AsyncSessionLocal() as db:
                cb = (await db.execute(select(CustomBot).where(CustomBot.bot_id == 9200299))).scalar_one()
                assert cb.is_active is True

            # Poor owner hisobini to'ldirib PRO yoqsa (pro_ends_at avval bo'lgani uchun 40,000 oylik to'lov yechiladi)
            await client.post("/api/v1/wallet/topup", headers=h_poor, json={"amount": 35000})
            upg = await client.post(f"/api/v1/subscriptions/shop/{sh_poor['id']}/upgrade", headers=h_poor)
            assert upg.status_code == 200
            assert upg.json()["plan"] == "pro"
            w_poor = (await client.get("/api/v1/wallet", headers=h_poor)).json()
            assert float(w_poor["balance"]) == float(10000 + 35000 - settings.PRO_SHOP_MONTHLY_PRICE)

    anyio.run(scenario)


def test_my_orders_and_min_prep_hours_validation():
    from datetime import datetime
    from zoneinfo import ZoneInfo

    async def scenario():
        await _reset_db()
        transport = httpx.ASGITransport(app=app)
        owner_h = {"Authorization": "tma dev:93001:CakeOwner"}
        buyer_h = {"Authorization": "tma dev:93002:CakeBuyer"}

        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            await client.post(
                "/api/v1/shops",
                headers=owner_h,
                json={
                    "name": "Cake Studio",
                    "slug": "cake-studio",
                    "is_public": True,
                    "region": "Farg'ona viloyati",
                    "district": "Farg'ona shahri",
                    "category_type": "Tort va pishiriqlar",
                },
            )
            await client.patch(
                "/api/v1/shops/cake-studio",
                headers=owner_h,
                json={"min_prep_hours": 4},
            )
            pr = (
                await client.post(
                    "/api/v1/shops/cake-studio/products",
                    headers=owner_h,
                    json={"name": "Medovik", "price": 180000},
                )
            ).json()

            tz = ZoneInfo("Asia/Tashkent")
            too_soon = (datetime.now(tz) + timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M")
            bad_ord = await client.post(
                "/api/v1/shops/cake-studio/orders",
                headers=buyer_h,
                json={
                    "items": [{"product_id": pr["id"], "quantity": 1}],
                    "pickup_type": "pickup",
                    "payment_method": "cash",
                    "delivery_time": too_soon,
                    "customer_name": "CakeBuyer",
                    "customer_phone": "+998901234567",
                },
            )
            assert bad_ord.status_code == 400

            valid_time = (datetime.now(tz) + timedelta(hours=5)).strftime("%Y-%m-%dT%H:%M")
            ok_ord = await client.post(
                "/api/v1/shops/cake-studio/orders",
                headers=buyer_h,
                json={
                    "items": [{"product_id": pr["id"], "quantity": 1}],
                    "pickup_type": "pickup",
                    "payment_method": "cash",
                    "delivery_time": valid_time,
                    "customer_name": "CakeBuyer",
                    "customer_phone": "+998901234567",
                },
            )
            assert ok_ord.status_code == 201

            my_orders = (await client.get("/api/v1/my-orders", headers=buyer_h)).json()
            assert len(my_orders) == 1
            assert my_orders[0]["shop_slug"] == "cake-studio"
            assert my_orders[0]["shop_name"] == "Cake Studio"

    anyio.run(scenario)


def test_stage3_analytics_delivery_promos_broadcast_and_staff():
    from decimal import Decimal
    from app.workers.scheduler import reset_memory_reminders, send_daily_shop_reports

    async def scenario():
        await _reset_db()
        reset_memory_reminders()
        transport = httpx.ASGITransport(app=app)
        owner_h = {"Authorization": "tma dev:91001:ShopOwner"}
        buyer_h = {"Authorization": "tma dev:91002:ShopBuyer"}
        op_h = {"Authorization": "tma dev:91003:ShopOperator"}
        mgr_h = {"Authorization": "tma dev:91004:ShopManager"}

        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            # Foydalanuvchilarni ro'yxatdan o'tkazamiz
            assert (await client.get("/api/v1/me", headers=op_h)).status_code == 200
            assert (await client.get("/api/v1/me", headers=mgr_h)).status_code == 200

            shop = (
                await client.post(
                    "/api/v1/shops",
                    headers=owner_h,
                    json={
                        "name": "Market Pro",
                        "slug": "market-pro",
                        "is_public": True,
                        "region": "Toshkent shahri",
                        "district": "Chilonzor",
                        "category_type": "Oziq-ovqat",
                    },
                )
            ).json()
            assert shop["slug"] == "market-pro"

            # 1. Yetkazib berish narxi va bepul chegara
            upd = await client.patch(
                "/api/v1/shops/market-pro",
                headers=owner_h,
                json={"delivery_fee": 15000, "free_delivery_threshold": 150000},
            )
            assert upd.status_code == 200
            assert Decimal(str(upd.json()["delivery_fee"])) == Decimal("15000")
            assert Decimal(str(upd.json()["free_delivery_threshold"])) == Decimal("150000")

            # 2. Chegirmali mahsulot (compare_at_price)
            bad_p = await client.post(
                "/api/v1/shops/market-pro/products",
                headers=owner_h,
                json={"name": "Somsa", "price": 50000, "compare_at_price": 40000},
            )
            assert bad_p.status_code == 400

            p1 = (
                await client.post(
                    "/api/v1/shops/market-pro/products",
                    headers=owner_h,
                    json={"name": "Lavash", "price": 40000, "compare_at_price": 50000},
                )
            ).json()
            assert Decimal(str(p1["compare_at_price"])) == Decimal("50000")

            # 3. Promo-kod CRUD va validatsiya
            promo_resp = await client.post(
                "/api/v1/shops/market-pro/promocodes",
                headers=owner_h,
                json={
                    "code": "sale10",
                    "discount_type": "percent",
                    "discount_value": 10,
                    "min_order_amount": 50000,
                    "max_uses": 1,
                },
            )
            assert promo_resp.status_code == 201
            promo = promo_resp.json()
            assert promo["code"] == "SALE10"

            # Minimal summadan past bo'lsa rad etiladi
            val_low = (
                await client.post(
                    "/api/v1/shops/market-pro/promocodes/validate",
                    json={"code": "SALE10", "subtotal": 40000},
                )
            ).json()
            assert val_low["valid"] is False

            val_ok = (
                await client.post(
                    "/api/v1/shops/market-pro/promocodes/validate",
                    json={"code": "SALE10", "subtotal": 80000},
                )
            ).json()
            assert val_ok["valid"] is True
            assert Decimal(str(val_ok["discount_amount"])) == Decimal("8000")

            # 4. Buyurtma #1: delivery + promo (80,000 - 8,000 + 15,000 = 87,000)
            ord1 = await client.post(
                "/api/v1/shops/market-pro/orders",
                headers=buyer_h,
                json={
                    "items": [{"product_id": p1["id"], "quantity": 2}],
                    "pickup_type": "delivery",
                    "address": "Chilonzor 5",
                    "payment_method": "cash",
                    "customer_name": "Buyer",
                    "customer_phone": "+998901112233",
                    "promocode": "sale10",
                },
            )
            assert ord1.status_code == 201
            o1 = ord1.json()
            assert Decimal(str(o1["subtotal_amount"])) == Decimal("80000")
            assert Decimal(str(o1["discount_amount"])) == Decimal("8000")
            assert Decimal(str(o1["delivery_fee"])) == Decimal("15000")
            assert Decimal(str(o1["total_amount"])) == Decimal("87000")
            assert o1["promocode_code"] == "SALE10"

            # Chek HTMLda chegirma va yetkazish chiqishini tekshiramiz
            async with AsyncSessionLocal() as db:
                db_shop = (await db.execute(select(Shop).where(Shop.id == shop["id"]))).scalar_one()
                db_order = (await db.execute(select(ShopOrder).where(ShopOrder.id == o1["id"]))).scalar_one()
                db_items = list(
                    (await db.execute(select(ShopOrderItem).where(ShopOrderItem.order_id == o1["id"]))).scalars().all()
                )
                html_text = format_order_receipt_html(db_shop, db_order, db_items)
                assert "Chegirma (SALE10)" in html_text
                assert "Yetkazib berish" in html_text

            # max_uses=1 tugagan, ikkinchi marta ishlamasligi kerak
            ord_fail_promo = await client.post(
                "/api/v1/shops/market-pro/orders",
                headers=buyer_h,
                json={
                    "items": [{"product_id": p1["id"], "quantity": 2}],
                    "pickup_type": "pickup",
                    "payment_method": "cash",
                    "customer_name": "Buyer",
                    "customer_phone": "+998901112233",
                    "promocode": "SALE10",
                },
            )
            assert ord_fail_promo.status_code == 400

            # 5. Buyurtma #2: 4 * 40,000 = 160,000 >= 150,000 -> bepul yetkazib berish!
            ord2 = await client.post(
                "/api/v1/shops/market-pro/orders",
                headers=buyer_h,
                json={
                    "items": [{"product_id": p1["id"], "quantity": 4}],
                    "pickup_type": "delivery",
                    "address": "Chilonzor 5",
                    "payment_method": "cash",
                    "customer_name": "Buyer",
                    "customer_phone": "+998901112233",
                },
            )
            assert ord2.status_code == 201
            o2 = ord2.json()
            assert Decimal(str(o2["delivery_fee"])) == Decimal("0")
            assert Decimal(str(o2["total_amount"])) == Decimal("160000")

            # 6. Analitika va 21:00 kunlik hisobot
            an = (await client.get("/api/v1/shops/market-pro/analytics?period=7d", headers=owner_h)).json()
            assert an["orders_count"] == 2
            assert Decimal(str(an["total_revenue"])) == Decimal("247000")
            assert len(an["top_products"]) == 1
            assert an["top_products"][0]["quantity"] == 6

            sent_reports = await send_daily_shop_reports()
            assert sent_reports == 1
            # Dedup: o'sha kuni qayta yuborilmaydi
            assert await send_daily_shop_reports() == 0

            # 7. Mijozlar ro'yxati va Broadcast (Trialda ishlaydi, 2-chi marta 429)
            custs = (await client.get("/api/v1/shops/market-pro/customers", headers=owner_h)).json()
            assert len(custs) == 1
            assert custs[0]["orders_count"] == 2
            assert custs[0]["can_message"] is True

            bc1 = await client.post(
                "/api/v1/shops/market-pro/broadcast",
                headers=owner_h,
                json={"message": "Bugun barcha lavashlarga 10% chegirma!"},
            )
            assert bc1.status_code == 200
            assert bc1.json()["total_recipients"] == 1

            bc2 = await client.post(
                "/api/v1/shops/market-pro/broadcast",
                headers=owner_h,
                json={"message": "Qayta xabar"},
            )
            assert bc2.status_code == 429

            # 8. Xodimlar (Staff RBAC)
            st_op = await client.post(
                "/api/v1/shops/market-pro/staff",
                headers=owner_h,
                json={"telegram_id": 91003, "role": "operator"},
            )
            assert st_op.status_code == 201
            st_mgr = await client.post(
                "/api/v1/shops/market-pro/staff",
                headers=owner_h,
                json={"telegram_id": 91004, "role": "manager"},
            )
            assert st_mgr.status_code == 201

            # Operator my-shops da do'konni ko'radi
            op_shops = (await client.get("/api/v1/my-shops", headers=op_h)).json()
            assert len(op_shops) == 1
            assert op_shops[0]["access_role"] == "operator"

            # Operator buyurtma statusini va stop-listni o'zgartira oladi
            assert (await client.get("/api/v1/shops/market-pro/orders", headers=op_h)).status_code == 200
            assert (
                await client.patch(
                    f"/api/v1/shops/market-pro/orders/{o1['id']}/status",
                    headers=op_h,
                    json={"status": "accepted"},
                )
            ).status_code == 200
            assert (
                await client.patch(
                    f"/api/v1/shops/market-pro/products/{p1['id']}",
                    headers=op_h,
                    json={"is_available": False},
                )
            ).status_code == 200

            # Lekin operator narxni o'zgartira olmaydi va analitikani ko'ra olmaydi
            assert (
                await client.patch(
                    f"/api/v1/shops/market-pro/products/{p1['id']}",
                    headers=op_h,
                    json={"price": 99999},
                )
            ).status_code == 403
            assert (
                await client.get("/api/v1/shops/market-pro/analytics", headers=op_h)
            ).status_code == 403

            # Menejer analitikani ko'ra oladi
            assert (
                await client.get("/api/v1/shops/market-pro/analytics", headers=mgr_h)
            ).status_code == 200

            # Xodimni olib tashlash
            assert (
                await client.delete(
                    f"/api/v1/shops/market-pro/staff/{st_op.json()['id']}",
                    headers=owner_h,
                )
            ).status_code == 204
            assert (await client.get("/api/v1/shops/market-pro/orders", headers=op_h)).status_code == 403

            # 9. Muddati o'tgan promo-kod rad etilishi va fixed promo-kod subtotaldan oshmasligi
            exp_promo = await client.post(
                "/api/v1/shops/market-pro/promocodes",
                headers=owner_h,
                json={
                    "code": "OLD50",
                    "discount_type": "fixed",
                    "discount_value": 50000,
                    "expires_at": (utcnow() - timedelta(hours=1)).isoformat(),
                },
            )
            assert exp_promo.status_code == 201
            val_exp = (
                await client.post(
                    "/api/v1/shops/market-pro/promocodes/validate",
                    json={"code": "OLD50", "subtotal": 100000},
                )
            ).json()
            assert val_exp["valid"] is False

            fix_promo = await client.post(
                "/api/v1/shops/market-pro/promocodes",
                headers=owner_h,
                json={
                    "code": "BIGFIX",
                    "discount_type": "fixed",
                    "discount_value": 500000,
                },
            )
            assert fix_promo.status_code == 201
            val_fix = (
                await client.post(
                    "/api/v1/shops/market-pro/promocodes/validate",
                    json={"code": "BIGFIX", "subtotal": 40000},
                )
            ).json()
            assert val_fix["valid"] is True
            assert Decimal(str(val_fix["discount_amount"])) == Decimal("40000")

            # 10. Trial tugab Qo'shilish to'lovi to'lanmagan (unpaid) holatda Broadcast 402 qaytaradi,
            #     Free tarifda (joined_at bor) haftasiga 3 marta ruxsat, 4-chi martada 402 qaytaradi
            async with AsyncSessionLocal() as db:
                sub = (
                    await db.execute(
                        select(Subscription).where(
                            Subscription.module == "shop", Subscription.target_id == shop["id"]
                        )
                    )
                ).scalar_one()
                sub.plan = "unpaid"
                sub.trial_ends_at = utcnow() - timedelta(days=1)
                await db.commit()

            reset_memory_rate_limits()
            bc_unpaid = await client.post(
                "/api/v1/shops/market-pro/broadcast",
                headers=owner_h,
                json={"message": "Unpaid holatda taqiqlangan"},
            )
            assert bc_unpaid.status_code == 402

            async with AsyncSessionLocal() as db:
                sub = (
                    await db.execute(
                        select(Subscription).where(
                            Subscription.module == "shop", Subscription.target_id == shop["id"]
                        )
                    )
                ).scalar_one()
                sub.plan = "free"
                sub.joined_at = utcnow()
                await db.commit()

            for idx in range(3):
                # 10-daqiqalik anti-spamni chetlab haftalik 3/hafta limitni tekshiramiz
                from app.core.redis import _memory_buckets
                _memory_buckets.pop(f"broadcast:{shop['id']}", None)
                bc_ok = await client.post(
                    "/api/v1/shops/market-pro/broadcast",
                    headers=owner_h,
                    json={"message": f"Bepul broadcast #{idx + 1}"},
                )
                assert bc_ok.status_code == 200

            _memory_buckets.pop(f"broadcast:{shop['id']}", None)
            bc_limit = await client.post(
                "/api/v1/shops/market-pro/broadcast",
                headers=owner_h,
                json={"message": "4-chi broadcast limitdan oshdi"},
            )
            assert bc_limit.status_code == 402

    anyio.run(scenario)


def test_stage4_super_admin_and_cloudfront_cdn():
    from decimal import Decimal
    from app.services.media import build_public_media_url

    # CloudFront CDN URL tekshiruvi
    prev_cf = settings.CLOUDFRONT_DOMAIN
    prev_bucket = settings.S3_BUCKET
    try:
        settings.S3_BUCKET = "my-shop-bucket"
        settings.CLOUDFRONT_DOMAIN = "d111111abcdef8.cloudfront.net"
        assert (
            build_public_media_url("products/img.webp")
            == "https://d111111abcdef8.cloudfront.net/products/img.webp"
        )
        settings.CLOUDFRONT_DOMAIN = ""
        assert (
            build_public_media_url("products/img.webp")
            == f"https://my-shop-bucket.s3.{settings.S3_REGION}.amazonaws.com/products/img.webp"
        )
    finally:
        settings.CLOUDFRONT_DOMAIN = prev_cf
        settings.S3_BUCKET = prev_bucket

    async def scenario():
        await _reset_db()
        prev_admins = settings.ADMIN_TELEGRAM_IDS
        settings.ADMIN_TELEGRAM_IDS = "999001"
        try:
            transport = httpx.ASGITransport(app=app)
            admin_h = {"Authorization": "tma dev:999001:SuperAdmin"}
            user_h = {"Authorization": "tma dev:999002:RegularSeller"}

            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                shop = (
                    await client.post(
                        "/api/v1/shops",
                        headers=user_h,
                        json={
                            "name": "Spam Test Shop",
                            "slug": "spam-test-shop",
                            "is_public": True,
                            "region": "Toshkent shahri",
                            "district": "Yunusobod",
                            "category_type": "Boshqa",
                        },
                    )
                ).json()

                # Oddiy foydalanuvchi /admin/* ga kira olmaydi
                assert (await client.get("/api/v1/admin/stats", headers=user_h)).status_code == 403

                # Super-Admin statistikani oladi
                stats_resp = await client.get("/api/v1/admin/stats", headers=admin_h)
                assert stats_resp.status_code == 200
                st = stats_resp.json()
                assert st["total_shops"] == 1
                assert st["public_shops"] == 1

                # Do'konlar ro'yxati va spam do'konni katalogdan yashirish
                shops_resp = await client.get("/api/v1/admin/shops?q=Spam", headers=admin_h)
                assert shops_resp.status_code == 200
                assert len(shops_resp.json()) == 1

                hide_resp = await client.patch(
                    f"/api/v1/admin/shops/{shop['id']}/visibility",
                    headers=admin_h,
                    json={"is_public": False, "reason": "Spam tekshiruvi"},
                )
                assert hide_resp.status_code == 200
                assert hide_resp.json()["is_public"] is False

                # Katalogdan yo'qolganini tekshiramiz
                cat = (await client.get("/api/v1/catalog")).json()
                assert len(cat) == 0

                # Qo'lda balans to'ldirish + audit log
                topup = await client.post(
                    "/api/v1/admin/wallet/topup",
                    headers=admin_h,
                    json={"telegram_id": 999002, "amount": 100000, "reason": "Bank kvitansiya #7"},
                )
                assert topup.status_code == 200
                assert topup.json()["tx_type"] == "admin_topup"
                assert Decimal(str(topup.json()["amount"])) == Decimal("100000")

                logs = (await client.get("/api/v1/admin/audit-logs", headers=admin_h)).json()
                assert len(logs) >= 1
                assert "Bank kvitansiya #7" in logs[0]["description"]
        finally:
            settings.ADMIN_TELEGRAM_IDS = prev_admins

    anyio.run(scenario)


def test_qr_topup_providers_and_notify():
    async def scenario():
        await _reset_db()
        transport = httpx.ASGITransport(app=app)
        prev_click_qr = settings.TOPUP_CLICK_QR_URL
        prev_paynet_qr = settings.TOPUP_PAYNET_QR_URL
        prev_card = settings.TOPUP_CARD_NUMBER
        try:
            settings.TOPUP_CLICK_QR_URL = "https://example.com/click-qr.png"
            settings.TOPUP_PAYNET_QR_URL = "https://example.com/paynet-qr.png"
            settings.TOPUP_CARD_NUMBER = "8600 0000 0000 0000"
            user_h = {"Authorization": "tma dev:888001:QrSeller"}
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                prov = await client.get("/api/v1/payments/providers")
                assert prov.status_code == 200
                data = prov.json()
                assert data["qr_topup"]["enabled"] is True
                assert data["qr_topup"]["click_qr_url"] == "https://example.com/click-qr.png"
                assert data["qr_topup"]["paynet_qr_url"] == "https://example.com/paynet-qr.png"
                assert data["qr_topup"]["card_number"] == "8600 0000 0000 0000"

                notify = await client.post(
                    "/api/v1/payments/qr-notify",
                    headers=user_h,
                    json={"provider": "paynet_qr", "amount": 49000},
                )
                assert notify.status_code == 200
                assert notify.json()["ok"] is True
        finally:
            settings.TOPUP_CLICK_QR_URL = prev_click_qr
            settings.TOPUP_PAYNET_QR_URL = prev_paynet_qr
            settings.TOPUP_CARD_NUMBER = prev_card

    anyio.run(scenario)


def test_geo_regions_and_district_normalization() -> None:
    async def scenario() -> None:
        await _reset_db()
        transport = httpx.ASGITransport(app=app)
        headers = {"Authorization": "tma dev:888002:GeoSeller"}
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            geo_resp = await client.get("/api/v1/geo/regions")
            assert geo_resp.status_code == 200
            geo = geo_resp.json()
            assert len(geo["regions"]) == 14
            assert "Farg'ona shahri" in geo["districts_by_region"]["Farg'ona viloyati"]

            shop_resp = await client.post(
                "/api/v1/shops",
                headers=headers,
                json={
                    "name": "Geo Test Shop",
                    "slug": "geo-test-shop",
                    "is_public": True,
                    "region": "farg‘ona viloyati",
                    "district": "farg‘ona shahri",
                    "category_type": "Oziq-ovqat",
                },
            )
            assert shop_resp.status_code == 201
            shop = shop_resp.json()
            assert shop["region"] == "Farg'ona viloyati"
            assert shop["district"] == "Farg'ona shahri"

            patch_resp = await client.patch(
                "/api/v1/shops/geo-test-shop",
                headers=headers,
                json={"region": "Toshkent shahri", "district": "Chilonzor"},
            )
            assert patch_resp.status_code == 200
            assert patch_resp.json()["district"] == "Chilonzor tumani"

    anyio.run(scenario)


def test_mvp_readiness_regressions_unpaid_owner_multibot_qr_idempotency() -> None:
    from types import SimpleNamespace
    from app.bot.main_bot import (
        _subbot_menu_payload,
        handle_admin_topup_invoice_approve,
        handle_admin_topup_invoice_reject,
        handle_sb_qr_show,
    )
    from app.services.receipt import _get_sender_bot

    class FakeMessage:
        def __init__(self) -> None:
            self.edits: list[str] = []
            self.answers: list[str] = []
            self.photos: list[str] = []

        async def edit_text(self, text: str, **_: object) -> None:
            self.edits.append(text)

        async def answer(self, text: str, **_: object) -> None:
            self.answers.append(text)

        async def answer_photo(self, photo: str, caption: str = "", **_: object) -> None:
            self.photos.append(f"{photo}|{caption}")

    class FakeCallback:
        def __init__(self, user_id: int, data: str) -> None:
            self.from_user = SimpleNamespace(
                id=user_id, first_name="Admin", last_name="One", username="admin_one"
            )
            self.data = data
            self.message = FakeMessage()
            self.alerts: list[str] = []
            self.bot = None

        async def answer(self, text: str = "", **_: object) -> None:
            self.alerts.append(text)

    async def scenario() -> None:
        await _reset_db()
        prev_admins = settings.ADMIN_TELEGRAM_IDS
        prev_card = settings.TOPUP_CARD_NUMBER
        prev_holder = settings.TOPUP_CARD_HOLDER
        prev_contact = settings.TOPUP_ADMIN_CONTACT
        prev_click_qr = settings.TOPUP_CLICK_QR_URL
        settings.ADMIN_TELEGRAM_IDS = "777001,777002"
        settings.TOPUP_CARD_NUMBER = "8600 1111 2222 3333"
        settings.TOPUP_CARD_HOLDER = "Ecotizim <Owner>"
        settings.TOPUP_ADMIN_CONTACT = "@eco_admin"
        settings.TOPUP_CLICK_QR_URL = "/click-qr.jpg"
        try:
            transport = httpx.ASGITransport(app=app)
            owner_h = {"Authorization": "tma dev:777100:UnpaidOwner"}
            buyer_h = {"Authorization": "tma dev:777200:RegularBuyer"}

            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                shop = (
                    await client.post(
                        "/api/v1/shops",
                        headers=owner_h,
                        json={
                            "name": "Trial Expire Shop",
                            "slug": "trial-expire-shop",
                            "is_public": True,
                            "region": "Farg'ona viloyati",
                            "district": "Farg'ona shahri",
                            "category_type": "Tort va pishiriqlar",
                        },
                    )
                ).json()

                # 1. Trial muddati tugagan (unpaid) holatga o'tkazamiz
                async with AsyncSessionLocal() as db:
                    sub = (
                        await db.execute(
                            select(Subscription).where(
                                Subscription.module == "shop",
                                Subscription.target_id == shop["id"],
                            )
                        )
                    ).scalar_one()
                    sub.plan = "unpaid"
                    sub.trial_ends_at = utcnow() - timedelta(days=1)
                    await db.commit()

                # Ochiq katalogda unpaid do'kon ko'rinmasligi shart
                cat = (await client.get("/api/v1/catalog")).json()
                assert all(s["slug"] != "trial-expire-shop" for s in cat)

                # Xaridor va mehmon uchun 402
                assert (await client.get("/api/v1/shops/trial-expire-shop")).status_code == 402
                assert (
                    await client.get("/api/v1/shops/trial-expire-shop", headers=buyer_h)
                ).status_code == 402

                # Lekin do'kon EGASI o'z do'konini ko'ra olishi shart (Konstruktor to'lov uchun)
                owner_sf = await client.get("/api/v1/shops/trial-expire-shop", headers=owner_h)
                assert owner_sf.status_code == 200
                assert owner_sf.json()["effective_plan"] == "unpaid"

                # Bot subbot menyusida unpaid holatda Qo'shilish tugmasi chiqadi, ulash tugmasi emas
                async with AsyncSessionLocal() as db:
                    owner_u = (
                        await db.execute(select(User).where(User.telegram_id == 777100))
                    ).scalar_one()
                    shop_obj = (
                        await db.execute(select(Shop).where(Shop.id == shop["id"]))
                    ).scalar_one()
                    menu_text, menu_kb = await _subbot_menu_payload(db, owner_u, shop_obj)
                    assert "14 kun" not in menu_text
                    cb_datas = [
                        btn.callback_data
                        for row in menu_kb.inline_keyboard
                        for btn in row
                        if btn.callback_data
                    ]
                    assert f"sb:upgrade:{shop['id']}" in cb_datas
                    assert f"sb:connect:{shop['id']}" not in cb_datas

                # 2. Botda Click QR ko'rsatish html.escape bilan xatosiz ishlashi kerak
                qr_cb = FakeCallback(777100, f"sb:qr:{shop['id']}:click_qr:15000")
                await handle_sb_qr_show(qr_cb)
                assert len(qr_cb.message.edits) == 1
                assert "Ecotizim &lt;Owner&gt;" in qr_cb.message.edits[0]
                assert "@eco_admin" in qr_cb.message.edits[0]

                # 3. QR notify invoice yaratadi va 2 admin ketma-ket bosganda ham balans 1 marta qo'shiladi
                notify_resp = await client.post(
                    "/api/v1/payments/qr-notify",
                    headers=owner_h,
                    json={"provider": "click_qr", "amount": 15000},
                )
                assert notify_resp.status_code == 200
                inv_id = notify_resp.json()["invoice_id"]
                assert isinstance(inv_id, int)

                adm1_cb = FakeCallback(777001, f"adm_topup_inv:{inv_id}")
                adm2_cb = FakeCallback(777002, f"adm_topup_inv:{inv_id}")
                await handle_admin_topup_invoice_approve(adm1_cb)
                await handle_admin_topup_invoice_approve(adm2_cb)

                wallet_after = (await client.get("/api/v1/wallet", headers=owner_h)).json()
                assert float(wallet_after["balance"]) == 15000.0
                assert len(wallet_after["transactions"]) == 1

                # Allaqachon tasdiqlangan so'rovni rad etib bo'lmaydi
                rej_paid_cb = FakeCallback(777001, f"adm_topup_inv_reject:{inv_id}")
                await handle_admin_topup_invoice_reject(rej_paid_cb)
                assert "tasdiqlangan" in (rej_paid_cb.alerts[-1].lower())

                # 2-so'rovni rad etish -> keyin tasdiqlash balans qo'shmaydi
                notify_resp2 = await client.post(
                    "/api/v1/payments/qr-notify",
                    headers=owner_h,
                    json={"provider": "paynet_qr", "amount": 40000},
                )
                inv_id2 = notify_resp2.json()["invoice_id"]
                await handle_admin_topup_invoice_reject(
                    FakeCallback(777001, f"adm_topup_inv_reject:{inv_id2}")
                )
                await handle_admin_topup_invoice_approve(
                    FakeCallback(777002, f"adm_topup_inv:{inv_id2}")
                )
                wallet_still = (await client.get("/api/v1/wallet", headers=owner_h)).json()
                assert float(wallet_still["balance"]) == 15000.0

                # Egasi 15 000 bilan Qo'shilish to'lovini to'laydi -> katalogga qaytadi
                upg = await client.post(
                    f"/api/v1/subscriptions/shop/{shop['id']}/upgrade",
                    headers=owner_h,
                )
                assert upg.status_code == 200
                assert upg.json()["plan"] == "free"
                cat_after = (await client.get("/api/v1/catalog")).json()
                assert any(s["slug"] == "trial-expire-shop" for s in cat_after)

                # 4. 2 ta faol sub-bot ulanganda _get_sender_bot MultipleResultsFound bermasligi shart
                async with AsyncSessionLocal() as db:
                    owner_u = (
                        await db.execute(select(User).where(User.telegram_id == 777100))
                    ).scalar_one()
                    db.add_all(
                        [
                            CustomBot(
                                owner_id=owner_u.id,
                                bot_id=7771001,
                                bot_username="ShopSubBotOne",
                                encrypted_token=encrypt_token("7771001:AAH_real_like_token_one_123456"),
                                target_type="shop",
                                target_id=shop["id"],
                                is_active=True,
                            ),
                            CustomBot(
                                owner_id=owner_u.id,
                                bot_id=7771002,
                                bot_username="ShopSubBotTwo",
                                encrypted_token=encrypt_token("7771002:AAH_real_like_token_two_123456"),
                                target_type="shop",
                                target_id=shop["id"],
                                is_active=True,
                            ),
                        ]
                    )
                    await db.commit()

                async with AsyncSessionLocal() as db:
                    sender_bot = await _get_sender_bot(db, "shop", shop["id"])
                    assert sender_bot is not None
                    assert sender_bot.token.startswith("7771001:")
                    await sender_bot.session.close()

                # 5. Bitta mahsulotga bir nechta rasm (max 5 ta) qo'shish va yangilash
                multi_prod = await client.post(
                    "/api/v1/shops/trial-expire-shop/products",
                    headers=owner_h,
                    json={
                        "name": "Ko'p rasmli tort",
                        "price": 120000,
                        "image_urls": [
                            "/media/p1.webp",
                            "/media/p2.webp",
                            "/media/p3.webp",
                            "/media/p4.webp",
                            "/media/p5.webp",
                            "/media/p6-extra.webp",
                        ],
                    },
                )
                assert multi_prod.status_code == 201
                mp = multi_prod.json()
                assert mp["image_url"] == "/media/p1.webp"
                assert mp["image_urls"] == [
                    "/media/p1.webp",
                    "/media/p2.webp",
                    "/media/p3.webp",
                    "/media/p4.webp",
                    "/media/p5.webp",
                ]

                upd_prod = await client.patch(
                    f"/api/v1/shops/trial-expire-shop/products/{mp['id']}",
                    headers=owner_h,
                    json={"image_urls": ["/media/p3.webp", "/media/p1.webp"]},
                )
                assert upd_prod.status_code == 200
                up = upd_prod.json()
                assert up["image_url"] == "/media/p3.webp"
                assert up["image_urls"] == ["/media/p3.webp", "/media/p1.webp"]
        finally:
            settings.ADMIN_TELEGRAM_IDS = prev_admins
            settings.TOPUP_CARD_NUMBER = prev_card
            settings.TOPUP_CARD_HOLDER = prev_holder
            settings.TOPUP_ADMIN_CONTACT = prev_contact
            settings.TOPUP_CLICK_QR_URL = prev_click_qr

    anyio.run(scenario)


def test_theme_style_defaults_to_classic():
    from app.api.v1.shops import _normalize_theme_config

    # Eski do'konlarda "style" yo'q — ko'rinishi o'zgarmasligi kerak
    assert _normalize_theme_config({"theme": {"mode": "dark"}})["theme"]["style"] == "classic"
    assert _normalize_theme_config({"theme": {"style": "nomalum"}})["theme"]["style"] == "classic"


def test_frontend_and_backend_styles_match():
    import re
    from pathlib import Path

    from app.api.v1.shops import _VALID_STYLES

    source = Path(__file__).resolve().parents[2] / "frontend/src/data/shopStyles.ts"
    if not source.exists():
        pytest.skip("frontend manba kodi mavjud emas")
    assert set(re.findall(r"^    id: '(\w+)'", source.read_text("utf-8"), re.M)) == _VALID_STYLES


_SHOP_PLACE = {
    "region": "Toshkent shahri",
    "district": "Chilonzor tumani",
    "category_type": "Tortlar",
}


def test_same_name_shops_created_at_once():
    async def scenario():
        await _reset_db()
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            headers = [{"Authorization": f"tma dev:{31000 + i}:Sotuvchi"} for i in range(6)]
            for h in headers:
                await client.get("/api/v1/my-shops", headers=h)
            responses = await asyncio.gather(
                *(
                    client.post("/api/v1/shops", headers=h, json={"name": "Bir xil", **_SHOP_PLACE})
                    for h in headers
                )
            )
            assert [r.status_code for r in responses] == [201] * 6
            slugs = {r.json()["slug"] for r in responses}
            assert len(slugs) == 6 and "bir-xil" in slugs
            for h, r in zip(headers, responses):
                mine = (await client.get("/api/v1/my-shops", headers=h)).json()
                assert [s["slug"] for s in mine] == [r.json()["slug"]]

    asyncio.run(scenario())


def test_order_releases_db_connection_before_receipt(monkeypatch):
    """Chek yuborilayotganda so'rov ulanishni ushlab tursa, parallel buyurtmalar serverni qotiradi."""
    in_use: list[int] = []

    async def fake_receipt(order_id: int) -> bool:
        in_use.append(engine.pool.checkedout())
        return True

    monkeypatch.setattr("app.api.v1.shops.deliver_order_receipt", fake_receipt)

    async def scenario():
        await _reset_db()
        transport = httpx.ASGITransport(app=app)
        owner = {"Authorization": "tma dev:32000:Sotuvchi"}
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            shop = await client.post("/api/v1/shops", headers=owner, json={"name": "Navbat", **_SHOP_PLACE})
            base = f"/api/v1/shops/{shop.json()['slug']}"
            product = await client.post(f"{base}/products", headers=owner, json={"name": "Tort", "price": 1000})
            order = await client.post(
                f"{base}/orders",
                headers={"Authorization": "tma dev:32001:Xaridor"},
                json={
                    "items": [{"product_id": product.json()["id"], "quantity": 2}],
                    "pickup_type": "pickup",
                    "customer_name": "Xaridor",
                    "customer_phone": "+998901234567",
                },
            )
            assert order.status_code == 201
            assert order.json()["items"][0]["product_name"] == "Tort"
        assert in_use == [0]

    asyncio.run(scenario())


def test_unsupported_text_is_client_error():
    from sqlalchemy.exc import DBAPIError
    from starlette.requests import Request

    from app.main import _handle_db_error

    class DriverError(Exception):
        def __init__(self, sqlstate: str):
            self.sqlstate = sqlstate

    request = Request({"type": "http", "method": "POST", "path": "/", "headers": []})
    for state in ("22021", "22P05"):
        response = anyio.run(_handle_db_error, request, DBAPIError("", {}, DriverError(state)))
        assert response.status_code == 400
        assert "belgi" in json.loads(response.body)["detail"]
    # Boshqa baza xatolari yashirilmaydi
    with pytest.raises(DBAPIError):
        anyio.run(_handle_db_error, request, DBAPIError("", {}, DriverError("40001")))


def test_blocks_are_normalized():
    from app.api.v1.shops import _normalize_theme_config

    result = _normalize_theme_config(
        {
            "blocks": [
                {"id": "a1", "type": "featured", "title": " Xit ", "product_ids": [3, 3, "x", True, 5]},
                {"id": "a1", "type": "gallery", "images": ["/takror-id.webp"]},
                {"id": "BAD ID", "type": "gallery"},
                {"id": "zz", "type": "nomalum"},
                {"id": "c1", "type": "countdown", "ends_at": "2026-12-31T23:59", "link_category_id": 7},
                {"id": "c2", "type": "countdown", "ends_at": "ertaga"},
                {
                    "id": "r1",
                    "type": "reviews",
                    "reviews": [{"text": "Zo'r", "rating": 99}, {"name": "Matnsiz"}, "x"],
                },
                {"id": "b1", "type": "benefits", "benefits": [{"icon": "hack", "title": "Kafolat"}, {}]},
                {"id": "g1", "type": "gallery", "images": [f"/{i}.webp" for i in range(20)]},
            ],
            "sections_order": ["hero", "block:c1", "block:yoq", "products"],
            "sections_hidden": ["block:c1", "block:yoq"],
        }
    )
    blocks = {b["id"]: b for b in result["blocks"]}
    assert list(blocks) == ["a1", "c1", "c2", "r1", "b1", "g1"]
    assert blocks["a1"] == {"id": "a1", "type": "featured", "title": "Xit", "product_ids": [3, 5]}
    assert blocks["c1"]["ends_at"] == "2026-12-31T23:59:00+05:00"
    assert "ends_at" not in blocks["c2"]
    assert blocks["r1"]["reviews"] == [{"name": "", "text": "Zo'r", "rating": 5}]
    assert blocks["b1"]["benefits"] == [{"icon": "spark", "title": "Kafolat"}]
    assert len(blocks["g1"]["images"]) == 9

    order = result["sections_order"]
    assert order[:3] == ["hero", "block:c1", "products"]
    assert "block:yoq" not in order and len(order) == len(set(order)) == 7 + 6
    assert order.index("block:g1") < order.index("info")
    assert result["sections_hidden"] == ["block:c1"]
    # Qayta saqlash natijani o'zgartirmaydi
    assert _normalize_theme_config(result) == result
    # Eski do'kon konfiguratsiyasi bloklarsiz ishlaydi
    assert _normalize_theme_config({})["blocks"] == []


def test_frontend_and_backend_blocks_match():
    import re
    from pathlib import Path

    from app.services import shop_blocks

    data = Path(__file__).resolve().parents[2] / "frontend/src/data"
    if not data.exists():
        pytest.skip("frontend manba kodi mavjud emas")
    text = (data / "shopBlocks.ts").read_text("utf-8")
    pages = (data / "shopPages.ts").read_text("utf-8")
    assert set(re.findall(r"^    type: '(\w+)'", text, re.M)) == set(shop_blocks.BLOCK_TYPES)
    assert set(re.findall(r"\{ value: '(\w+)'", text)) == set(shop_blocks.BENEFIT_ICONS)
    limits = dict(re.findall(r"export const (MAX_\w+) = (\d+)", text + pages))
    assert {"MAX_BLOCKS", "MAX_PAGES"} <= set(limits)
    assert all(getattr(shop_blocks, k) == int(v) for k, v in limits.items())
