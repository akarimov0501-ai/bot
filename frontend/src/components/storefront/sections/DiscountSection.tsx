import type { Product } from '@/types';
import { formatPrice } from '@/data/mock';
import { ProductImage } from './ProductSection';

/** Sababi yozilgan chegirmali mahsulotlar: menyudan oldin, yonga suriladigan qatorda. */
export function DiscountSection({
  products,
  onInspect,
}: {
  products: Product[];
  onInspect?: (p: Product) => void;
}) {
  const discounted = products.filter(
    (p) => p.is_available && p.discount_text && Number(p.compare_at_price ?? 0) > p.price,
  );
  if (discounted.length === 0) return null;

  return (
    <section aria-labelledby="discount-section-title" className="pt-3.5">
      <h2
        id="discount-section-title"
        className="mb-3 px-4 text-base font-extrabold tracking-tight sm:text-lg"
      >
        Arzonlashtirilgan
      </h2>
      <div className="no-scrollbar scroll-x-strip flex snap-x gap-2.5 overflow-x-auto scroll-px-4 px-4">
        {discounted.map((p) => {
          const oldPrice = Number(p.compare_at_price);
          return (
            <button
              key={p.id}
              type="button"
              disabled={!onInspect}
              onClick={() => onInspect?.(p)}
              className="flex w-40 shrink-0 snap-start flex-col overflow-hidden rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] text-left shadow-sm transition enabled:hover:border-[var(--shop-primary)] enabled:active:scale-[0.99]"
            >
              <span className="relative block aspect-[4/3] w-full overflow-hidden bg-[var(--shop-surface-2)]">
                <ProductImage product={p} />
                <span className="absolute bottom-2 left-2 rounded-full bg-[#B85D3B] px-2 py-0.5 text-xs font-extrabold tabular-nums text-white shadow">
                  -{Math.round(((oldPrice - p.price) / oldPrice) * 100)}%
                </span>
              </span>
              <span className="flex flex-1 flex-col p-2.5">
                <span className="line-clamp-1 text-sm font-bold">{p.name}</span>
                <span className="mt-0.5 line-clamp-2 text-xs leading-snug text-[var(--shop-muted)]">
                  {p.discount_text}
                </span>
                <span className="mt-auto pt-2 text-sm font-extrabold tabular-nums text-[var(--shop-primary)]">
                  {formatPrice(p.price)}
                </span>
                <span className="text-xs tabular-nums text-[var(--shop-muted)] line-through">
                  {formatPrice(oldPrice)}
                </span>
              </span>
            </button>
          );
        })}
        <span aria-hidden="true" className="w-2 shrink-0" />
      </div>
    </section>
  );
}
