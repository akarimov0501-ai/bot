"""Sotuvchi vitrinaga qo'shadigan bloklarni tekshirish va tozalash.

Turlar va chegaralar `frontend/src/data/shopBlocks.ts` bilan bir xil bo'lishi shart.
"""

import re
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

BLOCK_TYPES = ("featured", "countdown", "benefits", "image_text", "gallery", "reviews")
BENEFIT_ICONS = ("truck", "shield", "clock", "card", "spark", "tag", "package", "phone")
MAX_BLOCKS = 12
MAX_FEATURED = 12
MAX_GALLERY = 9
MAX_REVIEWS = 10
MAX_BENEFITS = 6

_BLOCK_ID_RE = re.compile(r"[a-z0-9]{1,16}")
_TASHKENT = timezone(timedelta(hours=5))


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

    if kind in ("image_text", "countdown"):
        block["text"] = _text(raw.get("text"), 1000)
        block["button_label"] = _text(raw.get("button_label"), 40)
        block["link_category_id"] = _int(raw.get("link_category_id"))
    if kind == "image_text":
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
