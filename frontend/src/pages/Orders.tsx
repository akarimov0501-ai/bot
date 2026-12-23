import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  ApiError,
  fetchLedgerOrdersApi,
  fetchShopAnalyticsApi,
  fetchShopOrdersApi,
  mapApiOrderToUi,
  updateOrderStatusApi,
  type ShopAnalyticsOut,
} from '@/api/client';
import { OrderDebtSheet } from '@/components/debts/OrderDebtSheet';
import { getActiveShopSlug, loadOrders, updateOrderStatus } from '@/data/shopStore';
import { demoShop, formatPrice } from '@/data/mock';
import { haptic } from '@/sdk/telegram';
import {
  ArrowLeftIcon,
  BookIcon,
  CardIcon,
  CashIcon,
  CheckIcon,
  ClockIcon,
  ImageIcon,
  MapPinIcon,
  PackageIcon,
  PhoneIcon,
  RotateCcwIcon,
  SearchIcon,
  SlidersIcon,
  StoreIcon,
  XIcon,
} from '@/components/ui/icons';
import { useFeature } from '@/utils/features';
import { resolveAppRole } from '@/utils/role';
import type { Order, OrderStatus } from '@/types';

const statusMeta: Record<OrderStatus, { label: string; className: string }> = {
  new: { label: 'Yangi', className: 'bg-[#102542] text-[#EEF2F5] border-[#102542]' },
  accepted: { label: 'Qabul qilindi', className: 'bg-[#D7E5E2] text-[#102542] border-[#1A6B72]/30' },
  preparing: { label: 'Tayyorlanmoqda', className: 'bg-[#C98A2C]/15 text-[#8A5A10] border-[#C98A2C]/40' },
  on_the_way: { label: "Yo'lda", className: 'bg-[#1A6B72]/15 text-[#1A6B72] border-[#1A6B72]/35' },
  completed: { label: 'Yakunlandi', className: 'bg-[#1A6B72] text-white border-[#1A6B72]' },
  cancelled: { label: 'Bekor qilindi', className: 'bg-[#B85D3B]/12 text-[#8C3B1E] border-[#B85D3B]/35' },
};

const filters: { key: OrderStatus | 'all'; label: string }[] = [
  { key: 'all', label: 'Barchasi' },
  { key: 'new', label: 'Yangi' },
  { key: 'accepted', label: 'Qabul qilindi' },
  { key: 'preparing', label: 'Tayyorlanmoqda' },
  { key: 'on_the_way', label: "Yo'lda" },
  { key: 'completed', label: 'Yakunlandi' },
  { key: 'cancelled', label: 'Bekor' },
];

function getNextAction(order: Order): { to: OrderStatus; label: string } | undefined {
  switch (order.status) {
    case 'new':
      return { to: 'accepted', label: 'Qabul qilish' };
    case 'accepted':
      return { to: 'preparing', label: 'Tayyorlashga olish' };
    case 'preparing':
      return order.pickup_type === 'pickup'
        ? { to: 'completed', label: 'Topshirildi' }
        : { to: 'on_the_way', label: "Yo'lga chiqarish" };
    case 'on_the_way':
      return { to: 'completed', label: 'Yetkazildi' };
    default:
      return undefined;
  }
}

function formatWhen(iso: string): string {
  try {
    return new Date(iso).toLocaleString('uz-UZ', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function Orders() {
  const { slug } = useParams<{ slug?: string }>();
  const location = useLocation();

  useEffect(() => {
    resolveAppRole(location.search, 'seller');
  }, [location.search]);
  const activeSlug = slug || getActiveShopSlug() || demoShop.slug;
  const debtLedgerEnabled = useFeature('debt_ledger');
  const debtRemindersEnabled = useFeature('debt_reminders') && debtLedgerEnabled;
  // Nasiyaga yozilgan buyurtmalar; ruxsat bo'lmasa (operator), null qoladi va tugma ko'rinmaydi
  const [ledgerOrderIds, setLedgerOrderIds] = useState<Set<number> | null>(null);
  const [canAddToLedger, setCanAddToLedger] = useState(false);
  const [debtOrder, setDebtOrder] = useState<Order | null>(null);
  const [notice, setNotice] = useState('');
  const closeDebtOrder = useCallback(() => setDebtOrder(null), []);
  const [orders, setOrders] = useState<Order[]>(() => loadOrders(activeSlug));
  const [viewMode, setViewMode] = useState<'orders' | 'analytics'>('orders');
  const [analyticsPeriod, setAnalyticsPeriod] = useState<'7d' | '30d'>('7d');
  const [analytics, setAnalytics] = useState<ShopAnalyticsOut | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [filter, setFilter] = useState<OrderStatus | 'all'>('all');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const reloadOrders = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const list = await fetchShopOrdersApi(activeSlug);
        setOrders(list.map(mapApiOrderToUi));
        setErrorMsg('');
      } catch (e) {
        if (e instanceof ApiError && (!silent || e.status === 403)) {
          setErrorMsg(e.message);
        }
      } finally {
        if (!silent) setRefreshing(false);
      }
    },
    [activeSlug],
  );

  useEffect(() => {
    setOrders(loadOrders(activeSlug));
    reloadOrders(true);
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') reloadOrders(true);
    }, 20000);
    return () => window.clearInterval(id);
  }, [activeSlug, reloadOrders]);

  useEffect(() => {
    setLedgerOrderIds(null);
    if (!debtRemindersEnabled) return;
    let active = true;
    fetchLedgerOrdersApi(activeSlug)
      .then((ledger) => {
        if (!active) return;
        setLedgerOrderIds(new Set(ledger.order_ids));
        setCanAddToLedger(ledger.can_add);
      })
      .catch(() => {
        /* Nasiya tugmasisiz ham buyurtmalar ishlayveradi */
      });
    return () => {
      active = false;
    };
  }, [activeSlug, debtRemindersEnabled]);

  useEffect(() => {
    if (viewMode !== 'analytics') return;
    let active = true;
    setAnalyticsLoading(true);
    fetchShopAnalyticsApi(activeSlug, analyticsPeriod)
      .then((res) => {
        if (!active) return;
        setAnalytics(res);
      })
      .catch((e) => {
        if (!active) return;
        if (e instanceof ApiError) setErrorMsg(e.message);
      })
      .finally(() => {
        if (active) setAnalyticsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeSlug, viewMode, analyticsPeriod]);

  const newCount = useMemo(() => orders.filter((o) => o.status === 'new').length, [orders]);
  const totalRevenue = useMemo(
    () => orders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.total, 0),
    [orders],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (filter !== 'all' && o.status !== filter) return false;
      if (q) {
        const hay = `${o.number} ${o.customer_name} ${o.customer_phone}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [orders, filter, query]);

  const changeStatus = async (id: number, status: OrderStatus) => {
    setErrorMsg('');
    const prevOrders = orders;
    setOrders(updateOrderStatus(id, status, activeSlug));
    haptic(status === 'cancelled' ? 'warning' : 'success');
    try {
      await updateOrderStatusApi(activeSlug, id, status);
    } catch (e) {
      if (e instanceof ApiError) {
        setOrders(prevOrders);
        setErrorMsg(e.message);
      }
    }
  };

  return (
    <div className="min-h-[100dvh] bg-platform-bg text-platform-ink pb-[calc(5rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 border-b border-platform-border bg-platform-bg/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to={`/constructor/${activeSlug}`}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-platform-border bg-platform-surface text-platform-ink transition hover:border-platform-ink"
              aria-label="Konstruktorga qaytish"
            >
              <ArrowLeftIcon className="text-sm" />
            </Link>
            <div>
              <h1 className="font-display text-lg font-extrabold tracking-tight">Buyurtmalar</h1>
              <p className="text-xs text-[#465A73]">
                {newCount > 0 ? `${newCount} ta yangi buyurtma kutilmoqda` : "Barcha buyurtmalar ko'rib chiqilgan"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => reloadOrders(false)}
              disabled={refreshing}
              className="grid h-11 w-11 place-items-center rounded-md border border-platform-border bg-platform-surface text-platform-ink transition hover:border-platform-ink disabled:opacity-50"
              aria-label="Yangilash"
              title="Buyurtmalarni yangilash"
            >
              <RotateCcwIcon className={`text-sm ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            {debtLedgerEnabled && (
              <Link
                to={`/debts/${activeSlug}`}
                className="grid h-11 w-11 place-items-center rounded-md border border-platform-border bg-platform-surface text-platform-ink transition hover:border-platform-ink"
                aria-label="Nasiya daftari"
                title="Nasiya daftari"
              >
                <BookIcon className="text-sm" />
              </Link>
            )}
            <Link
              to={`/constructor/${activeSlug}`}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md bg-platform-ink px-3.5 py-2 text-xs font-semibold text-platform-bg transition hover:bg-platform-brand"
              aria-label="Konstruktor"
            >
              <SlidersIcon className="text-sm" />
              {/* Daftar tugmasi bor paytda yozuv telefon ekraniga sig'maydi */}
              <span className={debtLedgerEnabled ? 'hidden sm:inline' : ''}>Konstruktor</span>
            </Link>
          </div>
        </div>

        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 pb-2.5 sm:px-6">
          <div className="inline-flex rounded-md border border-[#102542]/12 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('orders')}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'orders'
                  ? 'bg-[#102542] text-white'
                  : 'text-[#465A73] hover:text-[#102542]'
              }`}
            >
              Buyurtmalar ({orders.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('analytics')}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === 'analytics'
                  ? 'bg-[#1A6B72] text-white'
                  : 'text-[#465A73] hover:text-[#102542]'
              }`}
            >
              Analitika
            </button>
          </div>
          {viewMode === 'analytics' && (
            <div className="inline-flex rounded-md border border-[#102542]/12 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setAnalyticsPeriod('7d')}
                className={`rounded px-2.5 py-1 text-xs font-semibold transition ${
                  analyticsPeriod === '7d'
                    ? 'bg-[#102542] text-white'
                    : 'text-[#465A73] hover:text-[#102542]'
                }`}
              >
                7 kun
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsPeriod('30d')}
                className={`rounded px-2.5 py-1 text-xs font-semibold transition ${
                  analyticsPeriod === '30d'
                    ? 'bg-[#102542] text-white'
                    : 'text-[#465A73] hover:text-[#102542]'
                }`}
              >
                30 kun
              </button>
            </div>
          )}
        </div>

        {viewMode === 'orders' && (
          <div className="no-scrollbar mx-auto flex max-w-4xl gap-2 overflow-x-auto px-4 pb-3 sm:px-6">
            {filters.map((f) => {
              const count =
                f.key === 'all' ? orders.length : orders.filter((o) => o.status === f.key).length;
              const active = filter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFilter(f.key)}
                  className={`shrink-0 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#1A6B72] text-white'
                      : 'border border-[#102542]/12 bg-white text-[#465A73] hover:text-[#102542]'
                  }`}
                >
                  {f.label}
                  {count > 0 && <span className="ml-1.5 opacity-80 tabular-nums">{count}</span>}
                </button>
              );
            })}
          </div>
        )}
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-md border border-platform-danger/40 bg-platform-danger-soft px-4 py-3 text-xs font-medium text-platform-danger"
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg('')}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-md hover:bg-platform-danger/10"
              aria-label="Xatolikni yopish"
            >
              <XIcon className="text-xs" />
            </button>
          </div>
        )}

        {notice && (
          <p
            role="status"
            className="rounded-md border border-platform-border bg-platform-surface px-4 py-3 text-xs font-semibold text-platform-success"
          >
            {notice}
          </p>
        )}

        {viewMode === 'analytics' ? (
          <div className="space-y-4">
            {analyticsLoading && !analytics ? (
              <div className="rounded-lg border border-platform-border bg-white p-8 text-center text-sm text-[#465A73]">
                Analitika yuklanmoqda...
              </div>
            ) : analytics ? (
              <>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-lg border border-[#102542]/12 bg-white p-3.5">
                    <div className="text-[11px] font-medium text-[#465A73]">Jami tushum</div>
                    <div className="mt-1 font-display text-base font-extrabold tabular-nums text-[#1A6B72]">
                      {formatPrice(Number(analytics.total_revenue))}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#102542]/12 bg-white p-3.5">
                    <div className="text-[11px] font-medium text-[#465A73]">Buyurtmalar</div>
                    <div className="mt-1 font-display text-base font-extrabold tabular-nums text-[#102542]">
                      {analytics.orders_count} ta
                    </div>
                    <div className="text-[10px] text-[#465A73]">
                      Yakunlandi: {analytics.completed_orders_count}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#102542]/12 bg-white p-3.5">
                    <div className="text-[11px] font-medium text-[#465A73]">O&apos;rtacha chek</div>
                    <div className="mt-1 font-display text-base font-extrabold tabular-nums text-[#102542]">
                      {formatPrice(Number(analytics.average_check))}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#102542]/12 bg-white p-3.5">
                    <div className="text-[11px] font-medium text-[#465A73]">Bekor ulushi</div>
                    <div className="mt-1 font-display text-base font-extrabold tabular-nums text-[#B85D3B]">
                      {analytics.cancelled_rate}%
                    </div>
                    <div className="text-[10px] text-[#465A73]">
                      {analytics.cancelled_orders_count} ta bekor
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-[#102542]/12 bg-white p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold text-[#102542]">
                      Kunlik tushum ({analytics.period === '7d' ? 'oxirgi 7 kun' : 'oxirgi 30 kun'})
                    </h2>
                  </div>
                  {(() => {
                    const maxRev = Math.max(
                      1,
                      ...analytics.daily.map((d) => Number(d.revenue)),
                    );
                    return (
                      <div className="flex h-36 items-end gap-1.5 overflow-x-auto pb-1">
                        {analytics.daily.map((d) => {
                          const rev = Number(d.revenue);
                          const pct = Math.max(rev > 0 ? 8 : 2, Math.round((rev / maxRev) * 100));
                          return (
                            <div
                              key={d.date}
                              className="flex min-w-[20px] flex-1 flex-col items-center justify-end gap-1"
                              title={`${d.date}: ${formatPrice(rev)} (${d.orders_count} ta)`}
                            >
                              <div
                                className="w-full rounded-t bg-[#1A6B72] transition-all"
                                style={{ height: `${pct}%`, opacity: rev > 0 ? 1 : 0.2 }}
                              />
                              <span className="text-[9px] tabular-nums text-[#465A73]">
                                {d.date.slice(8)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>

                <div className="rounded-lg border border-[#102542]/12 bg-white p-4">
                  <h2 className="mb-3 font-display text-sm font-bold text-[#102542]">
                    Top-10 mahsulotlar
                  </h2>
                  {analytics.top_products.length === 0 ? (
                    <p className="text-xs text-[#465A73]">
                      Ushbu davrda sotilgan mahsulotlar hali yo&apos;q.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#102542]/8">
                      {analytics.top_products.map((tp, idx) => (
                        <div
                          key={`${tp.product_id ?? tp.product_name}-${idx}`}
                          className="flex items-center justify-between gap-3 py-2 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="grid h-6 w-6 shrink-0 place-items-center rounded bg-[#EEF2F5] font-bold tabular-nums text-[#102542]">
                              {idx + 1}
                            </span>
                            <span className="truncate font-semibold text-[#102542]">
                              {tp.product_name}
                            </span>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="font-bold tabular-nums text-[#1A6B72]">
                              {formatPrice(Number(tp.revenue))}
                            </div>
                            <div className="text-[10px] text-[#465A73]">{tp.quantity} ta</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="rounded-lg border border-platform-border bg-white p-8 text-center text-sm text-[#465A73]">
                Analitika ma&apos;lumotlari mavjud emas.
              </div>
            )}
          </div>
        ) : (
          <>
            {orders.length > 0 && (
          <div className="grid gap-3 rounded-lg border border-platform-border bg-platform-surface-2 p-4 sm:grid-cols-12 sm:items-center">
            <div className="relative sm:col-span-6">
              <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-platform-muted" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Buyurtma raqami, mijoz ismi yoki telefon bo'yicha qidirish"
                placeholder="Raqam, mijoz ismi yoki telefon"
                className="min-h-[44px] w-full rounded-md border border-platform-border bg-platform-surface py-2.5 pl-9 pr-3.5 text-base text-platform-ink placeholder:text-platform-muted/75 focus:border-platform-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-platform-brand/25 sm:text-sm"
              />
            </div>

            <div className="grid grid-cols-3 gap-3 sm:col-span-6">
              <div className="rounded-md bg-white px-3 py-2">
                <div className="text-[11px] text-[#465A73]">Jami</div>
                <div className="font-display text-base font-bold tabular-nums">{orders.length}</div>
              </div>
              <div className="rounded-md bg-white px-3 py-2">
                <div className="text-[11px] text-[#465A73]">Yangi</div>
                <div className="font-display text-base font-bold tabular-nums text-[#1A6B72]">{newCount}</div>
              </div>
              <div className="rounded-md bg-white px-3 py-2">
                <div className="text-[11px] text-[#465A73]">Tushum</div>
                <div className="truncate font-display text-sm font-bold tabular-nums text-[#102542]">
                  {formatPrice(totalRevenue)}
                </div>
              </div>
            </div>
          </div>
        )}

        {visible.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#102542]/25 bg-white/80 px-6 py-16 text-center">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-md bg-[#D7E5E2] text-[#1A6B72]">
              <PackageIcon className="text-xl" />
            </div>
            <h2 className="mt-4 font-display text-lg font-bold text-[#102542]">Buyurtmalar yo'q</h2>
            <p className="mx-auto mt-1.5 max-w-xs text-sm text-[#465A73]">
              Mijozlar vitrinadan buyurtma bergach, ular shu yerda ko'rinadi.
            </p>
            <Link
              to={`/shop/${activeSlug}`}
              className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#102542] px-5 py-2.5 text-xs font-semibold text-[#EEF2F5] transition hover:bg-[#1A6B72]"
            >
              <StoreIcon /> Vitrinani ochish
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {visible.map((order) => {
              const meta = statusMeta[order.status];
              const action = getNextAction(order);
              const expanded = expandedId === order.id;
              return (
                <article
                  key={order.id}
                  className="overflow-hidden rounded-lg border border-[#102542]/12 bg-white"
                >
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setExpandedId(expanded ? null : order.id)}
                    className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition hover:bg-platform-bg/60"
                  >
                    <span className="grid h-10 w-12 shrink-0 place-items-center rounded-md bg-[#EEF2F5] font-display text-sm font-bold tabular-nums text-[#102542]">
                      #{order.number}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-[#102542]">
                        {order.customer_name}
                      </span>
                      <span className="block text-xs text-[#465A73]">
                        {formatWhen(order.created_at)}, {order.items.length} ta mahsulot,{' '}
                        {order.pickup_type === 'pickup' ? 'olib ketish' : 'yetkazib berish'}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-bold tabular-nums text-[#102542]">
                        {formatPrice(order.total)}
                      </span>
                      <span
                        className={`mt-1 inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.className}`}
                      >
                        {meta.label}
                      </span>
                    </span>
                  </button>

                  {expanded && (
                    <div className="border-t border-[#102542]/10 bg-[#EEF2F5]/40 px-4 py-4">
                      <div className="grid gap-5 sm:grid-cols-2">
                        <div className="space-y-2 text-xs">
                          <h3 className="font-display text-sm font-bold text-[#102542]">Mahsulotlar</h3>
                          {order.items.map(({ product, quantity, discount_info }) => (
                            <div key={product.id} className="flex items-center justify-between gap-2">
                              <span className="min-w-0 text-[#465A73]">
                                <span className="block truncate">
                                  {product.name} × {quantity}
                                </span>
                                {discount_info && (
                                  <span className="block break-words text-platform-warning">
                                    {discount_info}
                                  </span>
                                )}
                              </span>
                              <span className="shrink-0 font-semibold tabular-nums text-[#102542]">
                                {formatPrice(product.price * quantity)}
                              </span>
                            </div>
                          ))}
                          {(order.discount_amount ?? 0) > 0 && (
                            <div className="flex items-center justify-between gap-2 text-[#1A6B72]">
                              <span>
                                Chegirma{order.promocode_code ? ` (${order.promocode_code})` : ''}
                              </span>
                              <span className="font-semibold tabular-nums">
                                -{formatPrice(order.discount_amount ?? 0)}
                              </span>
                            </div>
                          )}
                          {(order.delivery_fee ?? 0) > 0 && (
                            <div className="flex items-center justify-between gap-2 text-[#465A73]">
                              <span>Yetkazib berish</span>
                              <span className="font-semibold tabular-nums">
                                +{formatPrice(order.delivery_fee ?? 0)}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between border-t border-[#102542]/12 pt-2 text-sm font-bold text-[#102542]">
                            <span>Jami</span>
                            <span className="tabular-nums text-[#1A6B72]">{formatPrice(order.total)}</span>
                          </div>
                        </div>

                        <div className="space-y-2 text-xs">
                          <h3 className="font-display text-sm font-bold text-[#102542]">Mijoz va yetkazish</h3>
                          <p>
                            <a
                              href={`tel:${order.customer_phone.replace(/[^+\d]/g, '')}`}
                              className="inline-flex items-center gap-1.5 font-semibold text-[#1A6B72] hover:underline"
                            >
                              <PhoneIcon /> {order.customer_phone}
                            </a>
                          </p>
                          {order.pickup_type === 'delivery' ? (
                            <>
                              {order.address && (
                                <p className="flex items-start gap-1.5 text-[#465A73]">
                                  <MapPinIcon className="mt-0.5 shrink-0 text-[#1A6B72]" />
                                  <span>{order.address}</span>
                                </p>
                              )}
                              {order.latitude != null && order.longitude != null && (
                                <a
                                  href={`https://maps.google.com/?q=${order.latitude},${order.longitude}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-semibold text-[#1A6B72] hover:underline"
                                >
                                  <MapPinIcon /> Xaritada ko'rish
                                </a>
                              )}
                            </>
                          ) : (
                            <p className="flex items-center gap-1.5 text-[#465A73]">
                              <StoreIcon /> Do'kondan olib ketadi
                            </p>
                          )}
                          {order.delivery_time && (
                            <p className="flex items-center gap-1.5 text-[#465A73]">
                              <ClockIcon className="text-[#1A6B72]" />
                              <span>{formatWhen(order.delivery_time)}</span>
                            </p>
                          )}
                          <p className="flex items-center gap-1.5 text-[#465A73]">
                            {order.payment_method === 'cash' ? (
                              <>
                                <CashIcon className="text-[#1A6B72]" /> Naqd pul
                              </>
                            ) : (
                              <>
                                <CardIcon className="text-[#1A6B72]" /> Kartaga o'tkazma
                              </>
                            )}
                          </p>
                          {order.note && (
                            <p className="rounded-md border border-[#102542]/12 bg-white px-3 py-2 text-[#102542]">
                              {order.note}
                            </p>
                          )}
                          {/^(https?:\/\/|\/|data:image\/)/.test(order.payment_receipt_url ?? '') && (
                            <a
                              href={order.payment_receipt_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-md border border-[#102542]/15 bg-white px-3 py-1.5 font-semibold text-[#102542] hover:border-[#1A6B72]"
                            >
                              <ImageIcon /> Chekni ko'rish
                            </a>
                          )}
                        </div>
                      </div>

                      {(action || order.status !== 'cancelled') && (
                        <div className="mt-4 flex flex-wrap gap-2">
                          {action && (
                            <button
                              type="button"
                              onClick={() => changeStatus(order.id, action.to)}
                              className="inline-flex items-center gap-1.5 rounded-md bg-[#102542] px-4 py-2 text-xs font-semibold text-[#EEF2F5] transition hover:bg-[#1A6B72]"
                            >
                              <CheckIcon /> {action.label}
                            </button>
                          )}
                          {order.status !== 'cancelled' && order.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => changeStatus(order.id, 'cancelled')}
                              className="inline-flex items-center gap-1.5 rounded-md border border-[#B85D3B]/40 bg-white px-4 py-2 text-xs font-semibold text-[#8C3B1E] transition hover:bg-[#B85D3B]/10"
                            >
                              <XIcon /> Bekor qilish
                            </button>
                          )}
                          {order.status === 'completed' &&
                            ledgerOrderIds &&
                            (ledgerOrderIds.has(order.id) ? (
                              <Link
                                to={`/debts/${activeSlug}`}
                                className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-platform-brand"
                              >
                                <BookIcon /> Nasiyaga yozilgan
                              </Link>
                            ) : canAddToLedger && (
                              <button
                                type="button"
                                onClick={() => {
                                  setNotice('');
                                  setDebtOrder(order);
                                }}
                                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-platform-border bg-white px-4 text-xs font-semibold text-platform-ink transition hover:border-platform-ink"
                              >
                                <BookIcon /> Nasiyaga yozish
                              </button>
                            ))}
                          {order.status === 'completed' && (
                            <p className="self-center text-xs text-[#465A73]">
                              Buyurtma yakunlandi — yakuniy holat.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
          </>
        )}
      </main>

      {debtOrder && (
        <OrderDebtSheet
          slug={activeSlug}
          order={debtOrder}
          onClose={closeDebtOrder}
          onSaved={({ debtor }) => {
            setLedgerOrderIds((ids) => new Set(ids).add(debtOrder.id));
            setNotice(`Nasiyaga yozildi: ${debtor.name}, qoldiq ${formatPrice(Number(debtor.balance))}`);
            setDebtOrder(null);
          }}
        />
      )}
    </div>
  );
}
