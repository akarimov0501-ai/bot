import html
import logging
from datetime import datetime, time, timezone
from decimal import Decimal
from typing import Optional
from zoneinfo import ZoneInfo

from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.erp import (
    Advance,
    Company,
    CompanyMember,
    ModelsCatalog,
    ProductionStage,
    WarehouseItem,
    WorkLog,
)

logger = logging.getLogger(__name__)
TASHKENT_TZ = ZoneInfo("Asia/Tashkent")

INDUSTRY_TEMPLATES: dict[str, list[dict]] = {
    "poyabzal": [
        {"name": "Bichish (Kesish)", "sort_order": 1, "rate_per_unit": 3500},
        {"name": "Tikish (Zagotovka)", "sort_order": 2, "rate_per_unit": 5000},
        {"name": "Tortish (Zatyajka)", "sort_order": 3, "rate_per_unit": 4500},
        {"name": "Taglik yopishtirish", "sort_order": 4, "rate_per_unit": 3000},
        {"name": "Qadoqlash (OTK)", "sort_order": 5, "rate_per_unit": 1500},
    ],
    "tikuv": [
        {"name": "Bichish", "sort_order": 1, "rate_per_unit": 1500},
        {"name": "Asosiy tikish", "sort_order": 2, "rate_per_unit": 4000},
        {"name": "Averlok / Tugma", "sort_order": 3, "rate_per_unit": 1200},
        {"name": "Dazmollash va qadoqlash", "sort_order": 4, "rate_per_unit": 1300},
    ],
    "mebel": [
        {"name": "Arralash / DSP kesish", "sort_order": 1, "rate_per_unit": 15000},
        {"name": "Kromka yopishtirish", "sort_order": 2, "rate_per_unit": 10000},
        {"name": "Yig'ish (Sborka)", "sort_order": 3, "rate_per_unit": 45000},
        {"name": "O'rnatish (Ustanovka)", "sort_order": 4, "rate_per_unit": 35000},
    ],
    "erkin": [
        {"name": "1-bosqich: Tayyorlash", "sort_order": 1, "rate_per_unit": 2000},
        {"name": "2-bosqich: Asosiy ish", "sort_order": 2, "rate_per_unit": 5000},
        {"name": "3-bosqich: Yakuniy nazorat", "sort_order": 3, "rate_per_unit": 1500},
    ],
}


def _get_bot() -> Optional[Bot]:
    token = settings.BOT_TOKEN
    if not token or "DEV_BOT_TOKEN" in token or "REPLACE_WITH_REAL" in token:
        return None
    return Bot(token=token, default=DefaultBotProperties(parse_mode=ParseMode.HTML))


async def send_live_worklog_audit(
    company: Company,
    member: CompanyMember,
    stage_name: str,
    model_name: str,
    log: WorkLog,
    is_edit: bool = False,
) -> Optional[int]:
    """
    Jonli Audit: tasdiqlash tugmasisiz kanalga darhol xabar yuboradi (5 daqiqa tahrirlash oynasi bilan).
    """
    if not company.channel_id:
        return None
    bot = _get_bot()
    if bot is None:
        return None

    prefix = "✏️ <b>Tahrirlandi (5 daqiqalik oyna)</b>" if is_edit else "🏭 <b>Yangi ish qayd etildi</b>"
    text = (
        f"{prefix} — {html.escape(company.name)}\n"
        f"👷 Usta: <b>{html.escape(member.full_name)}</b>\n"
        f"📌 Bosqich: {html.escape(stage_name)}\n"
        f"📦 Model: {html.escape(model_name)}\n"
        f"🔢 Miqdor: <b>{log.quantity} dona/juft</b>\n"
        f"💵 Ish haqi: <b>{int(log.total_pay):,} so'm</b>"
    )
    if log.note:
        text += f"\n💬 Izoh: <i>{html.escape(log.note)}</i>"

    try:
        if is_edit and log.channel_message_id:
            await bot.edit_message_text(
                chat_id=company.channel_id,
                message_id=log.channel_message_id,
                text=text,
            )
            return log.channel_message_id
        msg = await bot.send_message(chat_id=company.channel_id, text=text)
        return msg.message_id
    except Exception as exc:
        logger.warning("ERP jonli audit yuborishda xatolik: %s", exc)
        return None
    finally:
        await bot.session.close()


async def build_daily_erp_report(db: AsyncSession, company: Company) -> str:
    now_tashkent = datetime.now(TASHKENT_TZ)
    start_tashkent = datetime.combine(now_tashkent.date(), time.min, tzinfo=TASHKENT_TZ)
    start_utc = start_tashkent.astimezone(timezone.utc)

    logs_res = await db.execute(
        select(WorkLog).where(
            WorkLog.company_id == company.id,
            WorkLog.created_at >= start_utc,
        )
    )
    logs = logs_res.scalars().all()

    adv_res = await db.execute(
        select(Advance).where(
            Advance.company_id == company.id,
            Advance.created_at >= start_utc,
        )
    )
    advances = adv_res.scalars().all()

    members_res = await db.execute(
        select(CompanyMember).where(CompanyMember.company_id == company.id)
    )
    member_map = {m.id: m.full_name for m in members_res.scalars().all()}

    models_res = await db.execute(
        select(ModelsCatalog).where(ModelsCatalog.company_id == company.id)
    )
    model_map = {m.id: m for m in models_res.scalars().all()}

    low_stock_res = await db.execute(
        select(WarehouseItem).where(
            WarehouseItem.company_id == company.id,
            WarehouseItem.quantity <= WarehouseItem.min_threshold,
        )
    )
    low_stock = low_stock_res.scalars().all()

    total_qty = sum(l.quantity for l in logs)
    total_payroll = sum((Decimal(l.total_pay) for l in logs), Decimal("0.00"))
    total_advances = sum((Decimal(a.amount) for a in advances), Decimal("0.00"))

    est_revenue = Decimal("0.00")
    for l in logs:
        if l.model_id and l.model_id in model_map:
            est_revenue += Decimal(model_map[l.model_id].sale_price) * l.quantity

    by_member: dict[int, tuple[int, Decimal]] = {}
    for l in logs:
        qty, pay = by_member.get(l.member_id, (0, Decimal("0.00")))
        by_member[l.member_id] = (qty + l.quantity, pay + Decimal(l.total_pay))

    lines = [
        f"📊 <b>21:00 Kechki Yakuniy Hisobot — {html.escape(company.name)}</b>",
        f"📅 Sana: {now_tashkent.strftime('%d.%m.%Y')}",
        "",
        f"🏭 Jami ishlab chiqarish: <b>{total_qty} dona/juft</b>",
        f"👷 Ishchilar ish haqi: <b>{int(total_payroll):,} so'm</b>",
        f"💸 Berilgan avanslar: <b>{int(total_advances):,} so'm</b>",
    ]
    if est_revenue > 0:
        lines.append(f"💰 Taxminiy tushum: <b>{int(est_revenue):,} so'm</b>")

    if by_member:
        lines.append("")
        lines.append("<b>Ustalar kesimida:</b>")
        for m_id, (qty, pay) in by_member.items():
            name = member_map.get(m_id, f"#{m_id}")
            lines.append(f"• {html.escape(name)}: {qty} ta ({int(pay):,} so'm)")

    if low_stock:
        lines.append("")
        lines.append("⚠️ <b>Ombor kamaygan xomashyolar:</b>")
        for item in low_stock:
            lines.append(f"• {html.escape(item.name)}: {item.quantity} {html.escape(item.unit)}")

    return "\n".join(lines)


async def dispatch_daily_erp_reports(db: AsyncSession, hour: int = 21) -> int:
    res = await db.execute(
        select(Company).where(
            Company.daily_report_hour == hour,
            Company.channel_id.is_not(None),
        )
    )
    companies = res.scalars().all()
    if not companies:
        return 0

    bot = _get_bot()
    sent_count = 0
    try:
        for company in companies:
            if not company.channel_id:
                continue
            report_text = await build_daily_erp_report(db, company)
            if bot is None:
                continue
            try:
                await bot.send_message(chat_id=company.channel_id, text=report_text)
                sent_count += 1
            except Exception as exc:
                logger.warning("21:00 hisobot yuborishda xatolik (company=%s): %s", company.id, exc)
    finally:
        if bot is not None:
            await bot.session.close()
    return sent_count
