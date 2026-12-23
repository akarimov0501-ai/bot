import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  ApiError,
  exportDebtsApi,
  fetchDebtsApi,
  type DebtEntryKind,
  type DebtorDetail,
  type DebtorItem,
  type DebtSummary,
} from '@/api/client';
import { DebtorSheet } from '@/components/debts/DebtorSheet';
import { EntrySheet } from '@/components/debts/EntrySheet';
import { FormError, errorText, formatDate, primaryButtonClass } from '@/components/debts/shared';
import { ArrowLeftIcon, PlusIcon, SearchIcon } from '@/components/ui/icons';
import { formatPrice } from '@/data/mock';
import { useFeature } from '@/utils/features';
import { resolveAppRole } from '@/utils/role';

type Filter = 'active' | 'overdue' | 'all';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'active', label: 'Qarzdorlar' },
  { key: 'overdue', label: "Muddati o'tgan" },
  { key: 'all', label: 'Hammasi' },
];

type Sheet =
  | { type: 'entry'; kind: DebtEntryKind; debtor?: DebtorItem }
  | { type: 'debtor'; id: number; detail?: DebtorDetail };

export default function Debts() {
  const { slug = '' } = useParams<{ slug: string }>();
  const location = useLocation();
  const [summary, setSummary] = useState<DebtSummary | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('active');
  const [query, setQuery] = useState('');
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const remindersEnabled = useFeature('debt_reminders');
  const extras = remindersEnabled && Boolean(summary?.pro_active);
  const [exportState, setExportState] = useState<'idle' | 'busy' | 'sent'>('idle');

  useEffect(() => {
    resolveAppRole(location.search, 'seller');
  }, [location.search]);

  const load = useCallback(async () => {
    try {
      setSummary(await fetchDebtsApi(slug));
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Daftarni yuklab bo'lmadi");
    }
  }, [slug]);

  useEffect(() => {
    load();
  }, [load]);

  const exportExcel = async () => {
    setExportState('busy');
    setError('');
    try {
      await exportDebtsApi(slug);
      setExportState('sent');
    } catch (e) {
      setError(errorText(e));
      setExportState('idle');
    }
  };

  const closeSheet = useCallback(() => setSheet(null), []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (summary?.debtors ?? []).filter((d) => {
      if (filter === 'active' && Number(d.balance) <= 0) return false;
      if (filter === 'overdue' && Number(d.overdue_amount) <= 0) return false;
      return !q || d.name.toLowerCase().includes(q) || (d.phone ?? '').includes(q);
    });
  }, [summary, filter, query]);

  const overdue = Number(summary?.overdue_amount ?? 0);

  return (
    <div className="min-h-[100dvh] bg-platform-bg text-platform-ink pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 border-b border-platform-border bg-platform-bg/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3 sm:px-6">
          <Link
            to={`/orders/${slug}`}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-platform-border bg-platform-surface transition hover:border-platform-ink"
            aria-label="Buyurtmalarga qaytish"
          >
            <ArrowLeftIcon className="text-sm" />
          </Link>
          <h1 className="font-display text-lg font-extrabold tracking-tight">Nasiya daftari</h1>
          {extras && (summary?.debtors.length ?? 0) > 0 && (
            <button
              type="button"
              disabled={exportState === 'busy'}
              onClick={exportExcel}
              className="ml-auto min-h-[44px] shrink-0 rounded-md border border-platform-border bg-platform-surface px-3.5 text-xs font-semibold transition hover:border-platform-ink disabled:opacity-50"
            >
              {exportState === 'busy' ? 'Yuborilmoqda...' : 'Excel'}
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-4 py-5 sm:px-6">
        <FormError message={error} />
        {exportState === 'sent' && (
          <p
            role="status"
            className="rounded-md border border-platform-border bg-platform-surface px-3.5 py-2.5 text-xs font-semibold text-platform-success"
          >
            Excel fayl bot bilan chatingizga yuborildi.
          </p>
        )}
        {!summary && !error && <p className="text-sm text-platform-muted">Yuklanmoqda...</p>}

        {summary && (
          <>
            <section className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-platform-border bg-platform-surface p-3.5">
                <div className="text-xs font-medium text-platform-muted">Jami qarz</div>
                <div className="mt-1 font-display text-lg font-extrabold tabular-nums">
                  {formatPrice(Number(summary.total_balance))}
                </div>
                <div className="text-xs text-platform-muted">{summary.active_debtors} ta mijoz</div>
              </div>
              <div className="rounded-lg border border-platform-border bg-platform-surface p-3.5">
                <div className="text-xs font-medium text-platform-muted">Muddati o&apos;tgan</div>
                <div
                  className={`mt-1 font-display text-lg font-extrabold tabular-nums ${
                    overdue > 0 ? 'text-platform-danger' : ''
                  }`}
                >
                  {formatPrice(overdue)}
                </div>
              </div>
            </section>

            {summary.debtors.length > 0 && (
              <>
                <div className="relative">
                  <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-platform-muted" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label="Mijoz qidirish"
                    placeholder="Ism yoki telefon"
                    className="min-h-[48px] w-full rounded-md border border-platform-border bg-platform-surface pl-10 pr-3.5 text-base focus:border-platform-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-platform-brand/40 sm:text-sm"
                  />
                </div>
                <div className="flex gap-2">
                  {FILTERS.map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      aria-pressed={filter === f.key}
                      onClick={() => setFilter(f.key)}
                      className={`min-h-[44px] rounded-md px-3.5 text-xs font-semibold transition ${
                        filter === f.key
                          ? 'bg-platform-brand text-white'
                          : 'border border-platform-border bg-platform-surface text-platform-muted'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </>
            )}

            {visible.length > 0 ? (
              <ul className="divide-y divide-platform-border overflow-hidden rounded-lg border border-platform-border bg-platform-surface">
                {visible.map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => setSheet({ type: 'debtor', id: d.id })}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-platform-subtle"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold">{d.name}</span>
                        <DueLabel debtor={d} />
                      </span>
                      <span className="shrink-0 text-sm font-bold tabular-nums">
                        {formatPrice(Number(d.balance))}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-lg border border-platform-border bg-platform-surface p-6 text-center text-sm text-platform-muted">
                {summary.debtors.length === 0
                  ? "Daftar bo'sh. Birinchi nasiyani pastdagi tugma bilan yozing."
                  : 'Bunday mijoz topilmadi.'}
              </p>
            )}
            {remindersEnabled && !extras && (
              <div className="rounded-lg border border-platform-border bg-platform-surface p-4 text-xs text-platform-muted">
                <p>
                  Mijozga eslatma yuborish, nasiya chegarasi, buyurtmani nasiyaga o&apos;tkazish va
                  Excel fayl PRO tarifda ishlaydi.
                </p>
                <Link
                  to={`/constructor/${slug}?tab=bot`}
                  className="inline-flex min-h-[44px] items-center font-semibold text-platform-brand"
                >
                  Tarifni ko&apos;rish
                </Link>
              </div>
            )}
          </>
        )}
      </main>

      {summary && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-platform-border bg-platform-bg/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-md">
          <button
            type="button"
            onClick={() => setSheet({ type: 'entry', kind: 'debt' })}
            className={`${primaryButtonClass} mx-auto flex w-full max-w-2xl`}
          >
            <PlusIcon /> Nasiya yozish
          </button>
        </div>
      )}

      {sheet?.type === 'entry' && (
        <EntrySheet
          slug={slug}
          kind={sheet.kind}
          debtor={sheet.debtor}
          debtors={summary?.debtors ?? []}
          onClose={closeSheet}
          onSaved={(detail) => {
            setSheet({ type: 'debtor', id: detail.debtor.id, detail });
            load();
          }}
        />
      )}
      {sheet?.type === 'debtor' && (
        <DebtorSheet
          key={sheet.id}
          slug={slug}
          debtorId={sheet.id}
          initial={sheet.detail}
          extras={extras}
          onClose={closeSheet}
          onChanged={load}
          onAddEntry={(kind, debtor) => setSheet({ type: 'entry', kind, debtor })}
        />
      )}
    </div>
  );
}

function DueLabel({ debtor }: { debtor: DebtorItem }) {
  const overdue = Number(debtor.overdue_amount);
  if (overdue > 0) {
    return (
      <span className="block text-xs font-semibold tabular-nums text-platform-danger">
        Muddati o&apos;tgan: {formatPrice(overdue)}
      </span>
    );
  }
  if (debtor.next_due_date) {
    return (
      <span className="block text-xs text-platform-muted">
        Muddati: {formatDate(debtor.next_due_date)}
      </span>
    );
  }
  return debtor.phone ? (
    <span className="block text-xs tabular-nums text-platform-muted">{debtor.phone}</span>
  ) : null;
}
