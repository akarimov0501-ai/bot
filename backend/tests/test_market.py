from datetime import timedelta

import anyio
import httpx
import pytest
from sqlalchemy import update

from test_api import _reset_db
from test_debt_reminders import _Chat
from test_debts import _client, _h

from app.bot.state import reset_memory_bot_states
from app.core.config import settings
from app.db.base import utcnow
from app.db.session import AsyncSessionLocal
from app.models.core import FeatureFlag, Subscription
from app.models.shop import Shop, ShopProduct
from app.services.debts import today_tashkent

CAKES, MEAT, HIDDEN, BUYER = 81001, 81002, 81003, 81004
SHOPS = {
    CAKES: ("madina", "Madina Tortlari", "Farg'ona viloyati", "Farg'ona shahri", "Tort va pishiriqlar", True),
    MEAT: ("qassob", "Qassob ota", "Toshkent shahri", "Yunusobod", "Oziq-ovqat", True),
    HIDDEN: ("yopiq", "Yopiq do'kon", "Toshkent shahri", "Yunusobod", "Oziq-ovqat", False),
}


async def _set_mode(key: str, mode: str) -> None:
    async with AsyncSessionLocal() as db:
        await db.merge(FeatureFlag(key=key, mode=mode))
        await db.commit()


async def _add(client: httpx.AsyncClient, owner: int, name: str, price: int, **extra) -> int:
    resp = await client.post(
        f"/shops/{SHOPS[owner][0]}/products", headers=_h(owner), json={"name": name, "price": price, **extra}
    )
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


async def _start(client: httpx.AsyncClient) -> None:
    await _reset_db()
    await _set_mode("marketplace", "all")
    await _set_mode("product_deals", "all")
    for owner, (slug, name, region, district, category_type, is_public) in SHOPS.items():
        resp = await client.post(
            "/shops",
            headers=_h(owner),
            json={
                "slug": slug,
                "name": name,
                "region": region,
                "district": district,
                "category_type": category_type,
                "is_public": is_public,
            },
        )
        assert resp.status_code == 201
    cat = await client.post("/shops/madina/categories", headers=_h(CAKES), json={"name": "Shirinliklar"})
    await _add(client, CAKES, "Napoleon tort", 160000, description="Qaymoqli")
    await _add(client, CAKES, "Medovik", 180000, category_id=cat.json()["id"])
    await _add(client, MEAT, "Mol go'shti", 95000, description="100% yangi")
    await _add(client, MEAT, "Tortilgan qiyma", 90000)
    await _add(client, MEAT, "Tugagan qazi", 200000, is_available=False)
    await _add(client, HIDDEN, "Yashirin tort", 1000)


async def _find(client: httpx.AsyncClient, **params) -> list[str]:
    resp = await client.get("/market/products", headers=_h(BUYER), params=params)
    assert resp.status_code == 200, resp.text
    return [p["name"] for p in resp.json()["items"]]


@pytest.fixture(autouse=True)
def _no_admins(monkeypatch):
    monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", "")
    reset_memory_bot_states()


def test_search_filters_and_sorting():
    async def scenario():
        async with _client() as client:
            await _start(client)
            # Yopiq do'kon va tugagan mahsulot chiqmaydi, yangisi tepada
            assert await _find(client) == ["Tortilgan qiyma", "Mol go'shti", "Medovik", "Napoleon tort"]

            assert await _find(client, q="  NAPOLEON  tort ") == ["Napoleon tort"]
            assert await _find(client, q="tort napoleon") == ["Napoleon tort"]
            assert await _find(client, q="qaymoqli") == ["Napoleon tort"]
            assert await _find(client, q="shirinlik") == ["Medovik"]
            # Nomida bori do'kon nomi mos kelganidan oldin turadi
            assert await _find(client, q="tort") == ["Tortilgan qiyma", "Napoleon tort", "Medovik"]
            for q in ("go'sht", "goʻsht", "go‘sht", "gosht"):
                assert await _find(client, q=q) == ["Mol go'shti"]
            # LIKE belgilari oddiy matn sifatida qidiriladi
            assert await _find(client, q="100%") == ["Mol go'shti"]
            assert await _find(client, q="_") == [] and await _find(client, q="%") == ["Mol go'shti"]
            assert await _find(client, q="yashirin") == []

            assert await _find(client, region="Farg'ona viloyati") == ["Medovik", "Napoleon tort"]
            assert await _find(client, region="Toshkent shahri", district="Chilonzor") == []
            assert await _find(client, category_type="Oziq-ovqat", sort="cheap") == ["Tortilgan qiyma", "Mol go'shti"]
            assert await _find(client, price_min=95000, price_max=160000) == ["Mol go'shti", "Napoleon tort"]
            assert (await _find(client, sort="expensive"))[0] == "Medovik"
            assert await _find(client, q="tort", sort="cheap") == ["Tortilgan qiyma", "Napoleon tort", "Medovik"]
            for bad in ({"sort": "x"}, {"price_min": -1}, {"limit": 500}, {"q": "a" * 101}):
                resp = await client.get("/market/products", headers=_h(BUYER), params=bad)
                assert resp.status_code == 422

    anyio.run(scenario)


def test_pages_cover_everything_once():
    async def scenario():
        async with _client() as client:
            await _start(client)
            # Vaqti va narxi bir xil bo'lsa ham tartib barqaror
            async with AsyncSessionLocal() as db:
                await db.execute(update(ShopProduct).values(price=5000, created_at=utcnow()))
                await db.commit()
            for sort in ("new", "cheap", "expensive"):
                seen, offset, has_more = [], 0, True
                while has_more:
                    resp = await client.get(
                        "/market/products", headers=_h(BUYER), params={"sort": sort, "offset": offset, "limit": 3}
                    )
                    page = resp.json()
                    seen += [p["id"] for p in page["items"]]
                    offset, has_more = offset + 3, page["has_more"]
                assert len(seen) == len(set(seen)) == 4

    anyio.run(scenario)


def test_hidden_and_unpaid_shops_leave_market():
    async def scenario():
        async with _client() as client:
            await _start(client)
            async with AsyncSessionLocal() as db:
                await db.execute(update(Shop).where(Shop.slug == "madina").values(is_public=False))
                await db.commit()
            assert await _find(client) == ["Tortilgan qiyma", "Mol go'shti"]
            async with AsyncSessionLocal() as db:
                await db.execute(
                    update(Subscription).values(trial_ends_at=utcnow() - timedelta(days=1), joined_at=None)
                )
                await db.commit()
            assert await _find(client) == []

    anyio.run(scenario)


def test_deals_in_market():
    async def scenario():
        async with _client() as client:
            await _start(client)
            today = today_tashkent()
            deal = {"compare_at_price": 70000, "discount_reason": "season_end"}
            pid = await _add(client, CAKES, "Keks", 50000, discount_ends_on=today.isoformat(), **deal)
            resp = await client.get("/market/products", headers=_h(BUYER), params={"q": "keks"})
            item = resp.json()["items"][0]
            assert item["discount_reason"] == "season_end"
            assert item["shop"] == {
                "slug": "madina",
                "name": "Madina Tortlari",
                "region": "Farg'ona viloyati",
                "district": "Farg'ona shahri",
            }
            # Chegirma tugagan bo'lsa, narx filtri ham haqiqiy narx bilan ishlaydi
            async with AsyncSessionLocal() as db:
                (await db.get(ShopProduct, pid)).discount_ends_on = today - timedelta(days=1)
                await db.commit()
            assert await _find(client, q="keks", price_max=60000) == []
            assert await _find(client, q="keks", price_min=70000) == ["Keks"]

            await _add(client, CAKES, "Pirog", 50000, **deal)
            await _set_mode("product_deals", "off")
            resp = await client.get("/market/products", headers=_h(BUYER), params={"q": "pirog"})
            assert resp.json()["items"][0]["discount_reason"] is None

    anyio.run(scenario)


def test_feature_modes(monkeypatch):
    async def scenario():
        async with _client() as client:
            await _start(client)
            assert "Bozor" in str(await _Chat().tap(BUYER, "buyer:menu"))
            for mode, admin, code in (("off", BUYER, 404), ("admin", 1, 404), ("admin", BUYER, 200)):
                monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", str(admin))
                await _set_mode("marketplace", mode)
                resp = await client.get("/market/products", headers=_h(BUYER))
                assert resp.status_code == code
                assert ("Bozor" in str(await _Chat().tap(BUYER, "buyer:menu"))) == (code == 200)

    anyio.run(scenario)
