"""Tahrirxona: do'kon sahifasi qoralamasi va uni chop etish.

Xaridor faqat `Shop.theme_config` ni ko'radi. Qoralama `Shop.theme_draft` da turadi va qaysi
chop etilgan holatdan (`theme_rev`) boshlanganini eslab qoladi. Dizayn orada boshqa joyda
o'zgargan bo'lsa (Konstruktor, ikkinchi qurilma), yozish rad etiladi: eski qoralama yangi
dizaynni jimgina bosib ketmasin.
"""

from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import null, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import utcnow
from app.models.shop import Shop
from app.schemas.shop import PageEditorOut

FEATURE_KEY = "page_editor"


async def get_editor_state(db: AsyncSession, shop_id: int) -> PageEditorOut:
    row = (
        await db.execute(
            select(Shop.theme_config, Shop.theme_rev, Shop.theme_draft).where(Shop.id == shop_id)
        )
    ).one()
    return PageEditorOut(
        theme_config=row.theme_config, theme_rev=row.theme_rev, draft=row.theme_draft
    )


async def _update_if_current(db: AsyncSession, shop_id: int, base_rev: int, **values: Any) -> None:
    """Tekshirish va yozish bitta so'rovda: parallel chop etish orasiga tushib qolmaydi."""
    result = await db.execute(
        update(Shop)
        .where(Shop.id == shop_id, Shop.theme_rev == base_rev)
        .values(**values)
        .execution_options(synchronize_session=False)
    )
    if result.rowcount == 0:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Do'kon dizayni boshqa joyda o'zgartirilgan",
        )
    await db.commit()


async def save_draft(
    db: AsyncSession, shop_id: int, config: dict[str, Any], base_rev: int
) -> PageEditorOut:
    draft = {"config": config, "base_rev": base_rev, "saved_at": utcnow().isoformat()}
    await _update_if_current(db, shop_id, base_rev, theme_draft=draft)
    return await get_editor_state(db, shop_id)


async def discard_draft(db: AsyncSession, shop_id: int) -> None:
    await db.execute(
        update(Shop)
        .where(Shop.id == shop_id)
        .values(theme_draft=null())
        .execution_options(synchronize_session=False)
    )
    await db.commit()


async def publish(
    db: AsyncSession, shop_id: int, config: dict[str, Any], base_rev: int
) -> PageEditorOut:
    await _update_if_current(
        db,
        shop_id,
        base_rev,
        theme_config=config,
        theme_rev=base_rev + 1,
        theme_draft=null(),
    )
    return await get_editor_state(db, shop_id)
