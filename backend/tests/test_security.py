import asyncio
import io

import anyio
import httpx
import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from PIL import Image
from sqlalchemy import func, select

from test_api import _build_signed_init_data, _reset_db

from app.bot.main_bot import _get_or_create_tg_user
from app.core.config import settings
from app.core.security import encrypt_token
from app.db.session import AsyncSessionLocal
from app.main import app
from app.models.core import CustomBot, User
from app.models.shop import Shop

ADMIN_ID = 999001
SELLER_ID = 999002
SUB_BOT_TOKEN = "777000111:AAH_sotuvchi_biladigan_token"


@pytest.fixture
def telegram_key(monkeypatch) -> Ed25519PrivateKey:
    key = Ed25519PrivateKey.generate()
    monkeypatch.setattr(
        "app.core.security.TELEGRAM_PUBLIC_KEY", key.public_key().public_bytes_raw()
    )
    monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", str(ADMIN_ID))
    return key


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test/api/v1")


def _auth(token: str, telegram_id: int, telegram_key: Ed25519PrivateKey | None) -> dict[str, str]:
    init_data = _build_signed_init_data(
        token, {"id": telegram_id, "first_name": "Test"}, telegram_key=telegram_key
    )
    return {"Authorization": f"tma {init_data}"}


async def _setup_shop_with_sub_bot() -> None:
    await _reset_db()
    async with _client() as client:
        resp = await client.post(
            "/shops",
            headers=_auth(settings.BOT_TOKEN, SELLER_ID, None),
            json={
                "name": "Sub Bot Shop",
                "slug": "sub-bot-shop",
                "is_public": True,
                "region": "Toshkent shahri",
                "district": "Yunusobod",
                "category_type": "Boshqa",
            },
        )
        assert resp.status_code == 201
    async with AsyncSessionLocal() as db:
        shop = (await db.execute(select(Shop))).scalar_one()
        db.add(
            CustomBot(
                owner_id=shop.owner_id,
                bot_id=int(SUB_BOT_TOKEN.split(":")[0]),
                bot_username="sub_bot",
                encrypted_token=encrypt_token(SUB_BOT_TOKEN),
                target_type="shop",
                target_id=shop.id,
            )
        )
        await db.commit()


def test_sub_bot_owner_cannot_forge_other_users(telegram_key):
    """Sub-bot egasi tokenni biladi, lekin Telegram imzosini yasay olmaydi."""

    async def scenario():
        await _setup_shop_with_sub_bot()
        wrong_key = Ed25519PrivateKey.generate()
        async with _client() as client:
            for key in (None, wrong_key):
                for telegram_id in (ADMIN_ID, SELLER_ID, 555):
                    headers = _auth(SUB_BOT_TOKEN, telegram_id, key)
                    for path in ("/me", "/admin/stats", "/my-shops", "/wallet"):
                        assert (await client.get(path, headers=headers)).status_code == 401

            broken = _build_signed_init_data(SUB_BOT_TOKEN, {"id": 555, "first_name": "X"})
            for bad_signature in ("a", "%25%25%25", "AAAA"):
                resp = await client.get(
                    "/me", headers={"Authorization": f"tma {broken}&signature={bad_signature}"}
                )
                assert resp.status_code == 401

            # Soxta urinishlar foydalanuvchi yaratmasligi kerak
            async with AsyncSessionLocal() as db:
                assert (await db.execute(select(func.count(User.id)))).scalar_one() == 1

    anyio.run(scenario)


def test_sub_bot_session_is_limited_to_buyer_actions(telegram_key):
    async def scenario():
        await _setup_shop_with_sub_bot()
        async with _client() as client:
            buyer = _auth(SUB_BOT_TOKEN, 40004, telegram_key)

            # Xaridor oqimi sub-botda to'liq ishlaydi
            for path in ("/me", "/my-orders", "/shops/sub-bot-shop", "/features"):
                assert (await client.get(path, headers=buyer)).status_code == 200
            contact = await client.post(
                "/auth/contact", headers=buyer, json={"phone": "+998901234567"}
            )
            assert contact.status_code == 200
            img = io.BytesIO()
            Image.new("RGB", (20, 20)).save(img, format="PNG")
            upload = await client.post(
                "/media/upload",
                headers=buyer,
                files={"file": ("chek.png", img.getvalue(), "image/png")},
                data={"folder": "receipts"},
            )
            assert upload.status_code == 200

            # Haqiqiy imzo bilan ham admin va sotuvchi amallari faqat asosiy botda
            admin = _auth(SUB_BOT_TOKEN, ADMIN_ID, telegram_key)
            seller = _auth(SUB_BOT_TOKEN, SELLER_ID, telegram_key)
            for headers, path in (
                (admin, "/admin/stats"),
                (seller, "/my-shops"),
                (seller, "/wallet"),
                (seller, "/custom-bots"),
                (seller, "/shops/sub-bot-shop/orders"),
            ):
                assert (await client.get(path, headers=headers)).status_code == 403
            topup = await client.post(
                "/admin/wallet/topup",
                headers=admin,
                json={"telegram_id": SELLER_ID, "amount": 1000, "reason": "sinov"},
            )
            assert topup.status_code == 403
            assert (await client.delete("/shops/sub-bot-shop", headers=seller)).status_code == 403

            # Asosiy bot orqali hammasi avvalgidek
            admin_main = _auth(settings.BOT_TOKEN, ADMIN_ID, None)
            seller_main = _auth(settings.BOT_TOKEN, SELLER_ID, None)
            assert (await client.get("/admin/stats", headers=admin_main)).status_code == 200
            for path in ("/my-shops", "/wallet", "/shops/sub-bot-shop/orders"):
                assert (await client.get(path, headers=seller_main)).status_code == 200

    anyio.run(scenario)


def test_new_user_parallel_requests_do_not_fail():
    async def scenario():
        await _reset_db()
        async with _client() as client:
            headers = _auth(settings.BOT_TOKEN, 60001, None)
            responses = await asyncio.gather(
                *(client.get("/me", headers=headers) for _ in range(8))
            )
            assert [r.status_code for r in responses] == [200] * 8
            assert len({r.json()["id"] for r in responses}) == 1

        class TgUser:
            id = 60002
            first_name = "Yangi"
            last_name = None
            username = None

        async def from_bot() -> int:
            async with AsyncSessionLocal() as db:
                return (await _get_or_create_tg_user(db, TgUser)).id

        assert len(set(await asyncio.gather(*(from_bot() for _ in range(8))))) == 1

    anyio.run(scenario)
