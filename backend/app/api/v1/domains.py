from typing import Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import HTMLResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.shops import _get_owned_shop
from app.core.redis import check_rate_limit
from app.core.security import get_current_user
from app.db.session import get_db
from app.models.core import User
from app.models.shop import Shop
from app.schemas.domains import DomainIn, DomainOut
from app.services.domains import (
    FEATURE_KEY,
    find_site_shop,
    get_shop_domain,
    list_live_domains,
    normalize_host,
    remove_shop_domain,
    set_shop_domain,
    verify_shop_domain,
)
from app.services.features import require_feature
from app.services.site_page import (
    fetch_frontend_index,
    insert_head,
    render_error_head,
    render_shop_head,
)

router = APIRouter(
    prefix="/shops/{slug}/domain",
    tags=["O'z domeni"],
    dependencies=[Depends(require_feature(FEATURE_KEY))],
)
# /api ostida emas: nginx bu yo'lni tashqariga ochmaydi, faqat o'zi va `domains` konteyneri murojaat qiladi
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


@internal_router.get("/domains", response_model=list[str])
async def get_live_domains(db: AsyncSession = Depends(get_db)):
    return await list_live_domains(db)


@internal_router.api_route("/site-page/{path:path}", methods=["GET", "HEAD"])
async def get_site_page(path: str, request: Request, db: AsyncSession = Depends(get_db)):
    """Sotuvchi domenidagi istalgan sahifa (deploy/nginx/shop_site.conf shu yerga yo'naltiradi)."""
    host = request.url.hostname or ""
    try:
        shop = await find_site_shop(db, host)
        head, status_code = render_shop_head(shop, normalize_host(host), path), 200
    except HTTPException as exc:
        # 503: Google saytni vaqtincha yopiq deb biladi va qidiruvdan darhol o'chirmaydi
        head = render_error_head(str(exc.detail))
        status_code = 503 if exc.status_code == status.HTTP_402_PAYMENT_REQUIRED else 404
    try:
        index_html = await fetch_frontend_index()
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=503, detail="Sayt vaqtincha ochilmayapti") from exc
    return HTMLResponse(
        insert_head(index_html, head), status_code=status_code, headers={"Cache-Control": "no-store"}
    )
