from datetime import datetime, time, timedelta, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.db.base import utcnow
from app.db.session import get_db
from app.models.core import User
from app.models.erp import (
    Advance,
    Company,
    CompanyMember,
    ModelsCatalog,
    ProductionStage,
    WarehouseItem,
    WorkLog,
)
from app.schemas.erp import (
    AdvanceCreateIn,
    AdvanceOut,
    CompanyCreateIn,
    CompanyOut,
    ErpDashboardOut,
    MemberCreateIn,
    MemberOut,
    ModelCatalogCreateIn,
    ModelCatalogOut,
    StageCreateIn,
    StageOut,
    WarehouseItemIn,
    WarehouseItemOut,
    WorkLogCreateIn,
    WorkLogOut,
    WorkLogUpdateIn,
)
from app.services.erp_audit import INDUSTRY_TEMPLATES, send_live_worklog_audit
from app.services.subscription import (
    create_initial_trial,
    enforce_erp_worker_limit,
    get_effective_plan,
)

router = APIRouter(prefix="/erp", tags=["Modul B: Sex va Ishlab Chiqarish ERP"])
TASHKENT_TZ = ZoneInfo("Asia/Tashkent")


async def _get_company_and_member(
    db: AsyncSession, company_id: int, user: User
) -> tuple[Company, CompanyMember]:
    comp_res = await db.execute(select(Company).where(Company.id == company_id))
    company = comp_res.scalar_one_or_none()
    if company is None:
        raise HTTPException(status_code=404, detail="Korxona topilmadi")

    mem_res = await db.execute(
        select(CompanyMember).where(
            CompanyMember.company_id == company_id,
            CompanyMember.is_active.is_(True),
            or_(
                CompanyMember.user_id == user.id,
                CompanyMember.telegram_id == user.telegram_id,
            ),
        )
    )
    member = mem_res.scalar_one_or_none()
    if member is None:
        if company.owner_id == user.id:
            member = CompanyMember(
                company_id=company.id,
                user_id=user.id,
                telegram_id=user.telegram_id,
                full_name=user.full_name,
                phone=user.phone,
                role="owner",
            )
            db.add(member)
            await db.commit()
            await db.refresh(member)
        else:
            raise HTTPException(status_code=403, detail="Siz bu korxona a'zosi emassiz")

    if member.user_id is None:
        member.user_id = user.id
        await db.commit()

    return company, member


@router.get("/templates")
async def get_templates() -> dict[str, list[dict]]:
    return INDUSTRY_TEMPLATES


@router.get("/companies", response_model=list[CompanyOut])
async def list_my_companies(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    member_company_ids = select(CompanyMember.company_id).where(
        CompanyMember.is_active.is_(True),
        or_(
            CompanyMember.user_id == user.id,
            CompanyMember.telegram_id == user.telegram_id,
        ),
    )
    res = await db.execute(
        select(Company)
        .where(or_(Company.owner_id == user.id, Company.id.in_(member_company_ids)))
        .order_by(Company.created_at.desc())
    )
    return list(res.scalars().all())


@router.post("/companies", response_model=CompanyOut, status_code=status.HTTP_201_CREATED)
async def create_company(
    payload: CompanyCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    company = Company(
        owner_id=user.id,
        name=payload.name.strip(),
        industry_type=payload.industry_type,
        channel_id=payload.channel_id,
        daily_report_hour=payload.daily_report_hour,
    )
    db.add(company)
    await db.flush()

    owner_member = CompanyMember(
        company_id=company.id,
        user_id=user.id,
        telegram_id=user.telegram_id,
        full_name=user.full_name,
        phone=user.phone,
        role="owner",
    )
    db.add(owner_member)

    for st in INDUSTRY_TEMPLATES.get(payload.industry_type, INDUSTRY_TEMPLATES["erkin"]):
        db.add(
            ProductionStage(
                company_id=company.id,
                name=st["name"],
                sort_order=st["sort_order"],
                rate_per_unit=Decimal(str(st["rate_per_unit"])),
            )
        )

    await create_initial_trial(db, user.id, "erp", company.id)
    await db.commit()
    await db.refresh(company)
    return company


@router.get("/companies/{company_id}/dashboard", response_model=ErpDashboardOut)
async def get_dashboard(
    company_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    company, member = await _get_company_and_member(db, company_id, user)
    plan, _ = await get_effective_plan(db, "erp", company.id)

    now_tashkent = datetime.now(TASHKENT_TZ)
    start_utc = datetime.combine(now_tashkent.date(), time.min, tzinfo=TASHKENT_TZ).astimezone(
        timezone.utc
    )

    logs_res = await db.execute(
        select(WorkLog).where(WorkLog.company_id == company.id, WorkLog.created_at >= start_utc)
    )
    logs = list(logs_res.scalars().all())

    low_res = await db.execute(
        select(WarehouseItem).where(
            WarehouseItem.company_id == company.id,
            WarehouseItem.quantity <= WarehouseItem.min_threshold,
        )
    )
    low_count = len(low_res.scalars().all())

    if member.role == "usta":
        my_logs = [l for l in logs if l.member_id == member.id]
        my_all_logs_res = await db.execute(
            select(WorkLog).where(WorkLog.company_id == company.id, WorkLog.member_id == member.id)
        )
        my_earnings = sum(
            (Decimal(l.total_pay) for l in my_all_logs_res.scalars().all()), Decimal("0.00")
        )
        my_adv_res = await db.execute(
            select(Advance).where(Advance.company_id == company.id, Advance.member_id == member.id)
        )
        my_advances = sum(
            (Decimal(a.amount) for a in my_adv_res.scalars().all()), Decimal("0.00")
        )
        return ErpDashboardOut(
            company=CompanyOut.model_validate(company),
            role=member.role,
            effective_plan=plan,
            today_quantity=sum(l.quantity for l in my_logs),
            my_earnings=my_earnings,
            my_advances=my_advances,
            low_stock_count=0,
        )

    today_qty = sum(l.quantity for l in logs)

    if member.role == "brigadir":
        # Brigadir/Omborchi uchun pul raqamlari yashirin!
        return ErpDashboardOut(
            company=CompanyOut.model_validate(company),
            role=member.role,
            effective_plan=plan,
            today_quantity=today_qty,
            low_stock_count=low_count,
        )

    # Xo'jayin (owner) — to'liq moliyaviy raqamlar + sof foyda
    today_payroll = sum((Decimal(l.total_pay) for l in logs), Decimal("0.00"))
    adv_res = await db.execute(
        select(Advance).where(Advance.company_id == company.id, Advance.created_at >= start_utc)
    )
    today_advances = sum((Decimal(a.amount) for a in adv_res.scalars().all()), Decimal("0.00"))

    models_res = await db.execute(select(ModelsCatalog).where(ModelsCatalog.company_id == company.id))
    model_map = {m.id: m for m in models_res.scalars().all()}
    est_profit = Decimal("0.00")
    for l in logs:
        if l.model_id and l.model_id in model_map:
            m = model_map[l.model_id]
            est_profit += (Decimal(m.sale_price) - Decimal(m.cost_price)) * l.quantity
    est_profit -= today_payroll

    return ErpDashboardOut(
        company=CompanyOut.model_validate(company),
        role=member.role,
        effective_plan=plan,
        today_quantity=today_qty,
        today_payroll=today_payroll,
        today_advances=today_advances,
        today_estimated_profit=est_profit,
        low_stock_count=low_count,
    )


@router.get("/companies/{company_id}/members", response_model=list[MemberOut])
async def list_members(
    company_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, member = await _get_company_and_member(db, company_id, user)
    if member.role == "usta":
        return [member]
    res = await db.execute(
        select(CompanyMember).where(
            CompanyMember.company_id == company_id, CompanyMember.is_active.is_(True)
        )
    )
    return list(res.scalars().all())


@router.post(
    "/companies/{company_id}/members",
    response_model=MemberOut,
    status_code=status.HTTP_201_CREATED,
)
async def add_member(
    company_id: int,
    payload: MemberCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, actor = await _get_company_and_member(db, company_id, user)
    if actor.role not in ("owner", "brigadir"):
        raise HTTPException(status_code=403, detail="Ishchi qo'shishga ruxsat yo'q")

    await enforce_erp_worker_limit(db, company_id)

    linked_user_id = None
    if payload.telegram_id:
        u_res = await db.execute(select(User).where(User.telegram_id == payload.telegram_id))
        u = u_res.scalar_one_or_none()
        if u:
            linked_user_id = u.id

    new_member = CompanyMember(
        company_id=company_id,
        user_id=linked_user_id,
        telegram_id=payload.telegram_id,
        full_name=payload.full_name.strip(),
        phone=payload.phone,
        role=payload.role if actor.role == "owner" else "usta",
    )
    db.add(new_member)
    await db.commit()
    await db.refresh(new_member)
    return new_member


@router.get("/companies/{company_id}/stages", response_model=list[StageOut])
async def list_stages(
    company_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, member = await _get_company_and_member(db, company_id, user)
    res = await db.execute(
        select(ProductionStage)
        .where(ProductionStage.company_id == company_id, ProductionStage.is_active.is_(True))
        .order_by(ProductionStage.sort_order)
    )
    stages = list(res.scalars().all())
    if member.role == "brigadir":
        for s in stages:
            s.rate_per_unit = Decimal("0.00")
    return stages


@router.post(
    "/companies/{company_id}/stages",
    response_model=StageOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_stage(
    company_id: int,
    payload: StageCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, actor = await _get_company_and_member(db, company_id, user)
    if actor.role != "owner":
        raise HTTPException(status_code=403, detail="Faqat xo'jayin bosqich qo'sha oladi")
    stage = ProductionStage(
        company_id=company_id,
        name=payload.name.strip(),
        sort_order=payload.sort_order,
        rate_per_unit=payload.rate_per_unit,
    )
    db.add(stage)
    await db.commit()
    await db.refresh(stage)
    return stage


@router.get("/companies/{company_id}/models", response_model=list[ModelCatalogOut])
async def list_models(
    company_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, member = await _get_company_and_member(db, company_id, user)
    res = await db.execute(
        select(ModelsCatalog).where(
            ModelsCatalog.company_id == company_id, ModelsCatalog.is_active.is_(True)
        )
    )
    models = list(res.scalars().all())
    if member.role != "owner":
        for m in models:
            m.sale_price = Decimal("0.00")
            m.cost_price = Decimal("0.00")
    return models


@router.post(
    "/companies/{company_id}/models",
    response_model=ModelCatalogOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_model(
    company_id: int,
    payload: ModelCatalogCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, actor = await _get_company_and_member(db, company_id, user)
    if actor.role != "owner":
        raise HTTPException(status_code=403, detail="Faqat xo'jayin model qo'sha oladi")
    model = ModelsCatalog(
        company_id=company_id,
        name=payload.name.strip(),
        sku=payload.sku,
        sale_price=payload.sale_price,
        cost_price=payload.cost_price,
        image_url=payload.image_url,
    )
    db.add(model)
    await db.commit()
    await db.refresh(model)
    return model


def _project_work_log(log: WorkLog, role: str) -> WorkLogOut:
    out = WorkLogOut.model_validate(log)
    if role == "brigadir":
        out.unit_rate = None
        out.total_pay = None
    return out


@router.get("/companies/{company_id}/work-logs", response_model=list[WorkLogOut])
async def list_work_logs(
    company_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, member = await _get_company_and_member(db, company_id, user)
    stmt = select(WorkLog).where(WorkLog.company_id == company_id)
    if member.role == "usta":
        stmt = stmt.where(WorkLog.member_id == member.id)
    stmt = stmt.order_by(WorkLog.created_at.desc()).limit(100)
    res = await db.execute(stmt)
    return [_project_work_log(l, member.role) for l in res.scalars().all()]


@router.post(
    "/companies/{company_id}/work-logs",
    response_model=WorkLogOut,
    status_code=status.HTTP_201_CREATED,
)
async def create_work_log(
    company_id: int,
    payload: WorkLogCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    company, actor = await _get_company_and_member(db, company_id, user)
    target_member_id = actor.id if actor.role == "usta" else (payload.member_id or actor.id)

    mem_res = await db.execute(
        select(CompanyMember).where(
            CompanyMember.id == target_member_id, CompanyMember.company_id == company_id
        )
    )
    target_member = mem_res.scalar_one_or_none()
    if target_member is None:
        raise HTTPException(status_code=404, detail="Ishchi topilmadi")

    unit_rate = Decimal("0.00")
    stage_name = "Umumiy ish"
    if payload.stage_id is not None:
        st_res = await db.execute(
            select(ProductionStage).where(
                ProductionStage.id == payload.stage_id, ProductionStage.company_id == company_id
            )
        )
        stage = st_res.scalar_one_or_none()
        if stage is None:
            raise HTTPException(status_code=400, detail="Bosqich bu korxonaga tegishli emas")
        unit_rate = Decimal(stage.rate_per_unit)
        stage_name = stage.name

    model_name = "Standart"
    if payload.model_id is not None:
        mod_res = await db.execute(
            select(ModelsCatalog).where(
                ModelsCatalog.id == payload.model_id, ModelsCatalog.company_id == company_id
            )
        )
        mod = mod_res.scalar_one_or_none()
        if mod is None:
            raise HTTPException(status_code=400, detail="Model bu korxonaga tegishli emas")
        model_name = mod.name

    total_pay = unit_rate * payload.quantity
    log = WorkLog(
        company_id=company_id,
        member_id=target_member.id,
        model_id=payload.model_id,
        stage_id=payload.stage_id,
        quantity=payload.quantity,
        unit_rate=unit_rate,
        total_pay=total_pay,
        note=payload.note,
        editable_until=utcnow() + timedelta(minutes=5),
    )
    db.add(log)
    await db.commit()
    await db.refresh(log)

    msg_id = await send_live_worklog_audit(company, target_member, stage_name, model_name, log)
    if msg_id is not None:
        log.channel_message_id = msg_id
        await db.commit()
        await db.refresh(log)

    return _project_work_log(log, actor.role)


@router.patch("/companies/{company_id}/work-logs/{log_id}", response_model=WorkLogOut)
async def edit_work_log(
    company_id: int,
    log_id: int,
    payload: WorkLogUpdateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    company, actor = await _get_company_and_member(db, company_id, user)
    res = await db.execute(
        select(WorkLog).where(WorkLog.id == log_id, WorkLog.company_id == company_id)
    )
    log = res.scalar_one_or_none()
    if log is None:
        raise HTTPException(status_code=404, detail="Ish qaydi topilmadi")

    if actor.role == "usta" and log.member_id != actor.id:
        raise HTTPException(status_code=403, detail="Faqat o'zingizning ishingizni tahrirlay olasiz")

    editable_until = log.editable_until
    if editable_until.tzinfo is None:
        editable_until = editable_until.replace(tzinfo=timezone.utc)
    if actor.role != "owner" and utcnow() > editable_until:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="5 daqiqalik tahrirlash oynasi tugagan. Xo'jayinga murojaat qiling.",
        )

    if payload.quantity is not None:
        log.quantity = payload.quantity
        log.total_pay = Decimal(log.unit_rate) * payload.quantity
    if payload.note is not None:
        log.note = payload.note

    await db.commit()
    await db.refresh(log)

    mem_res = await db.execute(select(CompanyMember).where(CompanyMember.id == log.member_id))
    target_member = mem_res.scalar_one()
    await send_live_worklog_audit(company, target_member, "Bosqich", "Model", log, is_edit=True)

    return _project_work_log(log, actor.role)


@router.get("/companies/{company_id}/advances", response_model=list[AdvanceOut])
async def list_advances(
    company_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, member = await _get_company_and_member(db, company_id, user)
    if member.role == "brigadir":
        raise HTTPException(status_code=403, detail="Brigadir uchun moliyaviy ma'lumotlar yopiq")
    stmt = select(Advance).where(Advance.company_id == company_id)
    if member.role == "usta":
        stmt = stmt.where(Advance.member_id == member.id)
    stmt = stmt.order_by(Advance.created_at.desc())
    res = await db.execute(stmt)
    return list(res.scalars().all())


@router.post(
    "/companies/{company_id}/advances",
    response_model=AdvanceOut,
    status_code=status.HTTP_201_CREATED,
)
async def give_advance(
    company_id: int,
    payload: AdvanceCreateIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, actor = await _get_company_and_member(db, company_id, user)
    if actor.role != "owner":
        raise HTTPException(status_code=403, detail="Faqat xo'jayin avans bera oladi")

    mem_res = await db.execute(
        select(CompanyMember).where(
            CompanyMember.id == payload.member_id, CompanyMember.company_id == company_id
        )
    )
    if mem_res.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="Ishchi topilmadi")

    adv = Advance(
        company_id=company_id,
        member_id=payload.member_id,
        amount=payload.amount,
        note=payload.note,
        given_by_id=user.id,
    )
    db.add(adv)
    await db.commit()
    await db.refresh(adv)
    return adv


@router.get("/companies/{company_id}/warehouse", response_model=list[WarehouseItemOut])
async def list_warehouse(
    company_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, member = await _get_company_and_member(db, company_id, user)
    if member.role == "usta":
        raise HTTPException(status_code=403, detail="Ombor faqat xo'jayin va omborchi uchun")
    res = await db.execute(
        select(WarehouseItem).where(WarehouseItem.company_id == company_id).order_by(WarehouseItem.name)
    )
    items = []
    for item in res.scalars().all():
        out = WarehouseItemOut.model_validate(item)
        if member.role == "brigadir":
            out.unit_cost = None
        items.append(out)
    return items


@router.post(
    "/companies/{company_id}/warehouse",
    response_model=WarehouseItemOut,
    status_code=status.HTTP_201_CREATED,
)
async def upsert_warehouse_item(
    company_id: int,
    payload: WarehouseItemIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _, actor = await _get_company_and_member(db, company_id, user)
    if actor.role not in ("owner", "brigadir"):
        raise HTTPException(status_code=403, detail="Ombor kiritishga ruxsat yo'q")

    item = WarehouseItem(
        company_id=company_id,
        name=payload.name.strip(),
        unit=payload.unit.strip(),
        quantity=payload.quantity,
        min_threshold=payload.min_threshold,
        unit_cost=payload.unit_cost if actor.role == "owner" else Decimal("0.00"),
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    out = WarehouseItemOut.model_validate(item)
    if actor.role == "brigadir":
        out.unit_cost = None
    return out
