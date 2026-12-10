import asyncio
import logging

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from sqlalchemy import select

from app.db.base import utcnow
from app.db.session import AsyncSessionLocal
from app.models.core import Subscription
from app.services.erp_audit import TASHKENT_TZ, dispatch_daily_erp_reports

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


async def run_hourly_erp_reports() -> None:
    from datetime import datetime

    current_hour = datetime.now(TASHKENT_TZ).hour
    async with AsyncSessionLocal() as db:
        sent = await dispatch_daily_erp_reports(db, hour=current_hour)
        if sent:
            logger.info("Kechki hisobotlar yuborildi: %s ta korxona (soat %s)", sent, current_hour)


async def check_expired_trials() -> None:
    now = utcnow()
    async with AsyncSessionLocal() as db:
        res = await db.execute(
            select(Subscription).where(
                Subscription.plan == "trial",
                Subscription.trial_ends_at.is_not(None),
                Subscription.trial_ends_at <= now,
            )
        )
        expired = res.scalars().all()
        for sub in expired:
            sub.plan = "free"
        if expired:
            await db.commit()
            logger.info("%s ta muddati tugagan trial 'free' tarifga o'tkazildi", len(expired))


async def main() -> None:
    scheduler = AsyncIOScheduler(timezone=TASHKENT_TZ)
    scheduler.add_job(run_hourly_erp_reports, CronTrigger(minute=0))
    scheduler.add_job(check_expired_trials, CronTrigger(minute=15))
    scheduler.start()
    logger.info("Ecotizim Worker ishga tushdi (Asia/Tashkent 21:00 hisobot + Trial nazorati)")
    try:
        while True:
            await asyncio.sleep(3600)
    except (KeyboardInterrupt, SystemExit):
        scheduler.shutdown()


if __name__ == "__main__":
    asyncio.run(main())
