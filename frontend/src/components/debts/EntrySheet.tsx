import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ApiError,
  addDebtEntryApi,
  fetchShopCustomersApi,
  saveDebtorApi,
  type DebtEntryKind,
  type DebtorDetail,
  type DebtorItem,
} from '@/api/client';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { formatPrice } from '@/data/mock';
import { haptic } from '@/sdk/telegram';
import { FormError, SheetHeader, TextInput, addDays, primaryButtonClass, todayIso } from './shared';

const DUE_PRESETS = [
  { days: 0, label: 'Muddatsiz' },
  { days: 7, label: '1 hafta' },
  { days: 15, label: '15 kun' },
  { days: 30, label: '30 kun' },
];

const MAX_AMOUNT = 1_000_000_000;

function newRequestId(): string {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

interface Suggestion {
  key: string;
  name: string;
  phone: string | null;
  debtor?: DebtorItem;
}

interface EntrySheetProps {
  slug: string;
  kind: DebtEntryKind;
  /** Berilmasa, mijoz shu oynaning o'zida tanlanadi yoki yangi yoziladi. */
  debtor?: DebtorItem;
  debtors: DebtorItem[];
  onClose: () => void;
  onSaved: (detail: DebtorDetail) => void;
}

export function EntrySheet({
  slug,
  kind,
  debtor: initialDebtor,
  debtors,
  onClose,
  onSaved,
}: EntrySheetProps) {
  const isPayment = kind === 'payment';
  const [debtor, setDebtor] = useState<DebtorItem | undefined>(initialDebtor);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [customers, setCustomers] = useState<{ name: string; phone: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requestRef = useRef({ id: '', fingerprint: '' });

  useEffect(() => {
    if (initialDebtor) return;
    let active = true;
    fetchShopCustomersApi(slug)
      .then((list) => {
        if (active) setCustomers(list);
      })
      .catch(() => {
        /* Tavsiyalarsiz ham ismni qo'lda yozish mumkin */
      });
    return () => {
      active = false;
    };
  }, [slug, initialDebtor]);

  const suggestions = useMemo<Suggestion[]>(() => {
    const q = name.trim().toLowerCase();
    if (debtor || !q) return [];
    const matches = (n: string, p?: string | null) =>
      n.toLowerCase().includes(q) || (p ?? '').includes(q);
    const known = new Set(debtors.map((d) => d.phone).filter(Boolean));
    return [
      ...debtors
        .filter((d) => matches(d.name, d.phone))
        .map((d) => ({ key: `d${d.id}`, name: d.name, phone: d.phone ?? null, debtor: d })),
      ...customers
        .filter((c) => matches(c.name, c.phone) && !known.has(`+${c.phone.replace(/\D/g, '')}`))
        .map((c) => ({ key: `c${c.phone}`, name: c.name, phone: c.phone })),
    ].slice(0, 4);
  }, [name, debtor, debtors, customers]);

  const pick = (s: Suggestion) => {
    if (s.debtor) {
      setDebtor(s.debtor);
    } else {
      setName(s.name);
      setPhone(s.phone ?? '');
    }
  };

  const balance = debtor ? Number(debtor.balance) : 0;
  const today = todayIso();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!debtor && !name.trim()) {
      setError('Mijoz ismini yozing');
      return;
    }
    if (amount <= 0) {
      setError('Summani yozing');
      return;
    }
    setBusy(true);
    setError('');
    try {
      let target = debtor;
      if (!target) {
        target = (await saveDebtorApi(slug, { name: name.trim(), phone: phone.trim() || null })).debtor;
        // Keyingi qadam xato bersa, qayta urinishda mijoz ikkinchi marta yaratilmaydi
        setDebtor(target);
      }
      const payload = { kind, amount, note: note.trim() || null, due_date: dueDate || null };
      const fingerprint = JSON.stringify([target.id, payload]);
      if (requestRef.current.fingerprint !== fingerprint) {
        requestRef.current = { id: newRequestId(), fingerprint };
      }
      const detail = await addDebtEntryApi(slug, target.id, {
        ...payload,
        request_id: requestRef.current.id,
      });
      haptic('success');
      onSaved(detail);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Server bilan bog'lanib bo'lmadi, qayta urinib ko'ring");
      setBusy(false);
    }
  };

  return (
    <BottomSheet open onClose={onClose} ariaLabelledBy="debt-entry-title">
      <SheetHeader
        id="debt-entry-title"
        title={isPayment ? "To'lov yozish" : 'Nasiya yozish'}
        onClose={onClose}
      />
      <form onSubmit={submit} className="space-y-4 overflow-y-auto px-5 pb-5" noValidate>
        {debtor ? (
          <div className="flex items-center justify-between gap-3 rounded-md border border-platform-border bg-platform-surface px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="truncate text-sm font-bold">{debtor.name}</div>
              <div className="text-xs tabular-nums text-platform-muted">
                Qoldiq: {formatPrice(balance)}
              </div>
            </div>
            {!initialDebtor && (
              <button
                type="button"
                onClick={() => setDebtor(undefined)}
                className="min-h-[44px] shrink-0 px-2 text-xs font-semibold text-platform-brand"
              >
                Almashtirish
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <TextInput label="Mijoz ismi" value={name} onChange={setName} maxLength={128} />
            {suggestions.length > 0 && (
              <ul className="overflow-hidden rounded-md border border-platform-border bg-platform-surface">
                {suggestions.map((s) => (
                  <li key={s.key} className="border-b border-platform-border last:border-0">
                    <button
                      type="button"
                      onClick={() => pick(s)}
                      className="flex min-h-[44px] w-full items-center justify-between gap-3 px-3.5 text-left text-sm hover:bg-platform-subtle"
                    >
                      <span className="truncate font-semibold">{s.name}</span>
                      <span className="shrink-0 text-xs tabular-nums text-platform-muted">
                        {s.debtor ? `Daftarda: ${formatPrice(Number(s.debtor.balance))}` : s.phone}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <TextInput
              label="Telefon (ixtiyoriy)"
              value={phone}
              onChange={setPhone}
              type="tel"
              placeholder="90 123 45 67"
              maxLength={32}
            />
          </div>
        )}

        <div>
          <TextInput
            label="Summa (so'm)"
            value={amount ? formatPrice(amount).replace(" so'm", '') : ''}
            onChange={(v) => setAmount(Math.min(Number(v.replace(/\D/g, '')), MAX_AMOUNT))}
            inputMode="numeric"
            placeholder="50 000"
          />
          {isPayment && balance > 0 && (
            <button
              type="button"
              onClick={() => setAmount(balance)}
              className="mt-1 min-h-[44px] text-xs font-semibold text-platform-brand"
            >
              Hammasini to&apos;ladi: {formatPrice(balance)}
            </button>
          )}
        </div>

        {!isPayment && (
          <fieldset>
            <legend className="text-xs font-semibold text-platform-muted">Qaytarish muddati</legend>
            <div className="mt-1.5 grid grid-cols-4 gap-2">
              {DUE_PRESETS.map(({ days, label }) => {
                const value = days ? addDays(today, days) : '';
                return (
                  <button
                    key={days}
                    type="button"
                    aria-pressed={dueDate === value}
                    onClick={() => setDueDate(value)}
                    className={`min-h-[44px] rounded-md px-1 text-xs font-semibold transition ${
                      dueDate === value
                        ? 'bg-platform-ink text-white'
                        : 'border border-platform-border bg-platform-surface text-platform-muted'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="mt-2">
              <TextInput
                label="Yoki sanani tanlang"
                type="date"
                value={dueDate}
                min={today}
                onChange={setDueDate}
              />
            </div>
          </fieldset>
        )}

        <TextInput
          label="Izoh (ixtiyoriy)"
          value={note}
          onChange={setNote}
          placeholder={isPayment ? 'Naqd berdi' : "Un, yog', shakar"}
          maxLength={255}
        />

        <FormError message={error} />
        <button type="submit" disabled={busy} className={`${primaryButtonClass} w-full`}>
          {busy ? 'Saqlanmoqda...' : 'Saqlash'}
        </button>
      </form>
    </BottomSheet>
  );
}
