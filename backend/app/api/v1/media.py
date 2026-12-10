from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from starlette.concurrency import run_in_threadpool

from app.core.redis import check_rate_limit
from app.core.security import get_current_user
from app.models.core import User
from app.services.media import process_and_store_image

router = APIRouter(prefix="/media", tags=["Media"])

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB kiruvchi rasm limiti


@router.post("/upload")
async def upload_image(
    file: UploadFile = File(...),
    folder: str = Form(default="shops"),
    user: User = Depends(get_current_user),
) -> dict:
    await check_rate_limit(f"upload:{user.id}", limit=20, window_seconds=60)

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
        url, size_bytes = await run_in_threadpool(process_and_store_image, raw, folder)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Rasmni qayta ishlashda xatolik: fayl formati yaroqsiz",
        ) from exc

    return {"url": url, "size_bytes": size_bytes, "format": "webp"}
