import type { Product } from '@/types';
import { ProductCard } from './ProductSection';

/** Sababi ko'rsatilgan chegirmali mahsulotlar: menyu tepasida, yonga suriladi. */
export function DealsSection({
  products,
  addLabel,
  interactive,
  onInspect,
}: {
  products: Product[];
  addLabel?: string;
  interactive: boolean;
  onInspect?: (p: Product) => void;
}) {
  if (products.length === 0) return null;
  return (
    <section aria-labelledby="deals-title" className="pt-3.5">
      <h2 id="deals-title" className="mb-3 px-4 text-base font-extrabold tracking-tight sm:text-lg">
        Arzonlashtirilgan
      </h2>
      <div className="no-scrollbar flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-1">
        {products.map((p) => (
          <div key={p.id} className="flex w-44 shrink-0 snap-start [&>article]:w-full">
            <ProductCard
              product={p}
              layout="grid_2"
              addLabel={addLabel}
              interactive={interactive}
              onInspect={onInspect}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
