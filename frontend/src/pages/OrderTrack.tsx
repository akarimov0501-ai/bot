import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError, trackOrderApi, type TrackedOrder } from '@/api/client';
import { formatPrice } from '@/data/mock';
import { OrderItemDiscount } from '@/components/ui/OrderItemDiscount';
import { statusMeta } from '@/data/orderStatus';
import { ArrowLeftIcon, CheckIcon, CopyIcon } from '@/components/ui/icons';

const REFRESH_MS = 20_000;

/** Telegramsiz xaridor uchun buyurtma holati (sotuvchi domenida, maxfiy havola orqali). */
export default function OrderTrack() {
  const { token = '' } = useParams<{ token: string }>();
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      setOrder(await trackOrderApi(token));
      setError('');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Holatni yangilab bo'lmadi. Internetingizni tekshiring.",
      );
    }
  }, [token]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, REFRESH_MS);
    return () => window.clearInterval(id);
  }, [load]);

  const handleCopy = () => {
    navigator.clipboard
      ?.writeText(window.location.href)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => {});
  };

  const meta = order ? statusMeta[order.status] : null;

  return (
    <div className="min-h-[100dvh] bg-platform-bg px-4 py-4 text-platform-ink">
      <main className="mx-auto max-w-[480px] space-y-4">
        <Link to="/" className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold">
          <ArrowLeftIcon className="text-sm" /> Do'konga qaytish
        </Link>

        {error && (
          <p
            role="alert"
            className="rounded-md border border-platform-danger/40 bg-platform-danger-soft px-4 py-3 text-sm text-platform-danger"
          >
            {error}
          </p>
        )}
        {!order && !error && <p role="status">Yuklanmoqda...</p>}

        {order && meta && (
          <>
            <section className="rounded-lg border border-[#102542]/12 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 className="font-display text-lg font-extrabold">Buyurtma #{order.order_number}</h1>
                <span
                  aria-live="polite"
                  className={`rounded-md border px-2.5 py-1 text-sm font-semibold ${meta.className}`}
                >
                  {meta.label}
                </span>
              </div>
              <p className="mt-1 text-sm text-[#465A73]">
                {order.pickup_type === 'pickup' ? 'Olib ketish' : 'Yetkazib berish'} ·{' '}
                {order.payment_method === 'cash' ? 'Naqd pul' : "Kartaga o'tkazma"}
              </p>
              <p className="mt-2 text-xs text-[#465A73]">Holat shu sahifada o'zi yangilanib turadi.</p>
            </section>

            <section className="space-y-2 rounded-lg border border-[#102542]/12 bg-white p-4 text-sm">
              {order.items.map((item) => (
                <div key={item.id}>
                  <Line
                    label={`${item.product_name}${item.unit ? ` (${item.unit})` : ''} × ${item.quantity}`}
                    value={formatPrice(Number(item.line_total))}
                  />
                  <OrderItemDiscount text={item.discount_text} />
                </div>
              ))}
              {Number(order.discount_amount) > 0 && (
                <Line label="Chegirma" value={`-${formatPrice(Number(order.discount_amount))}`} />
              )}
              {Number(order.delivery_fee) > 0 && (
                <Line label="Yetkazib berish" value={formatPrice(Number(order.delivery_fee))} />
              )}
              <div className="border-t border-[#102542]/10 pt-2 font-bold">
                <Line label="Jami" value={formatPrice(Number(order.total_amount))} />
              </div>
            </section>

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-[#102542]/15 bg-white text-sm font-semibold hover:border-[#1A6B72]"
            >
              {copied ? <CheckIcon /> : <CopyIcon />}
              {copied ? 'Nusxalandi' : 'Havolani nusxalash'}
            </button>
          </>
        )}
      </main>
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="min-w-0 break-words">{label}</span>
      <span className="shrink-0 tabular-nums">{value}</span>
    </div>
  );
}
