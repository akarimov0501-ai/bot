import importlib.util
import json
import threading
from contextlib import asynccontextmanager
from datetime import timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import anyio
import httpx
import pytest
from fastapi import HTTPException
from sqlalchemy import select, update

from test_api import _reset_db

from app.core.config import settings
from app.db.base import utcnow
from app.db.session import AsyncSessionLocal
from app.main import app
from app.models.core import FeatureFlag, Subscription
from app.models.shop import Shop
from app.services import domains as domain_service
from app.services.domains import DnsUnavailable, normalize_domain

OWNER, OTHER = 72001, 72002
SERVER_IP = "203.0.113.10"


def _h(telegram_id: int) -> dict[str, str]:
    return {"Authorization": f"tma dev:{telegram_id}:User{telegram_id}"}


@pytest.fixture
def dns_records(monkeypatch):
    """Soxta DNS: {(nom, tur): {qiymatlar}}. Qiymat o'rnida None bo'lsa, server javob bermaydi."""
    records: dict[tuple[str, str], set[str] | None] = {}

    async def fake_lookup(name: str, record_type: str) -> set[str]:
        found = records.get((name, record_type), set())
        if found is None:
            raise DnsUnavailable(name)
        return found

    monkeypatch.setattr(domain_service, "lookup_dns", fake_lookup)
    monkeypatch.setattr(settings, "CUSTOM_DOMAIN_IPS", SERVER_IP)
    return records


async def _set_plan(slug: str, *, pro: bool) -> None:
    async with AsyncSessionLocal() as db:
        shop_id = (await db.execute(select(Shop.id).where(Shop.slug == slug))).scalar_one()
        await db.execute(
            update(Subscription)
            .where(Subscription.module == "shop", Subscription.target_id == shop_id)
            .values(plan="pro", pro_ends_at=utcnow() + timedelta(days=30 if pro else -1))
        )
        await db.commit()


async def _set_mode(mode: str) -> None:
    async with AsyncSessionLocal() as db:
        await db.merge(FeatureFlag(key="custom_domain", mode=mode))
        await db.commit()


@asynccontextmanager
async def _shops(mode: str = "all"):
    await _reset_db()
    await _set_mode(mode)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test/api/v1") as client:
        for telegram_id, slug in ((OWNER, "domenli"), (OTHER, "boshqa")):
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
            await _set_plan(slug, pro=True)
        yield client


async def _site(client: httpx.AsyncClient, host: str) -> httpx.Response:
    return await client.get("/site", headers={"Host": host})


async def _live(client: httpx.AsyncClient) -> list[str]:
    return (await client.get("http://test/internal/domains")).json()


def _point_to_us(records: dict, info: dict) -> None:
    for record in info["records"]:
        records[(record["name"], record["type"])] = {record["value"]}


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("dokonim.uz", "dokonim.uz"),
        ("  https://WWW.Dokonim.uz/shop?x=1 ", "dokonim.uz"),
        ("shop.brand.co.uz.", "shop.brand.co.uz"),
        ("do'kon.uz", None),
        ("dokonim", None),
        ("203.0.113.10", None),
        ("a.uz; include /etc/passwd", None),
        ("-bad.uz", None),
        ("a..uz", None),
        ("", None),
    ],
)
def test_normalize_domain(raw, expected):
    if expected:
        assert normalize_domain(raw) == expected
    else:
        with pytest.raises(HTTPException) as exc:
            normalize_domain(raw)
        assert exc.value.status_code == 400


def test_platform_domain_cannot_be_claimed(monkeypatch):
    monkeypatch.setattr(settings, "WEBHOOK_BASE_URL", "https://bot.example.uz")
    with pytest.raises(HTTPException):
        normalize_domain("www.bot.example.uz")
    assert normalize_domain("dokon.example.uz") == "dokon.example.uz"


def test_connect_verify_and_open_site(dns_records):
    async def scenario():
        async with _shops() as client:
            url, h = "/shops/domenli/domain", _h(OWNER)
            assert (await client.get(url, headers=h)).json() is None
            assert (await client.post(f"{url}/verify", headers=h)).status_code == 404

            created = await client.put(url, headers=h, json={"domain": "https://www.Dokonim.uz/"})
            info = created.json()
            assert created.status_code == 200
            assert (info["domain"], info["is_verified"]) == ("dokonim.uz", False)
            assert [(r["type"], r["name"]) for r in info["records"]] == [
                ("A", "dokonim.uz"),
                ("TXT", "_dokon.dokonim.uz"),
            ]
            # Shu domenni qayta saqlash TXT qiymatini o'zgartirmaydi
            assert (await client.put(url, headers=h, json={"domain": "dokonim.uz"})).json() == info

            # DNS sozlanmagan
            result = (await client.post(f"{url}/verify", headers=h)).json()
            assert (result["is_verified"], len(result["problems"])) == (False, 2)
            assert (await _site(client, "dokonim.uz")).status_code == 404
            assert await _live(client) == []

            # Domen bizga qaragan, lekin egaligi isbotlanmagan
            _point_to_us(dns_records, info)
            txt_key = ("_dokon.dokonim.uz", "TXT")
            txt = dns_records.pop(txt_key)
            assert not (await client.post(f"{url}/verify", headers=h)).json()["is_verified"]
            dns_records[txt_key] = txt

            # Eski serverning A yoki AAAA yozuvi qolib ketgan
            dns_records[("dokonim.uz", "A")] = {SERVER_IP, "198.51.100.7"}
            dns_records[("dokonim.uz", "AAAA")] = {"2001:db8::1"}
            result = (await client.post(f"{url}/verify", headers=h)).json()
            assert not result["is_verified"]
            assert "198.51.100.7" in result["problems"][0] and "AAAA" in result["problems"][1]

            # DNS ishlamasa "yozuv yo'q" deb aldamaydi
            dns_records[("dokonim.uz", "A")] = None
            assert (await client.post(f"{url}/verify", headers=h)).status_code == 503

            dns_records[("dokonim.uz", "A")] = {SERVER_IP}
            del dns_records[("dokonim.uz", "AAAA")]
            result = (await client.post(f"{url}/verify", headers=h)).json()
            assert (result["is_verified"], result["problems"]) == (True, [])

            for host in ("dokonim.uz", "www.dokonim.uz", "DOKONIM.uz:443"):
                assert (await _site(client, host)).json() == {"slug": "domenli"}
            assert await _live(client) == ["dokonim.uz"]

            # PRO tugasa sayt yopiladi, lekin sertifikat va sozlama qoladi
            await _set_plan("domenli", pro=False)
            assert (await _site(client, "dokonim.uz")).status_code == 402
            assert await _live(client) == ["dokonim.uz"]
            assert (await client.put(url, headers=h, json={"domain": "yangi.uz"})).status_code == 402

            # Uzish PRO'siz ham ishlaydi
            assert (await client.delete(url, headers=h)).status_code == 204
            assert (await _site(client, "dokonim.uz")).status_code == 404
            assert await _live(client) == []

    anyio.run(scenario)


def test_domain_belongs_to_whoever_controls_dns(dns_records):
    async def scenario():
        async with _shops() as client:
            first, second = "/shops/domenli/domain", "/shops/boshqa/domain"
            body = {"domain": "dokonim.uz"}
            info = (await client.put(first, headers=_h(OWNER), json=body)).json()
            _point_to_us(dns_records, info)
            assert (await client.post(f"{first}/verify", headers=_h(OWNER))).json()["is_verified"]

            # Begona sotuvchi domenni kiritishi mumkin, lekin TXT yozuvisiz tortib ololmaydi
            info = (await client.put(second, headers=_h(OTHER), json=body)).json()
            assert not (await client.post(f"{second}/verify", headers=_h(OTHER))).json()["is_verified"]
            assert (await _site(client, "dokonim.uz")).json() == {"slug": "domenli"}

            # Domen sotilgan: yangi egasi o'z yozuvini qo'ygach, eski ulanish uziladi
            _point_to_us(dns_records, info)
            assert (await client.post(f"{second}/verify", headers=_h(OTHER))).json()["is_verified"]
            assert (await _site(client, "dokonim.uz")).json() == {"slug": "boshqa"}
            assert (await client.get(first, headers=_h(OWNER))).json() is None
            assert await _live(client) == ["dokonim.uz"]

            # Boshqa domenga almashtirilsa, qayta tasdiqlash kerak
            changed = await client.put(second, headers=_h(OTHER), json={"domain": "yangi.uz"})
            assert not changed.json()["is_verified"]
            assert await _live(client) == []

    anyio.run(scenario)


def test_access_and_feature_flag(dns_records):
    async def scenario():
        async with _shops() as client:
            url, body = "/shops/domenli/domain", {"domain": "dokonim.uz"}
            assert (await client.put(url, json=body)).status_code == 401
            assert (await client.put(url, headers=_h(OTHER), json=body)).status_code == 403

            info = (await client.put(url, headers=_h(OWNER), json=body)).json()
            _point_to_us(dns_records, info)
            await client.post(f"{url}/verify", headers=_h(OWNER))
            assert await _live(client) == ["dokonim.uz"]

            # "Faqat admin": oddiy sotuvchi uchun hammasi yopiladi, admin do'koni ishlaydi
            for mode in ("off", "admin"):
                await _set_mode(mode)
                assert (await client.get(url, headers=_h(OWNER))).status_code == 404
                assert (await _site(client, "dokonim.uz")).status_code == 404
                assert await _live(client) == []

    anyio.run(scenario)


def test_admin_mode_opens_admin_shop(dns_records, monkeypatch):
    monkeypatch.setattr(settings, "ADMIN_TELEGRAM_IDS", str(OWNER))

    async def scenario():
        async with _shops(mode="admin") as client:
            url = "/shops/domenli/domain"
            info = (await client.put(url, headers=_h(OWNER), json={"domain": "dokonim.uz"})).json()
            _point_to_us(dns_records, info)
            await client.post(f"{url}/verify", headers=_h(OWNER))
            # Saytga kirgan xaridor admin emas, lekin do'kon egasi admin
            assert (await _site(client, "dokonim.uz")).json() == {"slug": "domenli"}

    anyio.run(scenario)


# ---------------- deploy/domains/sync_domains.py ----------------


@pytest.fixture
def sync_module(tmp_path, monkeypatch):
    path = Path(__file__).resolve().parents[2] / "deploy" / "domains" / "sync_domains.py"
    spec = importlib.util.spec_from_file_location("sync_domains", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    monkeypatch.setattr(module, "LE_DIR", tmp_path)
    monkeypatch.setattr(module, "resolve", lambda host: {SERVER_IP})
    return module


def test_sync_issues_certificates_and_backs_off(sync_module, tmp_path, monkeypatch):
    calls: list[tuple[str, ...]] = []
    domains = ["a.uz", "xato.uz"]

    def fake_certbot(*args: str) -> bool:
        calls.append(args)
        name = args[args.index("--cert-name") + 1]
        if name == "custom-xato.uz":
            return False
        cert = tmp_path / "live" / name / "fullchain.pem"
        cert.parent.mkdir(parents=True, exist_ok=True)
        cert.write_text("cert")
        return True

    monkeypatch.setattr(sync_module, "run_certbot", fake_certbot)
    monkeypatch.setattr(sync_module, "fetch_domains", lambda: domains)
    config = tmp_path / "custom-domains.conf"
    syncer = sync_module.Syncer()

    syncer.sync(now=1000)
    assert [c[0] for c in calls] == ["certonly", "certonly"]
    assert "www.a.uz" in calls[0]
    text = config.read_text()
    assert "server_name a.uz www.a.uz;" in text and "xato.uz" not in text

    # Xato bo'lgan domen har daqiqada emas, tobora kamroq so'raladi (Let's Encrypt cheklovi)
    calls.clear()
    syncer.sync(now=1060)
    assert calls == []
    syncer.sync(now=1000 + 20 * 60)
    assert len(calls) == 1
    syncer.sync(now=1000 + 40 * 60)
    assert len(calls) == 1

    # Domen uzilsa sozlamadan chiqadi
    domains.clear()
    syncer.sync(now=1000 + 41 * 60)
    assert "server_name" not in config.read_text()


def test_sync_ignores_unsafe_names(sync_module, monkeypatch):
    names = ["ok.uz", "a.uz; evil", "../x.uz", "--flag.uz", "a.uz\n", "uz", 5]

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200)
            self.end_headers()
            self.wfile.write(json.dumps(names).encode())

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.handle_request, daemon=True).start()
    monkeypatch.setattr(sync_module, "DOMAINS_URL", f"http://127.0.0.1:{server.server_port}/")
    try:
        assert sync_module.fetch_domains() == ["ok.uz"]
    finally:
        server.server_close()
