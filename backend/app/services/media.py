import io
import os
import re
import uuid
from pathlib import Path
from typing import Tuple

import boto3
from PIL import Image, ImageOps

from app.core.config import settings


def compress_to_webp(raw_bytes: bytes, max_kb: int = settings.MAX_IMAGE_KB) -> bytes:
    """
    Har qanday rasmni (PNG/JPEG/WebP/HEIC) EXIF orientatsiyasini to'g'rilab,
    WebP formatida maksimal `max_kb` (150 KB) gacha siqadi.
    """
    max_bytes = max_kb * 1024
    with Image.open(io.BytesIO(raw_bytes)) as img:
        img = ImageOps.exif_transpose(img)
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGBA" if "A" in img.getbands() else "RGB")

        max_dim = 1280
        if max(img.width, img.height) > max_dim:
            img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

        # Sifatni pasaytirish orqali 150 KB chegarasiga keltiramiz
        for quality in (85, 75, 65, 55, 45, 35):
            buf = io.BytesIO()
            img.save(buf, format="WEBP", quality=quality, method=6)
            data = buf.getvalue()
            if len(data) <= max_bytes:
                return data

        # Agar hali ham katta bo'lsa, o'lchamni kichiklashtiramiz
        current = img.copy()
        for scale in (0.75, 0.55, 0.4):
            w = max(240, int(current.width * scale))
            h = max(240, int(current.height * scale))
            resized = current.resize((w, h), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            resized.save(buf, format="WEBP", quality=45, method=6)
            data = buf.getvalue()
            if len(data) <= max_bytes:
                return data

        return data


def build_public_media_url(key: str) -> str:
    clean_key = key.lstrip("/")
    if settings.CLOUDFRONT_DOMAIN:
        cf = settings.CLOUDFRONT_DOMAIN.strip().rstrip("/")
        if not cf.startswith(("http://", "https://")):
            cf = f"https://{cf}"
        return f"{cf}/{clean_key}"
    if settings.S3_PUBLIC_BASE_URL:
        return f"{settings.S3_PUBLIC_BASE_URL.rstrip('/')}/{clean_key}"
    if settings.S3_ENDPOINT_URL:
        return f"{settings.S3_ENDPOINT_URL.rstrip('/')}/{settings.S3_BUCKET}/{clean_key}"
    return f"https://{settings.S3_BUCKET}.s3.{settings.S3_REGION}.amazonaws.com/{clean_key}"


def is_stored_receipt(url: str) -> bool:
    """Havola biz saqlagan chek rasmimi. Aks holda sotuvchiga begona yoki zararli havola borishi mumkin."""
    prefixes = ["/media/receipts/"]
    if settings.S3_BUCKET:
        prefixes.append(build_public_media_url("receipts/"))
    return any(re.fullmatch(re.escape(prefix) + r"[A-Za-z0-9_-]+\.webp", url) for prefix in prefixes)


def ensure_pixel_limit(raw_bytes: bytes, max_pixels: int) -> None:
    """Kichik fayl ichiga yashirilgan ulkan rasm serverning xotirasini to'ldirib qo'ymasligi uchun."""
    with Image.open(io.BytesIO(raw_bytes)) as img:
        if img.width * img.height > max_pixels:
            raise ValueError("Rasm o'lchami juda katta")


def _upload_to_s3(data: bytes, key: str) -> str:
    client_kwargs: dict = {"region_name": settings.S3_REGION}
    if settings.S3_ENDPOINT_URL:
        client_kwargs["endpoint_url"] = settings.S3_ENDPOINT_URL
    if settings.S3_ACCESS_KEY_ID and settings.S3_SECRET_ACCESS_KEY:
        client_kwargs["aws_access_key_id"] = settings.S3_ACCESS_KEY_ID
        client_kwargs["aws_secret_access_key"] = settings.S3_SECRET_ACCESS_KEY

    s3 = boto3.client("s3", **client_kwargs)
    s3.put_object(
        Bucket=settings.S3_BUCKET,
        Key=key,
        Body=data,
        ContentType="image/webp",
        CacheControl="public, max-age=31536000, immutable",
    )
    return build_public_media_url(key)


def _save_locally(data: bytes, key: str) -> str:
    base_dir = Path(settings.LOCAL_MEDIA_DIR)
    target = base_dir / key
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return f"/media/{key}"


def process_and_store_image(raw_bytes: bytes, folder: str = "uploads") -> Tuple[str, int]:
    """Rasmni WebP <= 150KB qilib siqadi va S3 yoki lokal media papkasiga saqlaydi."""
    compressed = compress_to_webp(raw_bytes)
    safe_folder = folder.strip("/").replace("..", "") or "uploads"
    filename = f"{uuid.uuid4().hex}.webp"
    key = f"{safe_folder}/{filename}"

    if settings.S3_BUCKET:
        url = _upload_to_s3(compressed, key)
    else:
        url = _save_locally(compressed, key)

    return url, len(compressed)
