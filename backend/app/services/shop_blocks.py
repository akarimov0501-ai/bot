"""Sotuvchi vitrinaga qo'shadigan blok va sahifalarni tekshirish va tozalash.

Turlar va chegaralar `frontend/src/data/shopBlocks.ts` va `shopPages.ts` bilan bir xil bo'lishi
shart.
"""

import re
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import urlsplit

BLOCK_TYPES = (
    "text",
    "image_text",
    "button",
    "featured",
    "countdown",
    "benefits",
    "gallery",
    "video",
    "reviews",
    "map",
)
BLOCK_BACKGROUNDS = ("card", "soft")
BENEFIT_ICONS = ("truck", "shield", "clock", "card", "spark", "tag", "package", "phone")
# Hamma sahifalar uchun birga
MAX_BLOCKS = 60
MAX_PAGES = 8
MAX_PAGE_TITLE = 40
MAX_FEATURED = 12
MAX_GALLERY = 9
MAX_REVIEWS = 10
MAX_BENEFITS = 6

# Sahifa id si uning manzili ham: /shop/<do'kon>/<sahifa>
_PAGE_ID_RE = re.compile(r"(?=.{1,40}$)[a-z0-9]+(-[a-z0-9]+)*")
_BLOCK_ID_RE = re.compile(r"[a-z0-9]{1,16}")
_TASHKENT = timezone(timedelta(hours=5))
_DOMAIN_RE = re.compile(r"[a-z0-9-]+(\.[a-z0-9-]+)+", re.I)
_PHONE_RE = re.compile(r"\+?[\d\s()-]{7,20}")
_YOUTUBE_RE = re.compile(
    r"(?:https?://)?(?:www\.|m\.)?"
    r"(?:youtu\.be/|youtube\.com/(?:watch\?(?:[^#\s]*&)?v=|embed/|live/|(?P<shorts>shorts/)))"
    r"(?P<id>[A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])",
    re.I,
)


def block_section_id(block: dict[str, Any]) -> str:
    return f"block:{block['id']}"


def _text(value: Any, limit: int) -> Optional[str]:
    if not isinstance(value, str):
        return None
    return value.strip()[:limit] or None


def _url(value: Any) -> Optional[str]:
    return (value.strip() or None) if isinstance(value, str) else None


def _dicts(value: Any, limit: int) -> list[dict[str, Any]]:
    return [i for i in value if isinstance(i, dict)][:limit] if isinstance(value, list) else []


def _int(value: Any) -> Optional[int]:
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def normalize_link(value: Any) -> Optional[str]:
    """Tugma havolasi: sayt, @username yoki telefon. Boshqa sxemalar (javascript: ...) o'tmaydi.

    Qoidalar `frontend/src/data/shopLinks.ts` bilan bir xil.
    """
    if not isinstance(value, str):
        return None
    raw = value.strip()
    if not raw or len(raw) > 500:
        return None
    if re.fullmatch(r"@[A-Za-z0-9_]{3,64}", raw):
        return f"https://t.me/{raw[1:]}"
    phone = raw[4:] if raw.lower().startswith("tel:") else raw
    if _PHONE_RE.fullmatch(phone):
        digits = re.sub(r"[^\d+]", "", phone)
        return f"tel:{digits}" if len(digits) >= 7 else None
    link = raw if re.match(r"https?://", raw, re.I) else f"https://{raw}"
    if re.search(r"[\s<>\"'\\]", link):
        return None
    try:
        host = urlsplit(link).hostname or ""
    except ValueError:
        return None
    return link if _DOMAIN_RE.fullmatch(host) else None


def normalize_video(value: Any) -> Optional[str]:
    """YouTube havolasini bitta ko'rinishga keltiradi (oddiy video yoki Shorts)."""
    match = _YOUTUBE_RE.match(value.strip()) if isinstance(value, str) else None
    if match is None:
        return None
    if match["shorts"]:
        return f"https://www.youtube.com/shorts/{match['id']}"
    return f"https://youtu.be/{match['id']}"


def _coordinate(value: Any, limit: int) -> Optional[float]:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return round(float(value), 6) if -limit <= value <= limit else None


def _deadline(value: Any) -> Optional[str]:
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.fromisoformat(value)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=_TASHKENT)
        return parsed.astimezone(_TASHKENT).isoformat(timespec="seconds")
    except (ValueError, OverflowError):
        return None


def _normalize_block(raw: dict[str, Any]) -> dict[str, Any]:
    kind = raw["type"]
    block: dict[str, Any] = {"title": _text(raw.get("title"), 120)}

    if raw.get("bg") in BLOCK_BACKGROUNDS:
        block["bg"] = raw["bg"]
    if raw.get("align") == "center":
        block["align"] = "center"

    if kind == "text":
        block["text"] = _text(raw.get("text"), 4000)
    if kind in ("image_text", "countdown", "map"):
        block["text"] = _text(raw.get("text"), 1000)
    if kind in ("image_text", "countdown", "button"):
        block["button_label"] = _text(raw.get("button_label"), 40)
        block["link_url"] = normalize_link(raw.get("link_url"))
        if block["link_url"] is None:
            page_id = raw.get("link_page_id")
            if isinstance(page_id, str) and _PAGE_ID_RE.fullmatch(page_id):
                block["link_page_id"] = page_id
            else:
                block["link_category_id"] = _int(raw.get("link_category_id"))
    if kind == "video":
        block["video_url"] = normalize_video(raw.get("video_url"))
    elif kind == "map":
        lat, lng = _coordinate(raw.get("lat"), 90), _coordinate(raw.get("lng"), 180)
        if lat is not None and lng is not None:
            block["lat"], block["lng"] = lat, lng
    elif kind == "image_text":
        block["image_url"] = _url(raw.get("image_url"))
    elif kind == "countdown":
        block["ends_at"] = _deadline(raw.get("ends_at"))
    elif kind == "featured":
        ids = raw.get("product_ids")
        unique = dict.fromkeys(i for i in ids if _int(i) is not None) if isinstance(ids, list) else {}
        block["product_ids"] = list(unique)[:MAX_FEATURED]
    elif kind == "gallery":
        images = raw.get("images")
        urls = [_url(u) for u in images] if isinstance(images, list) else []
        block["images"] = [u for u in urls if u][:MAX_GALLERY]
    elif kind == "reviews":
        reviews = []
        for item in _dicts(raw.get("reviews"), MAX_REVIEWS):
            text = _text(item.get("text"), 600)
            if text:
                rating = _int(item.get("rating"))
                reviews.append(
                    {
                        "name": _text(item.get("name"), 60) or "",
                        "text": text,
                        "rating": min(5, max(1, rating)) if rating is not None else 5,
                    }
                )
        block["reviews"] = reviews
    elif kind == "benefits":
        benefits = []
        for item in _dicts(raw.get("benefits"), MAX_BENEFITS):
            title = _text(item.get("title"), 60)
            if title:
                icon = item.get("icon")
                benefit = {"icon": icon if icon in BENEFIT_ICONS else "spark", "title": title}
                text = _text(item.get("text"), 160)
                if text:
                    benefit["text"] = text
                benefits.append(benefit)
        block["benefits"] = benefits

    return {
        "id": raw["id"],
        "type": kind,
        **{k: v for k, v in block.items() if v is not None},
    }


def normalize_blocks(raw: Any) -> list[dict[str, Any]]:
    blocks: list[dict[str, Any]] = []
    seen: set[str] = set()
    if not isinstance(raw, list):
        return blocks
    for item in raw:
        if not isinstance(item, dict) or item.get("type") not in BLOCK_TYPES:
            continue
        block_id = item.get("id")
        if not isinstance(block_id, str) or not _BLOCK_ID_RE.fullmatch(block_id) or block_id in seen:
            continue
        seen.add(block_id)
        blocks.append(_normalize_block(item))
        if len(blocks) == MAX_BLOCKS:
            break
    return blocks


def _section_list(value: Any, allowed: set[str]) -> list[str]:
    """Ro'yxatdagi ruxsat etilgan bo'limlar, takrorlanmasdan."""
    if not isinstance(value, list):
        return []
    return list(dict.fromkeys(s for s in value if isinstance(s, str) and s in allowed))


def normalize_pages(raw: Any, free_blocks: set[str]) -> list[dict[str, Any]]:
    """Qo'shimcha sahifalar. Bitta blok faqat bitta sahifada turadi.

    `free_blocks` - bosh sahifada ishlatilmagan bloklar bo'limlari (`block:<id>`).
    """
    pages: list[dict[str, Any]] = []
    free = set(free_blocks)
    for item in _dicts(raw, MAX_PAGES):
        page_id = item.get("id")
        if not isinstance(page_id, str) or not _PAGE_ID_RE.fullmatch(page_id):
            continue
        if any(p["id"] == page_id for p in pages):
            continue
        order = _section_list(item.get("sections_order"), free)
        free.difference_update(order)
        pages.append(
            {
                "id": page_id,
                "title": _text(item.get("title"), MAX_PAGE_TITLE) or "Sahifa",
                "in_menu": item.get("in_menu") is not False,
                "sections_order": order,
                "sections_hidden": _section_list(item.get("sections_hidden"), set(order)),
            }
        )
    return pages
