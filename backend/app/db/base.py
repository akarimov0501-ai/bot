from datetime import datetime, timezone

from sqlalchemy import JSON, BigInteger, Integer
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


# PostgreSQL'da JSONB, SQLite'da JSON ishlatish uchun moslashtirilgan tur
JSONBType = JSON().with_variant(JSONB(), "postgresql")

# SQLite autoincrement faqat INTEGER PRIMARY KEY bilan ishlagani uchun PK variant
PKBigInt = BigInteger().with_variant(Integer(), "sqlite")


class Base(DeclarativeBase):
    pass
