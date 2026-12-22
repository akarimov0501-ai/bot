import os

import anyio
import httpx
import pytest
from fastapi import Depends, FastAPI

os.environ.setdefault("DATABASE_URL", "sqlite+aiosqlite:///./test_ecotizim.db")
os.environ.setdefault("ALLOW_DEV_AUTH", "true")
os.environ.setdefault("LOCAL_MEDIA_DIR", "./test_media")

from app.core.config import settings
from app.core.features import FEATURES, Feature
from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine
from app.main import app
from app.models.core import FeatureFlag
from app.services.features import is_feature_enabled, require_feature

ADMIN_H = {"Authorization": "tma dev:999001:SuperAdmin"}
USER_H = {"Authorization": "tma dev:999002:Sotuvchi"}


@pytest.fixture
def test_feature(monkeypatch):
    monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", "999001")
    monkeypatch.setitem(FEATURES, "test_feature", Feature("test_feature", "Sinov funksiyasi"))


async def _reset_db() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)


def _client(target: FastAPI) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=target), base_url="http://test")


def test_feature_modes_control_who_sees_feature(test_feature):
    gated = FastAPI()

    @gated.get("/gated", dependencies=[Depends(require_feature("test_feature"))])
    async def gated_endpoint():
        return {"ok": True}

    async def scenario():
        await _reset_db()
        async with _client(app) as api, _client(gated) as gated_api:

            async def visible_to() -> dict[str, bool]:
                result = {}
                for who, headers in (("admin", ADMIN_H), ("user", USER_H), ("guest", {})):
                    listed = await api.get("/api/v1/features", headers=headers)
                    assert listed.status_code == 200
                    result[who] = "test_feature" in listed.json()
                    # Ro'yxat va endpoint himoyasi doim bir xil javob berishi kerak
                    status = (await gated_api.get("/gated", headers=headers)).status_code
                    assert status == (200 if result[who] else 404)
                return result

            async def set_mode(mode: str) -> None:
                resp = await api.put(
                    "/api/v1/admin/features/test_feature", headers=ADMIN_H, json={"mode": mode}
                )
                assert resp.status_code == 200
                assert resp.json()["mode"] == mode
                rows = (await api.get("/api/v1/admin/features", headers=ADMIN_H)).json()
                assert {r["key"]: r["mode"] for r in rows}["test_feature"] == mode

            # Yangi funksiya bazada yozuvsiz ham faqat adminga ko'rinadi
            assert await visible_to() == {"admin": True, "user": False, "guest": False}

            await set_mode("all")
            assert await visible_to() == {"admin": True, "user": True, "guest": True}

            await set_mode("off")
            assert await visible_to() == {"admin": False, "user": False, "guest": False}

            await set_mode("admin")
            assert await visible_to() == {"admin": True, "user": False, "guest": False}

            async with AsyncSessionLocal() as db:
                flag = await db.get(FeatureFlag, "test_feature")
                assert flag is not None and flag.updated_by == 999001

    anyio.run(scenario)


def test_feature_admin_api_is_protected_and_validated(test_feature):
    async def scenario():
        await _reset_db()
        async with _client(app) as api:
            url = "/api/v1/admin/features/test_feature"
            for headers, expected in ((USER_H, 403), ({}, 401)):
                assert (await api.get("/api/v1/admin/features", headers=headers)).status_code == expected
                assert (await api.put(url, headers=headers, json={"mode": "all"})).status_code == expected

            assert (await api.put(url, headers=ADMIN_H, json={"mode": "yoq"})).status_code == 422
            unknown = await api.put(
                "/api/v1/admin/features/nomalum", headers=ADMIN_H, json={"mode": "all"}
            )
            assert unknown.status_code == 404

    anyio.run(scenario)


def test_unregistered_feature_key_fails_loudly():
    with pytest.raises(KeyError):
        require_feature("nomalum")

    async def scenario():
        await _reset_db()
        async with AsyncSessionLocal() as db:
            with pytest.raises(KeyError):
                await is_feature_enabled(db, "nomalum", 1)

    anyio.run(scenario)
