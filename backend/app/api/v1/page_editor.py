from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.shops import _get_owned_shop, _normalize_theme_config
from app.core.security import get_current_user
from app.db.session import get_db
from app.models.core import User
from app.schemas.shop import PageEditIn, PageEditorOut
from app.services.features import require_feature
from app.services.page_editor import (
    FEATURE_KEY,
    discard_draft,
    get_editor_state,
    publish,
    save_draft,
)

router = APIRouter(
    prefix="/shops/{slug}/editor",
    tags=["Tahrirxona"],
    dependencies=[Depends(require_feature(FEATURE_KEY))],
)


async def get_editor_shop_id(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> int:
    return (await _get_owned_shop(db, slug, user)).id


@router.get("", response_model=PageEditorOut)
async def read_editor(
    shop_id: int = Depends(get_editor_shop_id), db: AsyncSession = Depends(get_db)
):
    return await get_editor_state(db, shop_id)


@router.put("/draft", response_model=PageEditorOut)
async def update_draft(
    payload: PageEditIn,
    shop_id: int = Depends(get_editor_shop_id),
    db: AsyncSession = Depends(get_db),
):
    config = _normalize_theme_config(payload.theme_config)
    return await save_draft(db, shop_id, config, payload.base_rev)


@router.delete("/draft", status_code=status.HTTP_204_NO_CONTENT)
async def delete_draft(
    shop_id: int = Depends(get_editor_shop_id), db: AsyncSession = Depends(get_db)
):
    await discard_draft(db, shop_id)


@router.post("/publish", response_model=PageEditorOut)
async def publish_page(
    payload: PageEditIn,
    shop_id: int = Depends(get_editor_shop_id),
    db: AsyncSession = Depends(get_db),
):
    config = _normalize_theme_config(payload.theme_config)
    return await publish(db, shop_id, config, payload.base_rev)
