from fastapi import APIRouter, Depends, HTTPException, status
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
    LedgerOrdersOut,
    OrderDebtIn,
)
from app.services.debt_customers import create_invite_link, notify_customer, unlink_customer
from app.services.debt_export import send_ledger_xlsx
from app.services.debts import (
    FEATURE_KEY,
    REMINDERS_KEY,
    add_entry,
    add_entry_from_order,
    cancel_entry,
    create_debtor,
    enforce_extras_plan,
    get_debtor_detail,
    get_order_ids_in_ledger,
    get_summary,
    has_extras_plan,
    update_debtor,
)
from app.services.features import require_feature

router = APIRouter(
    prefix="/shops/{slug}/debts",
    tags=["Nasiya daftari"],
    dependencies=[Depends(require_feature(FEATURE_KEY))],
)
# 2-bosqich endpointlari
reminders_only = [Depends(require_feature(REMINDERS_KEY))]


async def get_ledger_shop(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Shop:
    shop, _ = await _get_shop_with_access(db, slug, user, allowed_roles=("owner", "manager"))
    return shop


async def get_pro_ledger_shop(
    shop: Shop = Depends(get_ledger_shop), db: AsyncSession = Depends(get_db)
) -> Shop:
    await enforce_extras_plan(db, shop.id)
    return shop


@router.get("", response_model=DebtSummaryOut)
async def list_debts(shop: Shop = Depends(get_ledger_shop), db: AsyncSession = Depends(get_db)):
    summary = await get_summary(db, shop.id)
    summary.pro_active = await has_extras_plan(db, shop.id)
    return summary


@router.post("/debtors", response_model=DebtorDetailOut, status_code=status.HTTP_201_CREATED)
async def add_debtor(
    payload: DebtorIn,
    shop: Shop = Depends(get_ledger_shop),
    db: AsyncSession = Depends(get_db),
):
    debtor = await create_debtor(
        db, shop.id, payload.name, payload.phone, payload.credit_limit
    )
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
    await notify_customer(db, shop, entry)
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
        await notify_customer(db, shop, entry, cancelled=True)
    return await get_debtor_detail(db, shop.id, entry.debtor_id)


@router.post(
    "/debtors/{debtor_id}/invite", response_model=DebtInviteOut, dependencies=reminders_only
)
async def invite_debtor(
    debtor_id: int,
    shop: Shop = Depends(get_pro_ledger_shop),
    db: AsyncSession = Depends(get_db),
):
    """Mijoz o'z qarzini Telegramda ko'rishi uchun bir martalik havola."""
    return DebtInviteOut(link=await create_invite_link(db, shop.id, debtor_id))


@router.delete(
    "/debtors/{debtor_id}/telegram", response_model=DebtorDetailOut, dependencies=reminders_only
)
async def unlink_debtor(
    debtor_id: int,
    shop: Shop = Depends(get_ledger_shop),
    db: AsyncSession = Depends(get_db),
):
    await unlink_customer(db, shop.id, debtor_id)
    return await get_debtor_detail(db, shop.id, debtor_id)


@router.get("/orders", response_model=LedgerOrdersOut, dependencies=reminders_only)
async def list_orders_in_ledger(
    shop: Shop = Depends(get_ledger_shop), db: AsyncSession = Depends(get_db)
):
    """Nasiyaga o'tkazilgan buyurtmalar va yangisini o'tkazish mumkinligi."""
    return LedgerOrdersOut(
        order_ids=await get_order_ids_in_ledger(db, shop.id),
        can_add=await has_extras_plan(db, shop.id),
    )


@router.post(
    "/orders/{order_id}",
    response_model=DebtorDetailOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=reminders_only,
)
async def add_order_to_ledger(
    order_id: int,
    payload: OrderDebtIn,
    shop: Shop = Depends(get_pro_ledger_shop),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    entry = await add_entry_from_order(
        db, shop_id=shop.id, order_id=order_id, user_id=user.id, due_date=payload.due_date
    )
    await notify_customer(db, shop, entry)
    return await get_debtor_detail(db, shop.id, entry.debtor_id)


@router.post("/export", status_code=status.HTTP_204_NO_CONTENT, dependencies=reminders_only)
async def export_ledger(
    shop: Shop = Depends(get_pro_ledger_shop),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Excel faylni foydalanuvchining bot bilan chatiga yuboradi."""
    if not await send_ledger_xlsx(db, shop, user):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Faylni yuborib bo'lmadi. Botda /start bosing va qayta urinib ko'ring",
        )
