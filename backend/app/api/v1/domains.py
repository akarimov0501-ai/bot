from typing import Optional

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.shops import _get_owned_shop
from app.core.redis import check_rate_limit
from app.core.security import get_current_user
from app.db.session import get_db
from app.models.core import User
from app.models.shop import Shop
from app.schemas.domains import DomainIn, DomainOut, SiteOut
from app.services.domains import (
    FEATURE_KEY,
    get_shop_domain,
    list_live_domains,
    remove_shop_domain,
    resolve_site_slug,
    set_shop_domain,
    verify_shop_domain,
)
from app.services.features import require_feature

router = APIRouter(
    prefix="/shops/{slug}/domain",
    tags=["O'z domeni"],
    dependencies=[Depends(require_feature(FEATURE_KEY))],
)
site_router = APIRouter(tags=["O'z domeni"])
# /api ostida emas: nginx bu yo'lni tashqariga chiqarmaydi, faqat `domains` konteyneri o'qiydi
internal_router = APIRouter(prefix="/internal", include_in_schema=False)


async def get_domain_shop(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Shop:
    return await _get_owned_shop(db, slug, user)


@router.get("", response_model=Optional[DomainOut])
async def get_domain(shop: Shop = Depends(get_domain_shop), db: AsyncSession = Depends(get_db)):
    return await get_shop_domain(db, shop.id)


@router.put("", response_model=DomainOut)
async def set_domain(
    payload: DomainIn,
    shop: Shop = Depends(get_domain_shop),
    db: AsyncSession = Depends(get_db),
):
    return await set_shop_domain(db, shop.id, payload.domain)


@router.post("/verify", response_model=DomainOut)
async def verify_domain(shop: Shop = Depends(get_domain_shop), db: AsyncSession = Depends(get_db)):
    await check_rate_limit(f"domain-verify:{shop.id}", limit=10, window_seconds=60)
    return await verify_shop_domain(db, shop.id)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def delete_domain(shop: Shop = Depends(get_domain_shop), db: AsyncSession = Depends(get_db)):
    await remove_shop_domain(db, shop.id)


@site_router.get("/site", response_model=SiteOut)
async def get_site(request: Request, db: AsyncSession = Depends(get_db)):
    """So'rov kelgan domenga ulangan do'kon."""
    return SiteOut(slug=await resolve_site_slug(db, request.url.hostname or ""))


@internal_router.get("/domains", response_model=list[str])
async def get_live_domains(db: AsyncSession = Depends(get_db)):
    return await list_live_domains(db)
