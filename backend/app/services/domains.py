"""O'z domeni (F-003): domen egaligini DNS orqali tekshirish va domendan do'konni topish."""

import re
import secrets
from typing import Optional

import dns.asyncresolver
import dns.exception
import dns.resolver
from fastapi import HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.base import utcnow
from app.models.core import User
from app.models.shop import Shop, ShopDomain
from app.schemas.domains import DnsRecordOut, DomainOut
from app.services.features import _mode_allows, get_feature_modes, is_feature_enabled
from app.services.subscription import get_effective_plan

FEATURE_KEY = "custom_domain"
TXT_PREFIX = "_dokon"
DNS_TIMEOUT_SECONDS = 5.0

_LABEL = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
_DOMAIN_RE = re.compile(rf"(?:{_LABEL}\.)+(?:[a-z]{{2,63}}|xn--[a-z0-9-]{{1,59}})")


class DnsUnavailable(Exception):
    """DNS serveri javob bermadi: yozuv yo'q degani emas."""


def platform_host() -> str:
    return re.sub(r"^https?://", "", settings.WEBHOOK_BASE_URL.strip()).split("/")[0].split(":")[0].lower()


def normalize_host(raw: str) -> str:
    return raw.strip().lower().rstrip(".").removeprefix("www.")


def normalize_domain(raw: str) -> str:
    """'https://www.Dokon.uz/' -> 'dokon.uz'. Noto'g'ri bo'lsa 400."""
    host = re.sub(r"^https?://", "", raw.strip(), flags=re.IGNORECASE)
    host = normalize_host(re.split(r"[/?#:]", host, maxsplit=1)[0])
    try:
        host = host.encode("idna").decode("ascii")
    except UnicodeError:
        host = ""
    if len(host) > 200 or not _DOMAIN_RE.fullmatch(host):
        raise HTTPException(status_code=400, detail="Domen noto'g'ri yozilgan. Masalan: dokonim.uz")
    if host == normalize_host(platform_host()):
        raise HTTPException(status_code=400, detail="Bu platformaning o'z domeni, uni ulab bo'lmaydi")
    return host


async def lookup_dns(name: str, record_type: str) -> set[str]:
    try:
        answer = await dns.asyncresolver.resolve(name, record_type, lifetime=DNS_TIMEOUT_SECONDS)
    except (dns.resolver.NXDOMAIN, dns.resolver.NoAnswer):
        return set()
    except dns.exception.DNSException as exc:
        raise DnsUnavailable(name) from exc
    if record_type == "TXT":
        return {b"".join(record.strings).decode("utf-8", "replace").strip() for record in answer}
    return {record.to_text() for record in answer}


async def get_server_ips() -> set[str]:
    """Domen qaysi manzilga yo'naltirilishi kerak: sozlamadan yoki asosiy domenning o'zidan olinadi."""
    configured = {ip.strip() for ip in settings.CUSTOM_DOMAIN_IPS.split(",") if ip.strip()}
    return configured or await lookup_dns(platform_host(), "A")


def _dns_unavailable() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="DNS serveri javob bermadi. Birozdan keyin qayta urinib ko'ring.",
    )


async def _server_ips_or_503() -> set[str]:
    try:
        ips = await get_server_ips()
    except DnsUnavailable as exc:
        raise _dns_unavailable() from exc
    if not ips:
        raise _dns_unavailable()
    return ips


async def _domain_out(row: ShopDomain, problems: Optional[list[str]] = None) -> DomainOut:
    ips = await _server_ips_or_503()
    records = [DnsRecordOut(type="A", name=row.domain, value=ip) for ip in sorted(ips)]
    records.append(DnsRecordOut(type="TXT", name=f"{TXT_PREFIX}.{row.domain}", value=row.txt_value))
    return DomainOut(
        domain=row.domain,
        is_verified=row.verified_at is not None,
        records=records,
        problems=problems or [],
    )


async def _find_shop_domain(db: AsyncSession, shop_id: int) -> Optional[ShopDomain]:
    res = await db.execute(select(ShopDomain).where(ShopDomain.shop_id == shop_id))
    return res.scalar_one_or_none()


async def _require_shop_domain(db: AsyncSession, shop_id: int) -> ShopDomain:
    row = await _find_shop_domain(db, shop_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Domen hali kiritilmagan")
    return row


async def _enforce_pro(db: AsyncSession, shop_id: int) -> None:
    plan, _ = await get_effective_plan(db, "shop", shop_id)
    if plan != "pro":
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=f"O'z domeningiz PRO tarifda ulanadi ({settings.PRO_SHOP_MONTHLY_PRICE:,} so'm/oy)",
        )


async def _commit_or_conflict(db: AsyncSession) -> None:
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=409, detail="Domen hozirgina o'zgartirildi. Sahifani yangilab qayta urining."
        ) from exc


async def get_shop_domain(db: AsyncSession, shop_id: int) -> Optional[DomainOut]:
    row = await _find_shop_domain(db, shop_id)
    return await _domain_out(row) if row else None


async def set_shop_domain(db: AsyncSession, shop_id: int, raw_domain: str) -> DomainOut:
    await _enforce_pro(db, shop_id)
    domain = normalize_domain(raw_domain)
    row = await _find_shop_domain(db, shop_id)
    if row is None or row.domain != domain:
        if row is None:
            row = ShopDomain(shop_id=shop_id)
            db.add(row)
        row.domain = domain
        row.txt_value = f"dokon-verify={secrets.token_hex(16)}"
        row.verified_at = None
        await _commit_or_conflict(db)
    return await _domain_out(row)


async def check_dns(domain: str, txt_value: str, server_ips: set[str]) -> list[str]:
    """Topilgan kamchiliklar. Bo'sh ro'yxat: hammasi joyida."""
    problems = []
    txt_name = f"{TXT_PREFIX}.{domain}"
    if txt_value not in await lookup_dns(txt_name, "TXT"):
        problems.append(f"TXT yozuvi topilmadi: {txt_name}")
    addresses = await lookup_dns(domain, "A")
    if not addresses:
        problems.append(f"A yozuvi topilmadi: {domain}")
    elif not addresses <= server_ips:
        extra = ", ".join(sorted(addresses - server_ips))
        problems.append(f"A yozuvi boshqa serverga ko'rsatmoqda: {extra}. Uni o'chiring yoki almashtiring")
    # Server faqat IPv4 da ishlaydi: AAAA qolib ketsa SSL olinmaydi va sayt ochilmaydi
    if await lookup_dns(domain, "AAAA"):
        problems.append(f"{domain} uchun AAAA yozuvi bor. Uni o'chiring")
    return problems


async def verify_shop_domain(db: AsyncSession, shop_id: int) -> DomainOut:
    await _enforce_pro(db, shop_id)
    row = await _require_shop_domain(db, shop_id)
    try:
        problems = await check_dns(row.domain, row.txt_value, await _server_ips_or_503())
    except DnsUnavailable as exc:
        raise _dns_unavailable() from exc

    if not problems and row.verified_at is None:
        # Domen DNS'ini hozir kim boshqarsa, o'sha egasi: avvalgi egasining ulanishi uziladi
        await db.execute(
            delete(ShopDomain).where(
                ShopDomain.domain == row.domain,
                ShopDomain.verified_at.is_not(None),
                ShopDomain.id != row.id,
            )
        )
        row.verified_at = utcnow()
        await _commit_or_conflict(db)
    return await _domain_out(row, problems)


async def remove_shop_domain(db: AsyncSession, shop_id: int) -> None:
    await db.execute(delete(ShopDomain).where(ShopDomain.shop_id == shop_id))
    await db.commit()


async def list_live_domains(db: AsyncSession) -> list[str]:
    """SSL va nginx sozlanadigan domenlar. PRO tugagani ham qoladi: xaridor tushunarli xabar ko'radi."""
    res = await db.execute(
        select(ShopDomain.domain, User.telegram_id)
        .join(Shop, Shop.id == ShopDomain.shop_id)
        .join(User, User.id == Shop.owner_id)
        .where(ShopDomain.verified_at.is_not(None))
        .order_by(ShopDomain.domain)
    )
    mode = (await get_feature_modes(db))[FEATURE_KEY]
    return [domain for domain, telegram_id in res.all() if _mode_allows(mode, telegram_id)]


async def find_site_shop(db: AsyncSession, host: str) -> Shop:
    """Domen ochilganda qaysi do'kon ko'rsatiladi. 404: ulanmagan, 402: PRO tugagan."""
    res = await db.execute(
        select(Shop, User.telegram_id)
        .join(ShopDomain, ShopDomain.shop_id == Shop.id)
        .join(User, User.id == Shop.owner_id)
        .where(ShopDomain.domain == normalize_host(host), ShopDomain.verified_at.is_not(None))
    )
    found = res.one_or_none()
    if found is None or not await is_feature_enabled(db, FEATURE_KEY, found.telegram_id):
        raise HTTPException(status_code=404, detail="Bu domenga do'kon ulanmagan")
    shop = found[0]
    plan, _ = await get_effective_plan(db, "shop", shop.id)
    if plan != "pro":
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED, detail="Do'kon sayti vaqtincha ishlamayapti."
        )
    return shop


async def is_open_site(db: AsyncSession, host: str) -> bool:
    try:
        await find_site_shop(db, host)
    except HTTPException:
        return False
    return True
