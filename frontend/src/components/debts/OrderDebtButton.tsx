import { useState } from 'react';
import { Link } from 'react-router-dom';
import { moveOrderToLedgerApi } from '@/api/client';
import { BookIcon } from '@/components/ui/icons';
import { haptic } from '@/sdk/telegram';
import { DUE_PRESETS, FormError, addDays, errorText, todayIso } from './shared';

interface OrderDebtButtonProps {
  slug: string;
  orderId: number;
  inLedger: boolean;
  onMoved: (orderId: number) => void;
}

/** Yakunlangan buyurtmani nasiyaga yozadi: tugma, keyin qaytarish muddati. */
export function OrderDebtButton({ slug, orderId, inLedger, onMoved }: OrderDebtButtonProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (inLedger) {
    return (
      <Link
        to={`/debts/${slug}`}
        className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-platform-brand hover:underline"
      >
        <BookIcon /> Nasiya daftarida
      </Link>
    );
  }

  const move = async (days: number) => {
    setBusy(true);
    setError('');
    try {
      await moveOrderToLedgerApi(slug, orderId, days ? addDays(todayIso(), days) : null);
      haptic('success');
      onMoved(orderId);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-platform-border bg-platform-surface px-4 text-xs font-semibold text-platform-ink transition hover:border-platform-brand"
      >
        <BookIcon /> Nasiyaga o&apos;tkazish
      </button>
    );
  }
  return (
    <fieldset disabled={busy} className="w-full space-y-2">
      <legend className="mb-1.5 text-xs font-semibold text-platform-muted">Qaytarish muddati</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {DUE_PRESETS.map(({ days, label }) => (
          <button
            key={days}
            type="button"
            onClick={() => move(days)}
            className="min-h-[44px] rounded-md border border-platform-border bg-platform-surface px-1 text-xs font-semibold text-platform-ink transition hover:border-platform-brand disabled:opacity-50"
          >
            {label}
          </button>
        ))}
      </div>
      <FormError message={error} />
    </fieldset>
  );
}
