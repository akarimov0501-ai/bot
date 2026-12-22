import { ClockIcon } from '@/components/ui/icons';
import type { Shop } from '@/types';
import { getShopOpenStatus } from '@/utils/workHours';

/** Do'kon ish vaqtidan tashqarida bo'lsa, xaridorni savat va checkoutda ogohlantiradi. */
export function ClosedNotice({ shop, className = '' }: { shop?: Shop; className?: string }) {
  const status = getShopOpenStatus(shop?.work_hours_json);
  if (!status || status.isOpen) return null;

  return (
    <p
      role="status"
      className={`flex items-start gap-2 rounded-[var(--shop-radius)] bg-[var(--shop-warning-soft)] px-3 py-2.5 text-xs font-semibold leading-snug text-[var(--shop-text)] ${className}`}
    >
      <ClockIcon className="mt-px shrink-0 text-sm text-[var(--shop-warning)]" />
      <span>
        Do&apos;kon hozir yopiq (ish vaqti {status.scheduleLabel}). Buyurtmangiz do&apos;kon
        ochilgach ko&apos;rib chiqiladi.
      </span>
    </p>
  );
}
