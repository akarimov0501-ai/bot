from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.shops import _get_shop_with_access
from app.core.security import get_current_user
from app.db.session import get_db
from app.models.core import User
from app.models.shop import Shop
from app.schemas.debts import (
    DebtEntryIn,
    DebtInviteOut,
    DebtorDetailOut,
    DebtorIn,
    DebtSummaryOut,
    OrderDebtIn,
)
from app.services.debt_customers import create_invite, notify_entry, unlink_customer
from app.services.debt_export import send_ledger_export
from app.services.debts import (
    FEATURE_KEY,
    add_entry,
    add_order_debt,
    cancel_entry,
    create_debtor,
    get_debtor_detail,
    get_summary,
    list_ledger_order_ids,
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
    debtor = await create_debtor(db, shop.id, payload)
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
    await update_debtor(db, shop.id, debtor_id, payload)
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
    entry = await add_entry(
        db,
        shop_id=shop.id,
        debtor_id=debtor_id,
        user_id=user.id,
        **payload.model_dump(),
    )
    if entry is not None:
        await notify_entry(db, shop, entry)
    return await get_debtor_detail(db, shop.id, debtor_id)


@router.post("/entries/{entry_id}/cancel", response_model=DebtorDetailOut)
async def cancel_debt_entry(
    entry_id: int,
    shop: Shop = Depends(get_ledger_shop),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    entry, cancelled_now = await cancel_entry(
        db, shop_id=shop.id, entry_id=entry_id, user_id=user.id
    )
    if cancelled_now:
        await notify_entry(db, shop, entry)
    return await get_debtor_detail(db, shop.id, entry.debtor_id)


@router.post("/debtors/{debtor_id}/invite", response_model=DebtInviteOut)
async def invite_debtor(
    debtor_id: int,
    shop: Shop = Depends(get_ledger_shop),
    db: AsyncSession = Depends(get_db),
):
    return DebtInviteOut(url=await create_invite(db, shop.id, debtor_id))


@router.delete("/debtors/{debtor_id}/customer", response_model=DebtorDetailOut)
async def unlink_debtor(
    debtor_id: int,
    shop: Shop = Depends(get_ledger_shop),
    db: AsyncSession = Depends(get_db),
):
    await unlink_customer(db, shop.id, debtor_id)
    return await get_debtor_detail(db, shop.id, debtor_id)


@router.get("/orders", response_model=list[int])
async def list_orders_in_ledger(
    shop: Shop = Depends(get_ledger_shop), db: AsyncSession = Depends(get_db)
):
    return await list_ledger_order_ids(db, shop.id)


@router.post("/orders/{order_id}", response_model=DebtorDetailOut)
async def move_order_to_ledger(
    order_id: int,
    payload: OrderDebtIn,
    shop: Shop = Depends(get_ledger_shop),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    debtor_id, entry = await add_order_debt(
        db, shop_id=shop.id, order_id=order_id, user_id=user.id, due_date=payload.due_date
    )
    if entry is not None:
        await notify_entry(db, shop, entry)
    return await get_debtor_detail(db, shop.id, debtor_id)


@router.post("/export", status_code=status.HTTP_204_NO_CONTENT)
async def export_ledger(
    shop: Shop = Depends(get_ledger_shop),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await send_ledger_export(db, shop, user)
