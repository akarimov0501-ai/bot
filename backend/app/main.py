from contextlib import asynccontextmanager
import logging
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exception_handlers import http_exception_handler
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.api.v1.domains import internal_router
from app.api.v1.router import api_router
from app.bot.setup_webhook import register_main_webhook
from app.bot.webhook import router as webhook_router
from app.core.config import settings
from app.core.redis import get_redis
from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine
import app.models  # noqa: F401

logger = logging.getLogger(__name__)

# httpx INFO darajada to'liq URL yozadi, Telegram URL'ida esa bot tokeni bor
logging.getLogger("httpx").setLevel(logging.WARNING)


def _init_sentry() -> None:
    if not settings.SENTRY_DSN:
        return
    try:
        import sentry_sdk
        from sentry_sdk.integrations.fastapi import FastApiIntegration

        sentry_sdk.init(
            dsn=settings.SENTRY_DSN,
            environment=settings.ENV,
            traces_sample_rate=settings.SENTRY_TRACES_SAMPLE_RATE,
            integrations=[FastApiIntegration()],
        )
        logger.info("Sentry monitoring ishga tushdi (env=%s)", settings.ENV)
    except Exception as exc:
        logger.warning("Sentry ishga tushirishda xatolik: %s", exc)


_init_sentry()


@asynccontextmanager
async def lifespan(_: FastAPI):
    Path(settings.LOCAL_MEDIA_DIR).mkdir(parents=True, exist_ok=True)
    # Dev/SQLite uchun jadvallar avtomatik yaratiladi; PostgreSQL'da Alembic migratsiyasi ishlaydi
    if settings.DATABASE_URL.startswith("sqlite"):
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
    if settings.ENV == "production":
        try:
            redis_client = await get_redis()
            should_setup = True
            if redis_client is not None:
                should_setup = bool(await redis_client.set("webhook:auto_init", "1", nx=True, ex=60))
            if should_setup:
                await register_main_webhook()
        except Exception as exc:
            logger.warning("Startup webhook sozlashda xatolik: %s", exc)
    yield
    await engine.dispose()


# PostgreSQL matnda \u0000 belgisini saqlay olmaydi: 22021 — oddiy matn, 22P05 — JSONB ichida
_BAD_TEXT_SQLSTATES = {"22021", "22P05"}


async def _handle_db_error(request: Request, exc: DBAPIError):
    if getattr(exc.orig, "sqlstate", None) not in _BAD_TEXT_SQLSTATES:
        raise exc
    return await http_exception_handler(
        request,
        HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Matnda saqlab bo'lmaydigan belgi bor. Uni o'chirib, qayta urinib ko'ring",
        ),
    )


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.APP_NAME,
        version="0.1.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.add_exception_handler(DBAPIError, _handle_db_error)

    app.include_router(api_router, prefix=settings.API_V1_PREFIX)
    app.include_router(webhook_router)
    app.include_router(internal_router)

    media_path = Path(settings.LOCAL_MEDIA_DIR)
    media_path.mkdir(parents=True, exist_ok=True)
    app.mount("/media", StaticFiles(directory=str(media_path)), name="media")

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/health/ready")
    async def health_ready() -> dict[str, str]:
        try:
            async with AsyncSessionLocal() as db:
                await db.execute(text("SELECT 1"))
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Ma'lumotlar bazasi tayyor emas",
            ) from exc

        redis_client = await get_redis()
        redis_status = "ok" if redis_client is not None else "fallback"
        return {"status": "ready", "database": "ok", "redis": redis_status}

    return app


app = create_app()
