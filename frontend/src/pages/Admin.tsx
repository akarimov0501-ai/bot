import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ApiError,
  adminManualTopupApi,
  adminSetFeatureModeApi,
  adminSetShopVisibilityApi,
  fetchAdminAuditLogsApi,
  fetchAdminFeaturesApi,
  fetchAdminShopsApi,
  fetchAdminStatsApi,
  type AdminAuditTx,
  type AdminFeatureRow,
  type AdminShopRow,
  type AdminStatsOut,
  type FeatureMode,
} from '@/api/client';
import { formatPrice } from '@/data/mock';
import { ArrowLeftIcon, RotateCcwIcon, SearchIcon } from '@/components/ui/icons';
import { resetFeatureCache } from '@/utils/features';

const FEATURE_MODE_LABELS: { mode: FeatureMode; label: string }[] = [
  { mode: 'off', label: "O'chiq" },
  { mode: 'admin', label: 'Faqat admin' },
  { mode: 'all', label: 'Hammaga' },
];

export default function Admin() {
  const [stats, setStats] = useState<AdminStatsOut | null>(null);
  const [shops, setShops] = useState<AdminShopRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditTx[]>([]);
  const [features, setFeatures] = useState<AdminFeatureRow[] | null>(null);
  const [featureBusy, setFeatureBusy] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Manual top-up form
  const [tgId, setTgId] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [topupBusy, setTopupBusy] = useState(false);

  const loadAll = useCallback(async (query?: string) => {
    setLoading(true);
    setError('');
    try {
      const [st, sh, logs, feats] = await Promise.all([
        fetchAdminStatsApi(),
        fetchAdminShopsApi(query),
        fetchAdminAuditLogsApi(),
        fetchAdminFeaturesApi(),
      ]);
      setStats(st);
      setShops(sh);
      setAuditLogs(logs);
      setFeatures(feats);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Admin ma'lumotlarini yuklab bo'lmadi");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleToggleVisibility = async (row: AdminShopRow) => {
    setError('');
    setNotice('');
    try {
      const updated = await adminSetShopVisibilityApi(
        row.id,
        !row.is_public,
        row.is_public ? 'Admin tomonidan katalogdan yashirildi' : 'Admin tomonidan tiklandi',
      );
      setShops((prev) => prev.map((s) => (s.id === row.id ? updated : s)));
      setNotice(
        updated.is_public
          ? `${updated.name} katalogda qayta ko'rsatildi`
          : `${updated.name} katalogdan yashirildi`,
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Holatni o'zgartirib bo'lmadi");
    }
  };

  const handleFeatureMode = async (row: AdminFeatureRow, mode: FeatureMode) => {
    if (row.mode === mode) return;
    setFeatureBusy(row.key);
    setError('');
    setNotice('');
    try {
      const updated = await adminSetFeatureModeApi(row.key, mode);
      resetFeatureCache();
      setFeatures((prev) => prev?.map((f) => (f.key === row.key ? updated : f)) ?? prev);
      const label = FEATURE_MODE_LABELS.find((m) => m.mode === updated.mode)?.label;
      setNotice(`${updated.name}: ${label}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Funksiya holatini o'zgartirib bo'lmadi");
    } finally {
      setFeatureBusy(null);
    }
  };

  const handleTopup = async () => {
    const idNum = Number(tgId.trim());
    const amtNum = Number(amount.trim());
    if (!idNum || !amtNum || amtNum <= 0 || reason.trim().length < 3) {
      setError("Telegram ID, summa va sababni (kamida 3 belgi) to'liq kiriting");
      return;
    }
    setTopupBusy(true);
    setError('');
    setNotice('');
    try {
      const tx = await adminManualTopupApi({
        telegram_id: idNum,
        amount: amtNum,
        reason: reason.trim(),
      });
      setAuditLogs((prev) => [tx, ...prev]);
      setTgId('');
      setAmount('');
      setReason('');
      setNotice(`${tx.user_name} balansiga ${formatPrice(Number(tx.amount))} qo'shildi`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Balansni to'ldirib bo'lmadi");
    } finally {
      setTopupBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-platform-bg text-platform-ink pb-12">
      <header className="sticky top-0 z-30 border-b border-platform-border bg-platform-bg/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/catalog"
              className="grid h-10 w-10 place-items-center rounded-md border border-platform-border bg-platform-surface text-platform-ink hover:border-platform-ink"
              aria-label="Katalogga qaytish"
            >
              <ArrowLeftIcon className="text-sm" />
            </Link>
            <div>
              <h1 className="font-display text-lg font-extrabold tracking-tight">
                Super-Admin Paneli
              </h1>
              <p className="text-xs text-[#465A73]">
                Platforma statistikasi, moderatsiya va moliyaviy audit
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => loadAll(search)}
            disabled={loading}
            className="grid h-10 w-10 place-items-center rounded-md border border-platform-border bg-platform-surface text-platform-ink hover:border-platform-ink disabled:opacity-50"
            aria-label="Yangilash"
          >
            <RotateCcwIcon className={`text-sm ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-platform-danger/40 bg-platform-danger-soft px-4 py-3 text-xs font-semibold text-platform-danger"
          >
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-lg border border-[#1A6B72]/30 bg-[#D7E5E2] px-4 py-3 text-xs font-semibold text-[#102542]">
            {notice}
          </div>
        )}

        {stats && (
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <KpiCard label="Foydalanuvchilar" value={`${stats.total_users}`} />
            <KpiCard
              label="Do'konlar"
              value={`${stats.total_shops}`}
              sub={`Ochiq: ${stats.public_shops}`}
            />
            <KpiCard
              label="PRO / Trial"
              value={`${stats.active_pro_shops} / ${stats.active_trial_shops}`}
              sub={`Sub-botlar: ${stats.active_custom_bots}`}
            />
            <KpiCard
              label="Umumiy GMV"
              value={formatPrice(Number(stats.total_gmv))}
              sub={`${stats.total_orders} ta buyurtma`}
              accent
            />
          </section>
        )}

        {/* Funksiyalarni yoqish / o'chirish */}
        {features && (
          <section className="rounded-lg border border-platform-border bg-white p-4">
            <h2 className="font-display text-sm font-bold text-[#102542]">Funksiyalar</h2>
            {features.length === 0 ? (
              <p className="mt-2 text-xs text-[#465A73]">
                Sinovdagi funksiya yo&apos;q. Yangi funksiya qo&apos;shilganda shu yerda chiqadi va
                avval faqat sizga ko&apos;rinadi.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[#102542]/10">
                {features.map((f) => (
                  <div
                    key={f.key}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 basis-48">
                      <div className="font-bold text-[#102542]">{f.name}</div>
                      {f.description && (
                        <div className="mt-0.5 text-[11px] text-[#465A73]">{f.description}</div>
                      )}
                    </div>
                    <div
                      role="group"
                      aria-label={`${f.name} holati`}
                      className="flex shrink-0 overflow-hidden rounded-md border border-platform-border"
                    >
                      {FEATURE_MODE_LABELS.map(({ mode, label }) => (
                        <button
                          key={mode}
                          type="button"
                          aria-pressed={f.mode === mode}
                          disabled={featureBusy !== null}
                          onClick={() => handleFeatureMode(f, mode)}
                          className={`min-h-10 px-3 text-xs font-semibold transition disabled:opacity-60 ${
                            f.mode === mode
                              ? 'bg-[#102542] text-white'
                              : 'bg-white text-[#465A73] hover:bg-[#EEF2F5]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Qo'lda balans to'ldirish */}
        <section className="rounded-lg border border-platform-border bg-white p-4">
          <h2 className="font-display text-sm font-bold text-[#102542]">
            Qo&apos;lda balans to&apos;ldirish (Audit log bilan)
          </h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-4">
            <input
              type="number"
              placeholder="Telegram ID"
              value={tgId}
              onChange={(e) => setTgId(e.target.value)}
              className="rounded-md border border-platform-border bg-platform-bg/40 px-3 py-2 text-xs text-platform-ink focus:border-platform-brand focus:outline-none"
            />
            <input
              type="number"
              placeholder="Summa (so'm)"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="rounded-md border border-platform-border bg-platform-bg/40 px-3 py-2 text-xs text-platform-ink focus:border-platform-brand focus:outline-none"
            />
            <input
              type="text"
              placeholder="Sabab (masalan: Bank o'tkazma #12)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="rounded-md border border-platform-border bg-platform-bg/40 px-3 py-2 text-xs text-platform-ink focus:border-platform-brand focus:outline-none"
            />
            <button
              type="button"
              disabled={topupBusy}
              onClick={handleTopup}
              className="rounded-md bg-[#102542] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1A6B72] disabled:opacity-50"
            >
              {topupBusy ? 'Bajarilmoqda...' : "To'ldirish"}
            </button>
          </div>
        </section>

        {/* Barcha do'konlar */}
        <section className="rounded-lg border border-platform-border bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-sm font-bold text-[#102542]">
              Barcha do&apos;konlar ({shops.length})
            </h2>
            <div className="relative w-full sm:w-64">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#465A73]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') loadAll(search);
                }}
                placeholder="Nom, slug yoki ega bo'yicha..."
                className="w-full rounded-md border border-platform-border bg-platform-bg/40 py-2 pl-8 pr-3 text-xs text-platform-ink focus:border-platform-brand focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-3 divide-y divide-[#102542]/10">
            {shops.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/shop/${s.slug}`}
                      className="font-bold text-[#102542] hover:text-[#1A6B72] hover:underline"
                    >
                      {s.name}
                    </Link>
                    <span className="rounded bg-[#EEF2F5] px-1.5 py-0.5 font-mono text-[10px] text-[#465A73]">
                      /{s.slug}
                    </span>
                    <span className="rounded bg-[#D7E5E2] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#1A6B72]">
                      {s.effective_plan}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#465A73]">
                    {s.owner_name} (ID: {s.owner_telegram_id}) · {s.region}, {s.district} ·{' '}
                    {s.products_count} mahsulot · {s.orders_count} buyurtma
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleVisibility(s)}
                  className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    s.is_public
                      ? 'border border-[#B85D3B]/40 bg-white text-[#8C3B1E] hover:bg-[#B85D3B]/10'
                      : 'bg-[#1A6B72] text-white hover:bg-[#102542]'
                  }`}
                >
                  {s.is_public ? 'Katalogdan yashirish' : 'Katalogga chiqarish'}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Audit log */}
        <section className="rounded-lg border border-platform-border bg-white p-4">
          <h2 className="font-display text-sm font-bold text-[#102542]">
            Oxirgi moliyaviy tranzaksiyalar (Audit)
          </h2>
          <div className="mt-3 divide-y divide-[#102542]/10">
            {auditLogs.map((tx) => (
              <div key={tx.id} className="flex items-center justify-between gap-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-[#102542]">
                    {tx.user_name}{' '}
                    <span className="font-normal text-[#465A73]">(ID: {tx.telegram_id})</span>
                  </div>
                  <div className="truncate text-[11px] text-[#465A73]">{tx.description}</div>
                </div>
                <div className="shrink-0 text-right">
                  <div
                    className={`font-bold tabular-nums ${
                      Number(tx.amount) >= 0 ? 'text-[#1A6B72]' : 'text-[#8C3B1E]'
                    }`}
                  >
                    {Number(tx.amount) >= 0 ? '+' : ''}
                    {formatPrice(Number(tx.amount))}
                  </div>
                  <div className="text-[10px] uppercase text-[#465A73]">{tx.tx_type}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  accent = false,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-lg border border-platform-border bg-white p-3.5">
      <div className="text-[11px] font-medium text-[#465A73]">{label}</div>
      <div
        className={`mt-1 font-display text-base font-extrabold tabular-nums ${
          accent ? 'text-[#1A6B72]' : 'text-[#102542]'
        }`}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 text-[10px] text-[#465A73]">{sub}</div>}
    </div>
  );
}
