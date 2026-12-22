from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.shops import _get_shop_with_access
from app.core.security import get_current_user
from app.db.session import get_db
from app.models.core import User
from app.models.shop import Shop
from app.schemas.debts import DebtEntryIn, DebtorDetailOut, DebtorIn, DebtSummaryOut
from app.services.debts import (
    FEATURE_KEY,
    add_entry,
    cancel_entry,
    create_debtor,
    get_debtor_detail,
    get_summary,
    update_debtor,
)
from app.services.features import require_feature

router = APIRouter(
    prefix="/shops/{slug}/debts",
    tags=["Nasiya daftari"],
    dependencies=[Depends(require_feature(FEATURE_KEY))],
)


async def get_ledger_shop(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Shop:
    shop, _ = await _get_shop_with_access(db, slug, user, allowed_roles=("owner", "manager"))
    return shop


@router.get("", response_model=DebtSummaryOut)
async def list_debts(shop: Shop = Depends(get_ledger_shop), db: AsyncSession = Depends(get_db)):
    return await get_summary(db, shop.id)


@router.post("/debtors", response_model=DebtorDetailOut, status_code=status.HTTP_201_CREATED)
async def add_debtor(
    payload: DebtorIn,
    shop: Shop = Depends(get_ledger_shop),
    db: AsyncSession = Depends(get_db),
):
    debtor = await create_debtor(db, shop.id, payload.name, payload.phone)
    return await get_debtor_detail(db, shop.id, debtor.id)


@router.get("/debtors/{debtor_id}", response_model=DebtorDetailOut)
async def get_debtor(
    debtor_id: int,
    shop: Shop = Depends(get_ledger_shop),
    db: AsyncSession = Depends(get_db),
):
    return await get_debtor_detail(db, shop.id, debtor_id)


@router.put("/debtors/{debtor_id}", response_model=DebtorDetailOut)
async def edit_debtor(
    debtor_id: int,
    payload: DebtorIn,
    shop: Shop = Depends(get_ledger_shop),
    db: AsyncSession = Depends(get_db),
):
    await update_debtor(db, shop.id, debtor_id, payload.name, payload.phone)
    return await get_debtor_detail(db, shop.id, debtor_id)


@router.post(
    "/debtors/{debtor_id}/entries",
    response_model=DebtorDetailOut,
    status_code=status.HTTP_201_CREATED,
)
async def add_debt_entry(
    debtor_id: int,
    payload: DebtEntryIn,
    shop: Shop = Depends(get_ledger_shop),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await add_entry(
        db,
        shop_id=shop.id,
        debtor_id=debtor_id,
        user_id=user.id,
        **payload.model_dump(),
    )
    return await get_debtor_detail(db, shop.id, debtor_id)


@router.post("/entries/{entry_id}/cancel", response_model=DebtorDetailOut)
async def cancel_debt_entry(
    entry_id: int,
    shop: Shop = Depends(get_ledger_shop),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    debtor_id = await cancel_entry(db, shop_id=shop.id, entry_id=entry_id, user_id=user.id)
    return await get_debtor_detail(db, shop.id, debtor_id)
