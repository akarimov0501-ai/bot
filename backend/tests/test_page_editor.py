import anyio
import httpx
import pytest
from sqlalchemy import select

from test_api import _reset_db
from test_debts import OTHER, OWNER, _client, _h

from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.models.core import FeatureFlag
from app.models.shop import Shop
from app.services.shop_blocks import normalize_blocks, normalize_link, normalize_video

SHOP = "/shops/tahrir-shop"
EDITOR = f"{SHOP}/editor"


async def _setup(client: httpx.AsyncClient, mode: str = "all") -> dict:
    await _reset_db()
    await _set_mode(mode)
    body = {
        "name": "Tahrir",
        "slug": "tahrir-shop",
        "region": "Toshkent shahri",
        "district": "Yunusobod",
        "category_type": "Boshqa",
    }
    resp = await client.post("/shops", headers=_h(OWNER), json=body)
    assert resp.status_code == 201
    return resp.json()["theme_config"]


async def _set_mode(mode: str) -> None:
    async with AsyncSessionLocal() as db:
        await db.merge(FeatureFlag(key="page_editor", mode=mode))
        await db.commit()


def _with_title(config: dict, title: str) -> dict:
    return {**config, "texts": {**config["texts"], "hero_title": title}}


async def _state(client: httpx.AsyncClient) -> dict:
    resp = await client.get(EDITOR, headers=_h(OWNER))
    assert resp.status_code == 200
    return resp.json()


async def _public_shop(client: httpx.AsyncClient) -> dict:
    return (await client.get(SHOP)).json()["shop"]


def test_draft_is_private_until_published():
    async def scenario():
        async with _client() as client:
            config = await _setup(client)
            state = await _state(client)
            assert state == {"theme_config": config, "theme_rev": 0, "draft": None}

            draft = {
                **_with_title(config, "Yangi sarlavha"),
                "blocks": [{"id": "a1", "type": "text", "text": "Salom"}],
            }
            saved = await client.put(
                f"{EDITOR}/draft", headers=_h(OWNER), json={"theme_config": draft, "base_rev": 0}
            )
            assert saved.status_code == 200
            assert saved.json()["draft"]["config"]["texts"]["hero_title"] == "Yangi sarlavha"
            assert "block:a1" in saved.json()["draft"]["config"]["sections_order"]
            assert saved.json() == await _state(client)

            # Xaridor qoralamani na ko'rinishda, na javob maydonlarida ko'radi
            public = await _public_shop(client)
            assert public["theme_config"] == config
            assert not {"theme_draft", "theme_rev"} & public.keys()

            published = await client.post(
                f"{EDITOR}/publish",
                headers=_h(OWNER),
                json={"theme_config": saved.json()["draft"]["config"], "base_rev": 0},
            )
            assert published.status_code == 200
            assert published.json()["theme_rev"] == 1 and published.json()["draft"] is None
            assert (await _public_shop(client))["theme_config"]["blocks"][0]["text"] == "Salom"

            # Bekor qilingan qoralama saytga tegmaydi
            await client.put(
                f"{EDITOR}/draft", headers=_h(OWNER), json={"theme_config": config, "base_rev": 1}
            )
            assert (await client.delete(f"{EDITOR}/draft", headers=_h(OWNER))).status_code == 204
            state = await _state(client)
            assert state["draft"] is None
            assert state["theme_config"]["texts"]["hero_title"] == "Yangi sarlavha"

    anyio.run(scenario)


def test_stale_editor_cannot_overwrite_newer_design():
    async def scenario():
        async with _client() as client:
            config = await _setup(client)
            await client.put(
                f"{EDITOR}/draft",
                headers=_h(OWNER),
                json={"theme_config": _with_title(config, "Qoralama"), "base_rev": 0},
            )

            # Konstruktorda o'zgarishsiz saqlash qoralamani eskirtirmaydi, dizayn o'zgarishi eskirtiradi
            for title, rev in ((config["texts"]["hero_title"], 0), ("Konstruktordan", 1)):
                resp = await client.put(
                    f"{SHOP}/theme",
                    headers=_h(OWNER),
                    json={"theme_config": _with_title(config, title)},
                )
                assert resp.status_code == 200
                state = await _state(client)
                assert state["theme_rev"] == rev
                assert state["draft"]["base_rev"] == 0

            stale = {"theme_config": _with_title(config, "Eski oyna"), "base_rev": 0}
            assert (
                await client.put(f"{EDITOR}/draft", headers=_h(OWNER), json=stale)
            ).status_code == 409
            assert (
                await client.post(f"{EDITOR}/publish", headers=_h(OWNER), json=stale)
            ).status_code == 409
            public = await _public_shop(client)
            assert public["theme_config"]["texts"]["hero_title"] == "Konstruktordan"
            assert (await _state(client))["draft"]["config"]["texts"]["hero_title"] == "Qoralama"

    anyio.run(scenario)


def test_editor_access(monkeypatch):
    monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", "999001")

    async def scenario():
        async with _client() as client:
            config = await _setup(client)
            body = {"theme_config": config, "base_rev": 0}

            async def statuses(headers: dict) -> set[int]:
                return {
                    (await client.get(EDITOR, headers=headers)).status_code,
                    (await client.put(f"{EDITOR}/draft", headers=headers, json=body)).status_code,
                    (await client.delete(f"{EDITOR}/draft", headers=headers)).status_code,
                    (await client.post(f"{EDITOR}/publish", headers=headers, json=body)).status_code,
                }

            assert await statuses({}) == {401}
            assert await statuses(_h(OTHER)) == {403}
            for mode in ("off", "admin"):
                await _set_mode(mode)
                assert await statuses(_h(OWNER)) == {404}

            async with AsyncSessionLocal() as db:
                row = (await db.execute(select(Shop.theme_rev, Shop.theme_draft))).one()
                assert tuple(row) == (0, None)

    anyio.run(scenario)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("https://example.uz/a?b=1", "https://example.uz/a?b=1"),
        ("t.me/dokon", "https://t.me/dokon"),
        ("@dokon_uz", "https://t.me/dokon_uz"),
        ("+998 (90) 123-45-67", "tel:+998901234567"),
        ("tel:+998901234567", "tel:+998901234567"),
        ("javascript:alert(1)", None),
        ("JavaScript://example.uz/%0aalert(1)", None),
        ("data:text/html,<b>", None),
        ("https://", None),
        ("shunchaki matn", None),
        ('https://example.uz/"onclick', None),
        ("", None),
        (5, None),
    ],
)
def test_button_links(raw, expected):
    assert normalize_link(raw) == expected


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("https://www.youtube.com/watch?app=desktop&v=dQw4w9WgXcQ&t=3", "https://youtu.be/dQw4w9WgXcQ"),
        ("youtu.be/dQw4w9WgXcQ?si=abc", "https://youtu.be/dQw4w9WgXcQ"),
        ("https://youtube.com/shorts/dQw4w9WgXcQ", "https://www.youtube.com/shorts/dQw4w9WgXcQ"),
        ("https://www.youtube.com/shorts/dQw4w9WgXcQ", "https://www.youtube.com/shorts/dQw4w9WgXcQ"),
        ("https://evil.uz/youtube.com/embed/dQw4w9WgXcQ", None),
        ("https://youtu.be/qisqa", None),
        (None, None),
    ],
)
def test_video_links(raw, expected):
    assert normalize_video(raw) == expected


def test_new_blocks_keep_only_known_fields():
    blocks = normalize_blocks(
        [
            {"id": "t", "type": "text", "text": " Matn ", "align": "center", "bg": "soft", "x": 1},
            {"id": "b", "type": "button", "button_label": "Yozish", "link_url": "@dokon", "link_category_id": 3},
            {"id": "c", "type": "button", "link_url": "javascript:x", "link_category_id": 3, "bg": "url(x)"},
            {"id": "m", "type": "map", "lat": 41.311151, "lng": 69.279737, "text": "Chilonzor"},
            {"id": "n", "type": "map", "lat": 141, "lng": 69},
            {"id": "v", "type": "video", "video_url": "https://vimeo.com/1"},
        ]
    )
    assert blocks == [
        {"id": "t", "type": "text", "text": "Matn", "bg": "soft", "align": "center"},
        {"id": "b", "type": "button", "button_label": "Yozish", "link_url": "https://t.me/dokon"},
        {"id": "c", "type": "button", "link_category_id": 3},
        {"id": "m", "type": "map", "text": "Chilonzor", "lat": 41.311151, "lng": 69.279737},
        {"id": "n", "type": "map"},
        {"id": "v", "type": "video"},
    ]
    assert normalize_blocks(blocks) == blocks
