import { ClockIcon } from '@/components/ui/icons';
import type { Shop } from '@/types';
import { getShopOpenStatus } from '@/utils/workHours';

/** Yopiq do'kon buyurtmani baribir qabul qiladi, lekin xaridor javob kechikishini oldindan bilsin. */
export function ClosedNotice({ shop, className = '' }: { shop?: Shop; className?: string }) {
  const status = getShopOpenStatus(shop?.work_hours_json);
  if (!status || status.isOpen) return null;
  return (
    <p
      role="status"
      className={`flex items-start gap-2 rounded-[var(--shop-radius)] border border-[var(--shop-warning)] bg-[var(--shop-warning-soft)] px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-[var(--shop-warning)] ${className}`}
    >
      <ClockIcon className="mt-0.5 shrink-0 text-sm" />
      <span>
        Do&apos;kon hozir yopiq. Buyurtma qoldirishingiz mumkin
        {status.opensLabel && <>: ish vaqti {status.opensLabel} boshlanadi</>}.
      </span>
    </p>
  );
}
