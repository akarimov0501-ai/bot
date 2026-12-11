import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError, fetchShopOrdersApi, mapApiOrderToUi, updateOrderStatusApi } from '@/api/client';
import { getActiveShopSlug, loadOrders, updateOrderStatus } from '@/data/shopStore';
import { demoShop, formatPrice } from '@/data/mock';
import { haptic } from '@/sdk/telegram';
import {
  ArrowLeftIcon,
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
import type { Order, OrderStatus } from '@/types';

const statusMeta: Record<OrderStatus, { label: string; className: string }> = {
  new: { label: 'Yangi', className: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35' },
  accepted: { label: 'Qabul qilindi', className: 'bg-sky-500/15 text-sky-300 border-sky-500/35' },
  preparing: { label: 'Tayyorlanmoqda', className: 'bg-amber-500/15 text-amber-300 border-amber-500/35' },
  on_the_way: { label: "Yo'lda", className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' },
  cancelled: { label: 'Bekor qilindi', className: 'bg-rose-500/15 text-rose-300 border-rose-500/35' },
};

const filters: { key: OrderStatus | 'all'; label: string }[] = [
  { key: 'all', label: 'Barchasi' },
  { key: 'new', label: 'Yangi' },
  { key: 'accepted', label: 'Qabul qilindi' },
  { key: 'preparing', label: 'Tayyorlanmoqda' },
  { key: 'on_the_way', label: "Yo'lda" },
  { key: 'cancelled', label: 'Bekor' },
];

const nextActions: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  new: { to: 'accepted', label: 'Qabul qilish' },
  accepted: { to: 'preparing', label: 'Tayyorlashga olish' },
  preparing: { to: 'on_the_way', label: "Yo'lga chiqarish" },
};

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
  const activeSlug = slug || getActiveShopSlug() || demoShop.slug;
  const [orders, setOrders] = useState<Order[]>(() => loadOrders(activeSlug));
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
        if (e instanceof ApiError && !silent) {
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
    <div className="min-h-screen bg-[#09090B] text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#09090B]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3">
            <Link
              to={`/constructor/${activeSlug}`}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-zinc-900 text-zinc-300 transition hover:border-white/20 hover:text-white"
              aria-label="Konstruktorga qaytish"
            >
              <ArrowLeftIcon className="text-sm" />
            </Link>
            <div>
              <h1 className="text-sm font-extrabold tracking-tight sm:text-base">Buyurtmalar</h1>
              <p className="text-[11px] text-zinc-500">
                {newCount > 0 ? `${newCount} ta yangi buyurtma` : "Barchasi ko'rib chiqilgan"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => reloadOrders(false)}
              disabled={refreshing}
              className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-zinc-900 text-zinc-300 transition hover:border-white/20 hover:text-white disabled:opacity-50"
              aria-label="Yangilash"
              title="Buyurtmalarni yangilash"
            >
              <RotateCcwIcon className={`text-sm ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <Link
              to={`/constructor/${activeSlug}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-white/20 hover:text-white"
            >
              <SlidersIcon className="text-sm text-indigo-400" /> Konstruktor
            </Link>
          </div>
        </div>

        <div className="no-scrollbar mx-auto flex max-w-3xl gap-1.5 overflow-x-auto px-4 pb-3">
          {filters.map((f) => {
            const count =
              f.key === 'all' ? orders.length : orders.filter((o) => o.status === f.key).length;
            return (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  filter === f.key
                    ? 'bg-indigo-500 text-white'
                    : 'border border-white/10 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {f.label}
                {count > 0 && <span className="ml-1.5 opacity-75 tabular-nums">{count}</span>}
              </button>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-4 py-5">
        {errorMsg && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg('')} aria-label="Yopish">
              <XIcon className="text-xs" />
            </button>
          </div>
        )}

        {orders.length > 0 && (
          <>
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-zinc-500" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buyurtma raqami, mijoz ismi yoki telefon bo'yicha qidirish..."
                className="w-full rounded-xl border border-white/10 bg-zinc-900/70 py-2.5 pl-9 pr-3.5 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-indigo-500"
              />
            </div>
            <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-3.5">
              <div className="text-[11px] font-semibold text-zinc-500">Jami</div>
              <div className="mt-1 text-lg font-extrabold tabular-nums">{orders.length}</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-3.5">
              <div className="text-[11px] font-semibold text-zinc-500">Yangi</div>
              <div className="mt-1 text-lg font-extrabold tabular-nums text-indigo-400">{newCount}</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-zinc-900/70 p-3.5">
              <div className="text-[11px] font-semibold text-zinc-500">Tushum</div>
              <div className="mt-1 truncate text-sm font-extrabold tabular-nums text-emerald-400 sm:text-base">
                {formatPrice(totalRevenue)}
              </div>
            </div>
          </div>
          </>
        )}

        {visible.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-zinc-900/50 px-6 py-20 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-white/10 bg-zinc-900 text-zinc-400">
              <PackageIcon className="text-2xl" />
            </div>
            <h2 className="mt-4 text-base font-extrabold">Buyurtmalar yo'q</h2>
            <p className="mx-auto mt-1.5 max-w-xs text-xs leading-relaxed text-zinc-500">
              Mijozlar vitrindan buyurtma bergach, ular shu yerda ko'rinadi. Chekni sinash uchun
              do'kon vitrini orqali buyurtma berib ko'ring.
            </p>
            <Link
              to={`/shop/${activeSlug}`}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-400"
            >
              <StoreIcon /> Vitrinni ochish
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {visible.map((order) => {
              const meta = statusMeta[order.status];
              const action = nextActions[order.status];
              const expanded = expandedId === order.id;
              return (
                <article
                  key={order.id}
                  className="overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/75"
                >
                  <button
                    onClick={() => setExpandedId(expanded ? null : order.id)}
                    className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.02]"
                  >
                    <span className="grid h-10 w-12 shrink-0 place-items-center rounded-xl border border-white/10 bg-zinc-950 font-mono text-sm font-bold text-indigo-300">
                      #{order.number}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{order.customer_name}</span>
                      <span className="block text-xs text-zinc-500">
                        {formatWhen(order.created_at)} · {order.items.length} ta ·{' '}
                        {order.pickup_type === 'pickup' ? 'Olib ketish' : 'Yetkazish'}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-extrabold tabular-nums text-emerald-400">
                        {formatPrice(order.total)}
                      </span>
                      <span
                        className={`mt-1 inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.className}`}
                      >
                        {meta.label}
                      </span>
                    </span>
                  </button>

                  {expanded && (
                    <div className="border-t border-white/10 px-4 py-4">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-2 text-xs">
                          <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                            Mahsulotlar
                          </h3>
                          {order.items.map(({ product, quantity }) => (
                            <div key={product.id} className="flex items-center justify-between gap-2">
                              <span className="min-w-0 truncate text-zinc-300">
                                {product.name} × {quantity}
                              </span>
                              <span className="shrink-0 font-semibold tabular-nums text-zinc-200">
                                {formatPrice(product.price * quantity)}
                              </span>
                            </div>
                          ))}
                          <div className="flex items-center justify-between border-t border-white/10 pt-2 text-sm font-bold">
                            <span>Jami</span>
                            <span className="tabular-nums text-emerald-400">{formatPrice(order.total)}</span>
                          </div>
                        </div>

                        <div className="space-y-2 text-xs">
                          <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                            Mijoz va yetkazish
                          </h3>
                          <p>
                            <a
                              href={`tel:${order.customer_phone.replace(/[^+\d]/g, '')}`}
                              className="inline-flex items-center gap-1.5 font-semibold text-sky-400 hover:underline"
                            >
                              <PhoneIcon /> {order.customer_phone}
                            </a>
                          </p>
                          {order.pickup_type === 'delivery' ? (
                            <>
                              {order.address && (
                                <p className="flex items-start gap-1.5 text-zinc-300">
                                  <MapPinIcon className="mt-0.5 shrink-0 text-zinc-400" />
                                  <span>{order.address}</span>
                                </p>
                              )}
                              {order.latitude != null && order.longitude != null && (
                                <a
                                  href={`https://maps.google.com/?q=${order.latitude},${order.longitude}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-semibold text-sky-400 hover:underline"
                                >
                                  <MapPinIcon /> Xaritada ko'rish
                                </a>
                              )}
                            </>
                          ) : (
                            <p className="flex items-center gap-1.5 text-zinc-400">
                              <StoreIcon /> Do'kondan olib ketadi
                            </p>
                          )}
                          {order.delivery_time && (
                            <p className="flex items-center gap-1.5 text-zinc-300">
                              <ClockIcon className="text-zinc-400" />
                              <span>{formatWhen(order.delivery_time)}</span>
                            </p>
                          )}
                          <p className="flex items-center gap-1.5 text-zinc-300">
                            {order.payment_method === 'cash' ? (
                              <>
                                <CashIcon className="text-emerald-400" /> Naqd pul
                              </>
                            ) : (
                              <>
                                <CardIcon className="text-sky-400" /> Kartaga o'tkazma
                              </>
                            )}
                          </p>
                          {order.note && (
                            <p className="rounded-xl border border-white/10 bg-zinc-950/60 px-3 py-2 text-zinc-300">
                              {order.note}
                            </p>
                          )}
                          {order.payment_receipt_url && (
                            <a
                              href={order.payment_receipt_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-1.5 font-semibold text-zinc-300 hover:text-white"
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
                              onClick={() => changeStatus(order.id, action.to)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-indigo-400"
                            >
                              <CheckIcon /> {action.label}
                            </button>
                          )}
                          {order.status !== 'cancelled' && order.status !== 'on_the_way' && (
                            <button
                              onClick={() => changeStatus(order.id, 'cancelled')}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20"
                            >
                              <XIcon /> Bekor qilish
                            </button>
                          )}
                          {order.status === 'on_the_way' && (
                            <p className="self-center text-xs text-zinc-500">
                              Buyurtma yetkazilmoqda — yakuniy holat.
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
      </main>
    </div>
  );
}
