import { useState, type FormEvent } from 'react';
import { addOrderToLedgerApi, type DebtorDetail } from '@/api/client';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { formatPrice } from '@/data/mock';
import { haptic } from '@/sdk/telegram';
import type { Order } from '@/types';
import { DueDatePicker, FormError, SheetHeader, errorText, primaryButtonClass } from './shared';

interface OrderDebtSheetProps {
  slug: string;
  order: Order;
  onClose: () => void;
  onSaved: (detail: DebtorDetail) => void;
}

/** Yakunlangan buyurtmani nasiya daftariga o'tkazish. */
export function OrderDebtSheet({ slug, order, onClose, onSaved }: OrderDebtSheetProps) {
  const [dueDate, setDueDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const detail = await addOrderToLedgerApi(slug, order.id, dueDate || null);
      haptic('success');
      onSaved(detail);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <BottomSheet open onClose={onClose} ariaLabelledBy="order-debt-title">
      <SheetHeader id="order-debt-title" title="Nasiyaga yozish" onClose={onClose} />
      <form onSubmit={submit} className="space-y-4 overflow-y-auto px-5 pb-5" noValidate>
        <div className="flex items-center justify-between gap-3 rounded-md border border-platform-border bg-platform-surface px-3.5 py-2.5">
          <div className="min-w-0">
            <div className="truncate text-sm font-bold">{order.customer_name}</div>
            <div className="text-xs tabular-nums text-platform-muted">
              Buyurtma #{order.number} · {order.customer_phone}
            </div>
          </div>
          <div className="shrink-0 text-sm font-bold tabular-nums">{formatPrice(order.total)}</div>
        </div>
        <DueDatePicker value={dueDate} onChange={setDueDate} />
        <FormError message={error} />
        <button type="submit" disabled={busy} className={`${primaryButtonClass} w-full`}>
          {busy ? 'Saqlanmoqda...' : 'Nasiyaga yozish'}
        </button>
      </form>
    </BottomSheet>
  );
}
