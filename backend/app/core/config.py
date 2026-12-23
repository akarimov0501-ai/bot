from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Ecotizim SuperBot API"
    ENV: str = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"

    DATABASE_URL: str = "sqlite+aiosqlite:///./ecotizim.db"
    REDIS_URL: str = "redis://localhost:6379/0"

    BOT_TOKEN: str = "123456:DEV_BOT_TOKEN"
    BOT_USERNAME: str = "EcotizimSuperBot"
    MINI_APP_SHORT_NAME: str = "app"
    WEBHOOK_BASE_URL: str = "https://example.com"
    WEBHOOK_SECRET: str = "dev-webhook-secret"
    ADMIN_TELEGRAM_IDS: str = ""
    INIT_DATA_MAX_AGE_SECONDS: int = 86400
    ALLOW_DEV_AUTH: bool = True

    FERNET_KEY: str = ""

    # Sotuvchi domeni yo'naltiriladigan IP (vergul bilan bir nechta). Bo'sh bo'lsa,
    # WEBHOOK_BASE_URL domenining A yozuvidan olinadi
    CUSTOM_DOMAIN_IPS: str = ""
    # Sotuvchi domenidagi sahifa uchun index.html shu yerdan olinadi (Docker ichki manzili)
    FRONTEND_URL: str = "http://frontend"

    S3_BUCKET: str = ""
    S3_REGION: str = "eu-north-1"
    S3_ENDPOINT_URL: str = ""
    S3_ACCESS_KEY_ID: str = ""
    S3_SECRET_ACCESS_KEY: str = ""
    S3_PUBLIC_BASE_URL: str = ""
    CLOUDFRONT_DOMAIN: str = ""
    LOCAL_MEDIA_DIR: str = "./media"
    MAX_IMAGE_KB: int = 150

    SENTRY_DSN: str = ""
    SENTRY_TRACES_SAMPLE_RATE: float = 0.1

    SHOP_JOIN_FEE: int = 15000
    PRO_SHOP_MONTHLY_PRICE: int = 40000
    PRO_ERP_MONTHLY_PRICE: int = 99000
    SHOP_TRIAL_DAYS: int = 7
    ERP_TRIAL_DAYS: int = 30
    SHOP_FREE_PRODUCT_LIMIT: int = 10
    FREE_CUSTOM_BOT_LIMIT: int = 1
    PRO_CUSTOM_BOT_LIMIT: int = 5
    FREE_BROADCAST_WEEKLY_LIMIT: int = 3
    ERP_FREE_WORKER_LIMIT: int = 5
    CUSTOM_BOT_GRACE_DAYS: int = 3

    CLICK_MERCHANT_ID: str = ""
    CLICK_SERVICE_ID: str = ""
    CLICK_SECRET_KEY: str = ""
    PAYME_MERCHANT_ID: str = ""
    PAYME_KEY: str = ""

    # Platform egasi QR / P2P orqali balans to'ldirish (Click QR, Paynet QR, Karta)
    TOPUP_CLICK_QR_URL: str = ""
    TOPUP_CLICK_PAY_URL: str = ""
    TOPUP_PAYNET_QR_URL: str = ""
    TOPUP_PAYNET_PAY_URL: str = ""
    TOPUP_CARD_NUMBER: str = ""
    TOPUP_CARD_HOLDER: str = ""
    TOPUP_ADMIN_CONTACT: str = ""

    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "https://web.telegram.org",
    ]

    @property
    def admin_telegram_ids(self) -> set[int]:
        ids: set[int] = set()
        for part in self.ADMIN_TELEGRAM_IDS.split(","):
            raw = part.strip()
            if not raw:
                continue
            try:
                ids.add(int(raw))
            except ValueError:
                continue
        return ids


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
