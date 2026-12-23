import re
import uuid
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Optional
from zoneinfo import ZoneInfo

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.config import settings
from app.db.base import utcnow
from app.models.core import User
from app.models.shop import ShopDebtEntry, ShopDebtor, ShopOrder
from app.schemas.debts import DebtEntryOut, DebtorDetailOut, DebtorIn, DebtorOut, DebtSummaryOut, EntryKind
from app.services.features import is_shop_feature_enabled
from app.services.subscription import get_effective_plan

FEATURE_KEY = "debt_ledger"
REMINDERS_KEY = "debt_reminders"
TASHKENT_TZ = ZoneInfo("Asia/Tashkent")
ZERO = Decimal("0.00")


def today_tashkent() -> date:
    return datetime.now(TASHKENT_TZ).date()


def format_som(amount: Decimal) -> str:
    text = f"{amount:,.2f}".replace(",", " ")
    return f"{text.removesuffix('.00')} so'm"


async def reminders_enabled(db: AsyncSession, shop_id: int) -> bool:
    return await is_shop_feature_enabled(db, shop_id, FEATURE_KEY, REMINDERS_KEY)


async def has_extras_plan(db: AsyncSession, shop_id: int) -> bool:
    """Daftarning o'zi bepul; ulash, xabarlar, chegara, buyurtmadan yozish va Excel PRO va sinovda."""
    plan, _ = await get_effective_plan(db, "shop", shop_id)
    return plan in ("trial", "pro")


async def enforce_extras_plan(db: AsyncSession, shop_id: int) -> None:
    if not await has_extras_plan(db, shop_id):
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=f"Bu imkoniyat PRO tarifda ochiladi ({settings.PRO_SHOP_MONTHLY_PRICE:,} so'm/oy)",
        )


async def extras_active(db: AsyncSession, shop_id: int) -> bool:
    return await reminders_enabled(db, shop_id) and await has_extras_plan(db, shop_id)


@dataclass
class DebtState:
    balance: Decimal
    overdue_amount: Decimal
    next_due_date: Optional[date]


def unpaid_debts(entries: Iterable[ShopDebtEntry]) -> list[tuple[ShopDebtEntry, Decimal]]:
    """To'liq yopilmagan nasiyalar va ularning qolgan qismi, muddati yaqinidan boshlab.

    To'lovlar muddati eng yaqin nasiyadan boshlab yopib boriladi, muddatsizlari oxirida.
    """
    active = [e for e in entries if e.cancelled_at is None]
    paid = sum((Decimal(e.amount) for e in active if e.kind == "payment"), ZERO)
    debts = sorted(
        (e for e in active if e.kind == "debt"), key=lambda e: (e.due_date or date.max, e.id)
    )
    result = []
    for entry in debts:
        amount = Decimal(entry.amount)
        covered = min(paid, amount)
        paid -= covered
        if amount > covered:
            result.append((entry, amount - covered))
    return result


def calculate_debt_state(entries: Iterable[ShopDebtEntry], today: date) -> DebtState:
    """Bekor qilinmagan yozuvlardan qoldiqni hisoblaydi."""
    entries = list(entries)
    balance = sum(
        (
            Decimal(e.amount) if e.kind == "debt" else -Decimal(e.amount)
            for e in entries
            if e.cancelled_at is None
        ),
        ZERO,
    )
    dated = [(e.due_date, unpaid) for e, unpaid in unpaid_debts(entries) if e.due_date]
    return DebtState(
        balance=balance,
        overdue_amount=sum((unpaid for due, unpaid in dated if due < today), ZERO),
        next_due_date=dated[0][0] if dated else None,
    )


def normalize_phone(raw: Optional[str]) -> Optional[str]:
    if raw is None or not raw.strip():
        return None
    digits = re.sub(r"\D", "", raw)
    if len(digits) == 9:
        digits = f"998{digits}"
    if not 10 <= len(digits) <= 15:
        raise HTTPException(status_code=400, detail="Telefon raqami noto'g'ri")
    return f"+{digits}"


def _clean_name(raw: str) -> str:
    name = " ".join(raw.split())
    if not name:
        raise HTTPException(status_code=400, detail="Mijoz ismini yozing")
    return name


def _debtor_out(debtor: ShopDebtor, entries: list[ShopDebtEntry]) -> DebtorOut:
    state = calculate_debt_state(entries, today_tashkent())
    return DebtorOut(
        id=debtor.id,
        name=debtor.name,
        phone=debtor.phone,
        balance=state.balance,
        overdue_amount=state.overdue_amount,
        next_due_date=state.next_due_date,
        last_entry_at=max(entries, key=lambda e: e.id).created_at if entries else None,
        credit_limit=debtor.credit_limit,
        telegram_linked=debtor.customer_id is not None,
    )


async def get_summary(db: AsyncSession, shop_id: int) -> DebtSummaryOut:
    debtors = (
        (await db.execute(select(ShopDebtor).where(ShopDebtor.shop_id == shop_id))).scalars().all()
    )
    entries_by_debtor: dict[int, list[ShopDebtEntry]] = defaultdict(list)
    rows = await db.execute(
        select(ShopDebtEntry)
        .join(ShopDebtor, ShopDebtor.id == ShopDebtEntry.debtor_id)
        .where(ShopDebtor.shop_id == shop_id)
    )
    for entry in rows.scalars().all():
        entries_by_debtor[entry.debtor_id].append(entry)

    items = [_debtor_out(d, entries_by_debtor[d.id]) for d in debtors]
    # Avval muddati o'tganlar, keyin eng katta qarzlar
    items.sort(key=lambda d: (-d.overdue_amount, -d.balance, d.name.lower()))
    return DebtSummaryOut(
        total_balance=sum((d.balance for d in items), ZERO),
        overdue_amount=sum((d.overdue_amount for d in items), ZERO),
        active_debtors=sum(1 for d in items if d.balance > 0),
        debtors=items,
    )


async def _get_debtor(
    db: AsyncSession, shop_id: int, debtor_id: int, lock: bool = False
) -> ShopDebtor:
    stmt = select(ShopDebtor).where(ShopDebtor.id == debtor_id, ShopDebtor.shop_id == shop_id)
    if lock:
        stmt = stmt.with_for_update()
    debtor = (await db.execute(stmt)).scalar_one_or_none()
    if debtor is None:
        raise HTTPException(status_code=404, detail="Mijoz topilmadi")
    return debtor


async def get_locked_debtor(db: AsyncSession, shop_id: int, debtor_id: int) -> ShopDebtor:
    return await _get_debtor(db, shop_id, debtor_id, lock=True)


async def _get_entries(db: AsyncSession, debtor_id: int) -> list[ShopDebtEntry]:
    res = await db.execute(select(ShopDebtEntry).where(ShopDebtEntry.debtor_id == debtor_id))
    return list(res.scalars().all())


async def get_debtor_detail(db: AsyncSession, shop_id: int, debtor_id: int) -> DebtorDetailOut:
    debtor = await _get_debtor(db, shop_id, debtor_id)
    author, canceller = aliased(User), aliased(User)
    rows = (
        await db.execute(
            select(ShopDebtEntry, author.full_name, canceller.full_name)
            .outerjoin(author, author.id == ShopDebtEntry.created_by_id)
            .outerjoin(canceller, canceller.id == ShopDebtEntry.cancelled_by_id)
            .where(ShopDebtEntry.debtor_id == debtor.id)
            .order_by(ShopDebtEntry.id.desc())
        )
    ).all()
    return DebtorDetailOut(
        debtor=_debtor_out(debtor, [entry for entry, _, _ in rows]),
        entries=[
            DebtEntryOut(
                id=entry.id,
                kind=entry.kind,
                amount=entry.amount,
                note=entry.note,
                due_date=entry.due_date,
                customer_status=entry.customer_status,
                created_at=entry.created_at,
                created_by=created_by,
                cancelled_at=entry.cancelled_at,
                cancelled_by=cancelled_by,
            )
            for entry, created_by, cancelled_by in rows
        ],
    )


async def _commit_debtor(db: AsyncSession) -> None:
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(
            status_code=409, detail="Bu telefon raqamli mijoz daftarda bor"
        ) from exc


async def create_debtor(
    db: AsyncSession,
    shop_id: int,
    name: str,
    phone: Optional[str],
    credit_limit: Optional[Decimal] = None,
) -> ShopDebtor:
    if credit_limit is not None:
        await enforce_extras_plan(db, shop_id)
    debtor = ShopDebtor(
        shop_id=shop_id,
        name=_clean_name(name),
        phone=normalize_phone(phone),
        credit_limit=credit_limit,
    )
    db.add(debtor)
    await _commit_debtor(db)
    return debtor


async def update_debtor(db: AsyncSession, shop_id: int, debtor_id: int, payload: DebtorIn) -> None:
    debtor = await _get_debtor(db, shop_id, debtor_id)
    debtor.name = _clean_name(payload.name)
    debtor.phone = normalize_phone(payload.phone)
    if "credit_limit" in payload.model_fields_set and payload.credit_limit != debtor.credit_limit:
        # Chegarani olib tashlash PRO tugaganda ham mumkin
        if payload.credit_limit is not None:
            await enforce_extras_plan(db, shop_id)
        debtor.credit_limit = payload.credit_limit
    await _commit_debtor(db)


async def add_entry(
    db: AsyncSession,
    *,
    shop_id: int,
    debtor_id: int,
    user_id: int,
    kind: EntryKind,
    amount: Decimal,
    note: Optional[str],
    due_date: Optional[date],
    request_id: str,
    order_id: Optional[int] = None,
) -> Optional[ShopDebtEntry]:
    """Yangi yozuvni qaytaradi; shu `request_id` avval yozilgan bo'lsa, `None`."""
    # Mijoz qatori qulflanadi: bir vaqtdagi ikki to'lov qoldiqdan oshib ketmaydi
    debtor = await _get_debtor(db, shop_id, debtor_id, lock=True)
    entries = await _get_entries(db, debtor.id)
    if any(e.request_id == request_id for e in entries):
        return None

    balance = calculate_debt_state(entries, today_tashkent()).balance
    if kind == "payment":
        due_date = None
        if amount > balance:
            raise HTTPException(
                status_code=400,
                detail=f"To'lov qarzdan katta: qoldiq {format_som(balance)}",
            )
    elif due_date is not None and due_date < today_tashkent():
        raise HTTPException(status_code=400, detail="Qaytarish muddati o'tgan sana bo'lmasligi kerak")
    elif (
        debtor.credit_limit is not None
        and balance + amount > debtor.credit_limit
        and await extras_active(db, shop_id)
    ):
        raise HTTPException(
            status_code=400,
            detail=(
                f"{debtor.name}: nasiya chegarasidan oshadi. Chegara {format_som(debtor.credit_limit)}, "
                f"hozirgi qoldiq {format_som(balance)}"
            ),
        )

    entry = ShopDebtEntry(
        debtor_id=debtor.id,
        kind=kind,
        amount=amount,
        note=(note or "").strip() or None,
        due_date=due_date,
        request_id=request_id,
        order_id=order_id,
        created_by_id=user_id,
    )
    db.add(entry)
    await db.commit()
    return entry


async def get_order_ids_in_ledger(db: AsyncSession, shop_id: int) -> list[int]:
    rows = await db.execute(
        select(ShopDebtEntry.order_id)
        .join(ShopDebtor, ShopDebtor.id == ShopDebtEntry.debtor_id)
        .where(
            ShopDebtor.shop_id == shop_id,
            ShopDebtEntry.order_id.is_not(None),
            ShopDebtEntry.cancelled_at.is_(None),
        )
    )
    return list(rows.scalars().all())


async def _find_order_debtor(
    db: AsyncSession, shop_id: int, customer_id: Optional[int], phone: Optional[str]
) -> Optional[ShopDebtor]:
    """Avval Telegrami ulangan mijoz, keyin telefoni bir xil mijoz."""
    for column, value in ((ShopDebtor.customer_id, customer_id), (ShopDebtor.phone, phone)):
        if value is None:
            continue
        rows = await db.execute(
            select(ShopDebtor)
            .where(ShopDebtor.shop_id == shop_id, column == value)
            .order_by(ShopDebtor.id)
        )
        debtor = rows.scalars().first()
        if debtor is not None:
            return debtor
    return None


async def add_entry_from_order(
    db: AsyncSession, *, shop_id: int, order_id: int, user_id: int, due_date: Optional[date]
) -> ShopDebtEntry:
    # Buyurtma qatori qulflanadi: tugma ikki marta bosilsa ham bitta nasiya yoziladi
    order = (
        await db.execute(
            select(ShopOrder)
            .where(ShopOrder.id == order_id, ShopOrder.shop_id == shop_id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if order is None:
        raise HTTPException(status_code=404, detail="Buyurtma topilmadi")
    if order.status != "completed":
        raise HTTPException(status_code=400, detail="Faqat yakunlangan buyurtma nasiyaga yoziladi")
    if order.id in await get_order_ids_in_ledger(db, shop_id):
        raise HTTPException(status_code=409, detail="Bu buyurtma nasiya daftariga yozilgan")
    # Daftar butun so'mda yuritiladi, foizli chegirmada esa tiyin chiqishi mumkin
    amount = Decimal(order.total_amount).quantize(Decimal(1), rounding=ROUND_HALF_UP)
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Buyurtma summasi nolga teng")

    try:
        phone = normalize_phone(order.customer_phone)
    except HTTPException:
        phone = None
    debtor = await _find_order_debtor(db, shop_id, order.customer_id, phone)
    if debtor is None:
        name = " ".join(order.customer_name.split())[:128] or "Mijoz"
        debtor = ShopDebtor(shop_id=shop_id, name=name, phone=phone)
        db.add(debtor)
        try:
            await db.flush()
        except IntegrityError as exc:
            await db.rollback()
            raise HTTPException(
                status_code=409, detail="Bu mijoz hozirgina qo'shildi, qayta urinib ko'ring"
            ) from exc

    entry = await add_entry(
        db,
        shop_id=shop_id,
        debtor_id=debtor.id,
        user_id=user_id,
        kind="debt",
        amount=amount,
        note=f"Buyurtma #{order.order_number}",
        due_date=due_date,
        request_id=uuid.uuid4().hex,
        order_id=order.id,
    )
    assert entry is not None  # request_id har safar yangi
    return entry


async def cancel_entry(
    db: AsyncSession, *, shop_id: int, entry_id: int, user_id: int
) -> tuple[ShopDebtEntry, bool]:
    """Yozuvni bekor qiladi. Ikkinchi qiymat: aynan shu chaqiruvda bekor qilindimi."""
    debtor_id = (
        await db.execute(select(ShopDebtEntry.debtor_id).where(ShopDebtEntry.id == entry_id))
    ).scalar_one_or_none()
    if debtor_id is None:
        raise HTTPException(status_code=404, detail="Yozuv topilmadi")
    await _get_debtor(db, shop_id, debtor_id, lock=True)
    entries = await _get_entries(db, debtor_id)
    entry = next(e for e in entries if e.id == entry_id)
    if entry.cancelled_at is not None:
        return entry, False

    entry.cancelled_at = utcnow()
    entry.cancelled_by_id = user_id
    if calculate_debt_state(entries, today_tashkent()).balance < 0:
        await db.rollback()
        raise HTTPException(
            status_code=400,
            detail="Bu nasiya bo'yicha to'lov qilingan. Avval to'lovni bekor qiling",
        )
    await db.commit()
    return entry, True
