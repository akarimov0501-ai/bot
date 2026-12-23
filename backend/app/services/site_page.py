"""Sotuvchi domenida ochiladigan sahifa: frontend index.html ga do'kon ma'lumotlari qo'yiladi.

Google va havolani ko'rsatadigan ilovalar (Telegram, WhatsApp) JavaScript'ni kutmaydi, shuning
uchun sayt nomi, tavsifi va rasmi tayyor HTML ichida bo'lishi kerak.
"""

import re
from html import escape
from typing import Optional

import httpx

from app.core.config import settings
from app.models.shop import Shop

_TITLE_RE = re.compile(r"<title>.*?</title>", re.DOTALL)


async def fetch_frontend_index() -> str:
    async with httpx.AsyncClient(timeout=5.0) as client:
        resp = await client.get(f"{settings.FRONTEND_URL.rstrip('/')}/index.html")
        resp.raise_for_status()
        return resp.text


def _clean(value: object, limit: int) -> str:
    text = " ".join(value.split()) if isinstance(value, str) else ""
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def _public_image(value: object, base_url: str) -> Optional[str]:
    if not isinstance(value, str):
        return None
    if value.startswith("/"):
        return f"{base_url}{value}"
    return value if value.startswith(("https://", "http://")) else None


def _meta(attr: str, name: str, content: str) -> str:
    return f'<meta {attr}="{name}" content="{escape(content)}" />'


def render_shop_head(shop: Shop, domain: str, path: str) -> str:
    base_url = f"https://{domain}"
    texts = shop.theme_config.get("texts") or {}
    branding = shop.theme_config.get("branding") or {}
    title = _clean(shop.name, 70)
    description = (
        _clean(texts.get("about_text"), 200)
        or _clean(texts.get("hero_subtitle"), 200)
        or f"{title}: {shop.district}, {shop.region}. Onlayn buyurtma bering."
    )
    logo = _public_image(branding.get("logo_url"), base_url)
    image = _public_image(branding.get("hero_banner_url"), base_url) or logo

    tags = [
        f"<title>{escape(title)}</title>",
        # Frontend shu belgini ko'rsa, platforma o'rniga faqat shu do'konni ochadi (src/utils/site.ts)
        _meta("name", "shop-site", shop.slug),
        _meta("name", "description", description),
        f'<link rel="canonical" href="{escape(base_url)}/" />',
        _meta("property", "og:type", "website"),
        _meta("property", "og:url", f"{base_url}/"),
        _meta("property", "og:site_name", title),
        _meta("property", "og:title", title),
        _meta("property", "og:description", description),
        _meta("name", "twitter:card", "summary_large_image" if image else "summary"),
    ]
    if image:
        tags.append(_meta("property", "og:image", image))
    if logo:
        tags.append(f'<link rel="icon" href="{escape(logo)}" />')
    if path.strip("/"):
        # Qidiruvda faqat bosh sahifa kerak: buyurtma havolalari u yerga tushmasin
        tags.append(_meta("name", "robots", "noindex"))
    return "\n    ".join(tags)


def render_error_head(message: str) -> str:
    return "\n    ".join(
        [
            "<title>Sayt ishlamayapti</title>",
            f'<meta name="shop-site" content="" data-error="{escape(message)}" />',
            _meta("name", "robots", "noindex"),
        ]
    )


def insert_head(index_html: str, head: str) -> str:
    return _TITLE_RE.sub(lambda _: head, index_html, count=1)
