from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_optional_user
from app.db.session import get_db
from app.models.core import User
from app.services.features import get_enabled_features

router = APIRouter(tags=["Funksiyalar"])


@router.get("/features", response_model=list[str])
async def list_enabled_features(
    user: Optional[User] = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
):
    """Joriy foydalanuvchi uchun yoqilgan funksiyalar kalitlari."""
    return await get_enabled_features(db, user.telegram_id if user else None)
