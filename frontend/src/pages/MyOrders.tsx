import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, fetchMyOrdersApi, type ApiOrderOut } from '@/api/client';
import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/data/mock';
import { haptic } from '@/sdk/telegram';
import {
  ArrowLeftIcon,
  CardIcon,
  CashIcon,
  ClockIcon,
  MapPinIcon,
  PackageIcon,
  RotateCcwIcon,
  StoreIcon,
} from '@/components/ui/icons';
import type { OrderStatus } from '@/types';

const statusMeta: Record<OrderStatus, { label: string; className: string }> = {
  new: { label: 'Yangi', className: 'bg-[#102542] text-[#EEF2F5] border-[#102542]' },
  accepted: { label: 'Qabul qilindi', className: 'bg-[#D7E5E2] text-[#102542] border-[#1A6B72]/30' },
  preparing: { label: 'Tayyorlanmoqda', className: 'bg-[#C98A2C]/15 text-[#8A5A10] border-[#C98A2C]/40' },
  on_the_way: { label: "Yo'lda", className: 'bg-[#1A6B72]/15 text-[#1A6B72] border-[#1A6B72]/35' },
  completed: { label: 'Yakunlandi', className: 'bg-[#1A6B72] text-white border-[#1A6B72]' },
  cancelled: { label: 'Bekor qilindi', className: 'bg-[#B85D3B]/12 text-[#8C3B1E] border-[#B85D3B]/35' },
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

export default function MyOrders() {
  const navigate = useNavigate();
  const { setActiveShopId, add, setOpen } = useCart();
  const [orders, setOrders] = useState<ApiOrderOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const loadOrders = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const data = await fetchMyOrdersApi();
      setOrders(data);
      setErrorMsg('');
    } catch (e) {
      if (e instanceof ApiError) {
        setErrorMsg(
          e.status === 401
            ? "Buyurtmalaringizni ko'rish uchun Mini App'ni Telegram bot ichidan oching."
            : e.message,
        );
      } else {
        setErrorMsg("Buyurtmalarni yuklab bo'lmadi. Keyinroq qayta urinib ko'ring.");
      }
    } finally {
      setLoading(false);
      if (!silent) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadOrders(true);
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadOrders(true);
    }, 20000);
    return () => window.clearInterval(id);
  }, [loadOrders]);

  const handleReorder = (order: ApiOrderOut) => {
    if (!order.shop_slug) return;
    setActiveShopId(order.shop_id);
    for (const item of order.items) {
      if (!item.product_id) continue;
      add(
        {
          id: item.product_id,
          shop_id: order.shop_id,
          name: item.product_name,
          price: Number(item.unit_price),
          unit: item.unit ?? undefined,
          is_available: true,
        },
        item.quantity,
      );
    }
    haptic('success');
    setOpen(true);
    navigate(`/shop/${order.shop_slug}`);
  };

  return (
    <div className="min-h-[100dvh] bg-platform-bg text-platform-ink pb-[calc(5rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 border-b border-platform-border bg-platform-bg/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              to="/catalog"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-platform-border bg-platform-surface text-platform-ink transition hover:border-platform-ink"
              aria-label="Katalogga qaytish"
            >
              <ArrowLeftIcon className="text-sm" />
            </Link>
            <div>
              <h1 className="font-display text-lg font-extrabold tracking-tight">Mening buyurtmalarim</h1>
              <p className="text-xs text-[#465A73]">Jonli holat va buyurtmalar tarixi</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => loadOrders(false)}
            disabled={refreshing}
            className="grid h-11 w-11 place-items-center rounded-md border border-platform-border bg-platform-surface text-platform-ink transition hover:border-platform-ink disabled:opacity-50"
            aria-label="Yangilash"
            title="Buyurtmalarni yangilash"
          >
            <RotateCcwIcon className={`text-sm ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-4 px-4 py-6 sm:px-6">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-md border border-platform-danger/40 bg-platform-danger-soft px-4 py-3 text-xs font-medium text-platform-danger"
          >
            {errorMsg}
          </div>
        )}

        {loading ? (
          <div className="space-y-3 animate-pulse">
            <div className="h-28 rounded-lg bg-white/80" />
            <div className="h-28 rounded-lg bg-white/80" />
          </div>
        ) : orders.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#102542]/25 bg-white/80 px-6 py-16 text-center">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-md bg-[#D7E5E2] text-[#1A6B72]">
              <PackageIcon className="text-xl" />
            </div>
            <h2 className="mt-4 font-display text-lg font-bold text-[#102542]">Hozircha buyurtmalar yo'q</h2>
            <p className="mx-auto mt-1.5 max-w-xs text-sm text-[#465A73]">
              Do'konlardan buyurtma bergach, ularning jonli holatini shu yerda kuzatishingiz mumkin.
            </p>
            <Link
              to="/catalog"
              className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#102542] px-5 py-2.5 text-xs font-semibold text-[#EEF2F5] transition hover:bg-[#1A6B72]"
            >
              <StoreIcon /> Katalogga o'tish
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => {
              const meta = statusMeta[order.status] ?? statusMeta.new;
              return (
                <article
                  key={order.id}
                  className="overflow-hidden rounded-lg border border-[#102542]/12 bg-white p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#102542]/10 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-[#EEF2F5] px-2 py-0.5 font-display text-xs font-bold tabular-nums text-[#102542]">
                          #{order.order_number}
                        </span>
                        {order.shop_slug ? (
                          <Link
                            to={`/shop/${order.shop_slug}`}
                            className="font-display text-sm font-bold text-[#102542] hover:text-[#1A6B72] hover:underline"
                          >
                            {order.shop_name || order.shop_slug}
                          </Link>
                        ) : (
                          <span className="font-display text-sm font-bold text-[#102542]">
                            Do'kon #{order.shop_id}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[#465A73]">
                        {formatWhen(order.created_at)} ·{' '}
                        {order.pickup_type === 'pickup' ? 'Olib ketish' : 'Yetkazib berish'}
                      </p>
                    </div>

                    <div className="text-right">
                      <div className="font-display text-sm font-bold tabular-nums text-[#102542]">
                        {formatPrice(Number(order.total_amount))}
                      </div>
                      <span
                        className={`mt-1 inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.className}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5 text-xs">
                    {order.items.map((it) => (
                      <div key={it.id} className="flex items-center justify-between gap-2">
                        <span className="min-w-0 text-[#465A73]">
                          <span className="block truncate">
                            {it.product_name}
                            {it.unit ? ` (${it.unit})` : ''} × {it.quantity}
                          </span>
                          {it.discount_info && (
                            <span className="block break-words text-platform-warning">{it.discount_info}</span>
                          )}
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums text-[#102542]">
                          {formatPrice(Number(it.line_total))}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#102542]/10 pt-3 text-xs text-[#465A73]">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        {order.payment_method === 'cash' ? (
                          <>
                            <CashIcon className="text-[#1A6B72]" /> Naqd
                          </>
                        ) : (
                          <>
                            <CardIcon className="text-[#1A6B72]" /> Karta
                          </>
                        )}
                      </span>
                      {order.address && (
                        <span className="inline-flex items-center gap-1">
                          <MapPinIcon className="text-[#1A6B72]" /> {order.address}
                        </span>
                      )}
                      {order.delivery_time && (
                        <span className="inline-flex items-center gap-1">
                          <ClockIcon className="text-[#1A6B72]" /> {formatWhen(order.delivery_time)}
                        </span>
                      )}
                    </div>

                    {order.shop_slug && (
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/shop/${order.shop_slug}`}
                          className="rounded-md border border-[#102542]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#102542] transition hover:border-[#1A6B72]"
                        >
                          Do'konga o'tish
                        </Link>
                        {order.items.some((i) => i.product_id != null) && (
                          <button
                            type="button"
                            onClick={() => handleReorder(order)}
                            className="rounded-md bg-[#102542] px-3 py-1.5 text-xs font-semibold text-[#EEF2F5] transition hover:bg-[#1A6B72]"
                          >
                            Qayta buyurtma berish
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
