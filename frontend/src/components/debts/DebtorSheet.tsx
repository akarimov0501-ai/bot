import { useEffect, useState, type FormEvent } from 'react';
import {
  cancelDebtEntryApi,
  fetchDebtorApi,
  inviteDebtorApi,
  saveDebtorApi,
  unlinkDebtorApi,
  type DebtEntryItem,
  type DebtEntryKind,
  type DebtorDetail,
  type DebtorItem,
} from '@/api/client';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { PhoneIcon } from '@/components/ui/icons';
import { formatPrice } from '@/data/mock';
import { shareToTelegram } from '@/sdk/telegram';
import {
  AmountInput,
  FormError,
  SheetHeader,
  TextInput,
  errorText,
  formatDate,
  primaryButtonClass,
  secondaryButtonClass,
} from './shared';

interface DebtorSheetProps {
  slug: string;
  debtorId: number;
  pro: boolean;
  /** Yozuv qo'shilgandan keyin server qaytargan ma'lumot: qayta so'ramaslik uchun. */
  initial?: DebtorDetail;
  onClose: () => void;
  onChanged: () => void;
  onAddEntry: (kind: DebtEntryKind, debtor: DebtorItem) => void;
}

export function DebtorSheet({
  slug,
  debtorId,
  pro,
  initial,
  onClose,
  onChanged,
  onAddEntry,
}: DebtorSheetProps) {
  const [detail, setDetail] = useState<DebtorDetail | undefined>(initial);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [limit, setLimit] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (initial) return;
    let active = true;
    fetchDebtorApi(slug, debtorId)
      .then((d) => {
        if (active) setDetail(d);
      })
      .catch((e) => {
        if (active) setError(errorText(e));
      });
    return () => {
      active = false;
    };
  }, [slug, debtorId, initial]);

  const run = async (action: () => Promise<DebtorDetail>): Promise<boolean> => {
    setBusy(true);
    setError('');
    try {
      setDetail(await action());
      onChanged();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const debtor = detail?.debtor;
  const balance = Number(debtor?.balance ?? 0);
  const overdue = Number(debtor?.overdue_amount ?? 0);

  const invite = async () => {
    setBusy(true);
    setError('');
    try {
      const { url } = await inviteDebtorApi(slug, debtorId);
      shareToTelegram(url, "Nasiya hisobimizni shu yerda ko'rib turing");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Mijoz ismini yozing');
      return;
    }
    const ok = await run(() =>
      saveDebtorApi(
        slug,
        { name: name.trim(), phone: phone.trim() || null, credit_limit: limit || null },
        debtorId,
      ),
    );
    if (ok) setEditing(false);
  };

  return (
    <BottomSheet open onClose={onClose} ariaLabelledBy="debtor-title">
      <SheetHeader id="debtor-title" title={debtor?.name ?? 'Mijoz'} onClose={onClose} />
      <div className="space-y-4 overflow-y-auto px-5 pb-5">
        <FormError message={error} />
        {!detail && !error && <p className="text-sm text-platform-muted">Yuklanmoqda...</p>}

        {debtor && editing && (
          <form onSubmit={saveEdit} className="space-y-3" noValidate>
            <TextInput label="Mijoz ismi" value={name} onChange={setName} maxLength={128} />
            <TextInput label="Telefon (ixtiyoriy)" type="tel" value={phone} onChange={setPhone} maxLength={32} />
            {/* PRO tugagan bo'lsa ham oldin qo'yilgan chegarani olib tashlash mumkin */}
            {(pro || debtor.credit_limit != null) && (
              <AmountInput
                label="Nasiya chegarasi, so'm (ixtiyoriy)"
                value={limit}
                onChange={setLimit}
                placeholder="Chegarasiz"
              />
            )}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setEditing(false)} className={secondaryButtonClass}>
                Bekor qilish
              </button>
              <button type="submit" disabled={busy} className={primaryButtonClass}>
                Saqlash
              </button>
            </div>
          </form>
        )}

        {debtor && !editing && (
          <>
            <div className="rounded-md border border-platform-border bg-platform-surface p-4">
              <div className="text-xs font-semibold text-platform-muted">Qoldiq</div>
              <div className="font-display text-2xl font-extrabold tabular-nums">
                {formatPrice(balance)}
              </div>
              {overdue > 0 ? (
                <div className="mt-1 text-xs font-bold tabular-nums text-platform-danger">
                  Muddati o&apos;tgan: {formatPrice(overdue)}
                </div>
              ) : (
                debtor.next_due_date && (
                  <div className="mt-1 text-xs text-platform-muted">
                    Muddati: {formatDate(debtor.next_due_date)}
                  </div>
                )
              )}
              {debtor.credit_limit != null && (
                <div className="mt-1 text-xs tabular-nums text-platform-muted">
                  Nasiya chegarasi: {formatPrice(Number(debtor.credit_limit))}
                </div>
              )}
              <div className="mt-2 flex items-center justify-between gap-3 border-t border-platform-border pt-1">
                {debtor.phone ? (
                  <a
                    href={`tel:${debtor.phone}`}
                    className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-platform-brand"
                  >
                    <PhoneIcon /> {debtor.phone}
                  </a>
                ) : (
                  <span className="text-xs text-platform-muted">Telefon yozilmagan</span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setName(debtor.name);
                    setPhone(debtor.phone ?? '');
                    setLimit(Number(debtor.credit_limit ?? 0));
                    setEditing(true);
                  }}
                  className="min-h-[44px] text-xs font-semibold text-platform-brand"
                >
                  Tahrirlash
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onAddEntry('debt', debtor)}
                className={secondaryButtonClass}
              >
                Nasiya
              </button>
              <button
                type="button"
                disabled={balance <= 0}
                onClick={() => onAddEntry('payment', debtor)}
                className={primaryButtonClass}
              >
                To&apos;lov
              </button>
            </div>

            {(pro || debtor.linked) && (
              <CustomerLink
                linked={debtor.linked}
                busy={busy}
                onInvite={invite}
                onUnlink={() => run(() => unlinkDebtorApi(slug, debtorId))}
              />
            )}

            <ul aria-label="Yozuvlar tarixi" className="divide-y divide-platform-border">
              {detail.entries.map((entry) => (
                <EntryRow
                  key={entry.id}
                  entry={entry}
                  busy={busy}
                  onCancel={() => run(() => cancelDebtEntryApi(slug, entry.id))}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </BottomSheet>
  );
}

function CustomerLink({
  linked,
  busy,
  onInvite,
  onUnlink,
}: {
  linked: boolean;
  busy: boolean;
  onInvite: () => void;
  onUnlink: () => void;
}) {
  const [confirming, setConfirming] = useState(false);

  if (!linked) {
    return (
      <div className="space-y-1.5">
        <button type="button" disabled={busy} onClick={onInvite} className={`${secondaryButtonClass} w-full`}>
          Mijozga havola yuborish
        </button>
        <p className="text-xs text-platform-muted">
          Mijoz qarzini Telegramda ko&apos;radi, tasdiqlaydi va muddat eslatmasini oladi. Havola bir
          martalik, faqat shu mijozning o&apos;ziga yuboring.
        </p>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="font-semibold text-platform-success">Mijoz Telegramda ulangan</span>
      {confirming ? (
        <span className="flex shrink-0 gap-3">
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="min-h-[44px] font-semibold text-platform-muted"
          >
            Yo&apos;q
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setConfirming(false);
              onUnlink();
            }}
            className="min-h-[44px] font-bold text-platform-danger disabled:opacity-50"
          >
            Ha, uzilsin
          </button>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="min-h-[44px] shrink-0 font-semibold text-platform-muted underline-offset-2 hover:underline"
        >
          Uzish
        </button>
      )}
    </div>
  );
}

function EntryRow({
  entry,
  busy,
  onCancel,
}: {
  entry: DebtEntryItem;
  busy: boolean;
  onCancel: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const isPayment = entry.kind === 'payment';
  const cancelled = Boolean(entry.cancelled_at);

  return (
    <li className="flex items-start justify-between gap-3 py-3">
      <div className="min-w-0 text-xs text-platform-muted">
        <div className="text-sm font-semibold text-platform-ink">
          {isPayment ? "To'lov" : 'Nasiya'}
          {entry.note && <span className="font-normal"> · {entry.note}</span>}
        </div>
        <div>
          {new Date(entry.created_at).toLocaleDateString('ru-RU')}
          {entry.created_by && ` · ${entry.created_by}`}
        </div>
        {entry.due_date && !cancelled && <div>Muddati: {formatDate(entry.due_date)}</div>}
        {!cancelled && entry.customer_status === 'confirmed' && (
          <div className="font-semibold text-platform-success">Mijoz tasdiqladi</div>
        )}
        {!cancelled && entry.customer_status === 'disputed' && (
          <div className="font-semibold text-platform-danger">Mijoz noto&apos;g&apos;ri dedi</div>
        )}
        {cancelled && (
          <div>Bekor qilingan{entry.cancelled_by && ` · ${entry.cancelled_by}`}</div>
        )}
      </div>
      <div className="shrink-0 text-right">
        <div
          className={`text-sm font-bold tabular-nums ${
            cancelled
              ? 'text-platform-muted line-through'
              : isPayment
                ? 'text-platform-success'
                : 'text-platform-ink'
          }`}
        >
          {isPayment ? '−' : '+'}
          {formatPrice(Number(entry.amount))}
        </div>
        {!cancelled &&
          (confirming ? (
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="min-h-[44px] text-xs font-semibold text-platform-muted"
              >
                Yo&apos;q
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setConfirming(false);
                  onCancel();
                }}
                className="min-h-[44px] text-xs font-bold text-platform-danger disabled:opacity-50"
              >
                Ha, bekor qilinsin
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="min-h-[44px] text-xs font-semibold text-platform-muted underline-offset-2 hover:underline"
            >
              Bekor qilish
            </button>
          ))}
      </div>
    </li>
  );
}
