from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.core.client_ip import limit_by_ip
from app.core.redis import check_rate_limit
from app.core.security import get_optional_user
from app.db.session import get_db
from app.models.core import User
from app.services.domains import is_open_site
from app.services.media import ensure_pixel_limit, process_and_store_image

router = APIRouter(prefix="/media", tags=["Media"])

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB kiruvchi rasm limiti
GUEST_MAX_PIXELS = 50_000_000
GUEST_LIMITS = ((10, 600), (40, 86400))


@router.post("/upload")
async def upload_image(
    request: Request,
    file: UploadFile = File(...),
    folder: str = Form(default="shops"),
    user: Optional[User] = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if user is not None:
        await check_rate_limit(f"upload:{user.id}", limit=20, window_seconds=60)
    elif folder == "receipts" and await is_open_site(db, request.url.hostname or ""):
        # Sotuvchi domenidagi xaridor Telegramsiz: unga faqat to'lov cheki ruxsat etiladi
        await limit_by_ip(request, "guest-upload", GUEST_LIMITS)
    else:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Avtorizatsiya talab qilinadi (Authorization: tma <initData>)",
        )

    if file.content_type and not file.content_type.startswith("image/"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Faqat rasm fayllarini yuklash mumkin",
        )

    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Fayl bo'sh")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Rasm hajmi 10 MB dan oshmasligi kerak",
        )

    try:
        if user is None:
            ensure_pixel_limit(raw, GUEST_MAX_PIXELS)
        url, size_bytes = await run_in_threadpool(process_and_store_image, raw, folder)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Rasmni qayta ishlashda xatolik: fayl formati yaroqsiz",
        ) from exc

    return {"url": url, "size_bytes": size_bytes, "format": "webp"}
