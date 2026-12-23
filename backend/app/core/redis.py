import logging
import time
from collections import defaultdict
from typing import Optional

from fastapi import HTTPException, status
from redis.asyncio import Redis

from app.core.config import settings

logger = logging.getLogger(__name__)

_redis_client: Optional[Redis] = None
_redis_failed_until: float = 0.0
_memory_buckets: dict[str, list[float]] = defaultdict(list)


async def get_redis() -> Optional[Redis]:
    global _redis_client, _redis_failed_until
    now = time.monotonic()
    if now < _redis_failed_until:
        return None
    if _redis_client is None:
        _redis_client = Redis.from_url(settings.REDIS_URL, decode_responses=True)
    try:
        await _redis_client.ping()
        return _redis_client
    except Exception:
        _redis_failed_until = now + 30.0
        _redis_client = None
        return None


# Redis bo'lmagan muhit/testlar uchun takroriy xabar yubormaslik to'plami
_memory_marks: set[str] = set()


async def mark_once(key: str, ttl_seconds: int = 7 * 86400) -> bool:
    """Kalit birinchi marta belgilansa True, avval belgilangan bo'lsa False."""
    redis_client = await get_redis()
    if redis_client is not None:
        try:
            return bool(await redis_client.set(key, "1", ex=ttl_seconds, nx=True))
        except Exception as exc:
            logger.warning("Redis dedup xatosi: %s", exc)
    if key in _memory_marks:
        return False
    _memory_marks.add(key)
    return True


def reset_memory_marks() -> None:
    _memory_marks.clear()


async def check_rate_limit(key: str, limit: int, window_seconds: int) -> None:
    """
    Redis asosidagi rate limiter. Redis mavjud bo'lmasa (masalan testlarda),
    xotira ichidagi (in-memory) sliding window'ga tushadi.
    """
    redis_client = await get_redis()
    if redis_client is not None:
        full_key = f"rl:{key}"
        count = await redis_client.incr(full_key)
        if count == 1:
            await redis_client.expire(full_key, window_seconds)
        if count > limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Juda ko'p so'rov yuborildi. {window_seconds} soniyadan so'ng qayta urinib ko'ring.",
            )
        return

    now = time.monotonic()
    cutoff = now - window_seconds
    bucket = [t for t in _memory_buckets[key] if t > cutoff]
    if len(bucket) >= limit:
        _memory_buckets[key] = bucket
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Juda ko'p so'rov yuborildi. {window_seconds} soniyadan so'ng qayta urinib ko'ring.",
        )
    bucket.append(now)
    _memory_buckets[key] = bucket


def reset_memory_rate_limits() -> None:
    _memory_buckets.clear()
