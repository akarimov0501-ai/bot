from fastapi import HTTPException, Request, status

from app.core.redis import check_rate_limit


def get_client_ip(request: Request) -> str:
    """X-Real-IP ni nginx o'zi yozadi. X-Forwarded-For ning boshini esa mijoz soxtalashtira oladi."""
    header = request.headers.get("X-Real-IP", "").strip()
    return header or (request.client.host if request.client else "unknown")


async def limit_by_ip(request: Request, action: str, limits: tuple[tuple[int, int], ...]) -> None:
    """`limits`: (nechta, necha soniyada). Mobil operatorlarda ko'p odam bitta IP dan chiqadi,
    shuning uchun chegaralar bitta odam uchun kerak bo'lganidan kengroq olinadi."""
    ip = get_client_ip(request)
    for limit, window_seconds in limits:
        try:
            await check_rate_limit(f"{action}:{window_seconds}:{ip}", limit, window_seconds)
        except HTTPException as exc:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Bu tarmoqdan juda ko'p so'rov keldi. Keyinroq qayta urinib ko'ring.",
            ) from exc
