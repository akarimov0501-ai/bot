import type { Category, Product } from '@/types';
import { useTheme } from '@/context/ThemeContext';
import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/data/mock';
import { haptic } from '@/sdk/telegram';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { MinusIcon, PlusIcon, TrashIcon, XIcon } from '@/components/ui/icons';
import { ProductImage } from './ProductSection';

export function ProductDetailSheet({
  product,
  category,
  addLabel,
  onClose,
}: {
  product: Product;
  category: Category | null;
  addLabel?: string;
  onClose: () => void;
}) {
  const { add, items, setQty } = useCart();
  const { cssVars } = useTheme();
  const inCart = items.find((i) => i.product.id === product.id);
  const unavailable = !product.is_available;

  return (
    <BottomSheet
      open
      onClose={onClose}
      ariaLabelledBy="product-detail-title"
      style={cssVars}
    >
      <div className="relative aspect-[16/10] w-full shrink-0 bg-[var(--shop-surface-2)]">
        <ProductImage
          product={product}
          className={unavailable ? 'grayscale-[45%]' : ''}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[var(--shop-bg)] via-transparent to-black/40" />
        <div className="pointer-events-none absolute inset-x-0 top-2.5 flex justify-center sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-white/40 backdrop-blur" />
        </div>
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur-md transition hover:bg-black/75 active:scale-95"
          aria-label="Yopish"
        >
          <XIcon className="text-sm" />
        </button>
        <div className="absolute bottom-3 left-4 flex flex-wrap items-center gap-1.5">
          {category && (
            <span className="rounded-full border border-white/15 bg-black/55 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-md">
              {category.emoji ? `${category.emoji} ` : ''}
              {category.name}
            </span>
          )}
          {product.unit && (
            <span className="rounded-full border border-white/15 bg-black/55 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-md">
              {product.unit}
            </span>
          )}
        </div>
      </div>

      <div className="overflow-y-auto px-5 pb-5 pt-2">
        <div className="flex items-start justify-between gap-3">
          <h2 id="product-detail-title" className="text-xl font-extrabold tracking-tight">
            {product.name}
          </h2>
          <div className="shrink-0 text-right">
            <span className="inline-block whitespace-nowrap rounded-xl bg-[var(--shop-primary-soft)] px-2.5 py-1 text-base font-extrabold tabular-nums text-[var(--shop-primary)]">
              {formatPrice(product.price)}
            </span>
            {product.compare_at_price != null && Number(product.compare_at_price) > product.price && (
              <div className="mt-0.5 flex items-center justify-end gap-1.5 text-xs">
                <span className="tabular-nums line-through text-[var(--shop-muted)]">
                  {formatPrice(Number(product.compare_at_price))}
                </span>
                <span className="rounded-full bg-[#B85D3B] px-1.5 py-0.5 text-[10px] font-bold text-white">
                  -{Math.round(((Number(product.compare_at_price) - product.price) / Number(product.compare_at_price)) * 100)}%
                </span>
              </div>
            )}
          </div>
        </div>
        {product.description && (
          <p className="mt-2.5 text-sm leading-relaxed text-[var(--shop-muted)]">
            {product.description}
          </p>
        )}

        <div className="mt-5">
          {unavailable ? (
            <Button block size="lg" disabled variant="soft">
              Hozircha mavjud emas
            </Button>
          ) : inCart ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3 rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-2">
                <button
                  type="button"
                  onClick={() => {
                    setQty(product.id, inCart.quantity - 1);
                    haptic('impact');
                  }}
                  className="grid h-11 w-11 place-items-center rounded-[calc(var(--shop-radius)*0.75)] bg-[var(--shop-surface-2)] text-[var(--shop-text)] transition active:scale-95"
                  aria-label="Kamaytirish"
                >
                  {inCart.quantity === 1 ? (
                    <TrashIcon className="text-sm text-[var(--shop-danger)]" />
                  ) : (
                    <MinusIcon />
                  )}
                </button>
                <div className="text-center">
                  <div className="text-sm font-extrabold tabular-nums">
                    {inCart.quantity} ta savatda
                  </div>
                  <div className="text-xs font-bold tabular-nums text-[var(--shop-primary)]">
                    {formatPrice(product.price * inCart.quantity)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setQty(product.id, inCart.quantity + 1);
                    haptic('impact');
                  }}
                  className="grid h-11 w-11 place-items-center rounded-[calc(var(--shop-radius)*0.75)] bg-[var(--shop-primary)] text-[var(--shop-on-primary)] transition active:scale-95"
                  aria-label="Ko'paytirish"
                >
                  <PlusIcon />
                </button>
              </div>
              <Button block size="md" variant="soft" onClick={onClose}>
                Menyuga qaytish
              </Button>
            </div>
          ) : (
            <Button
              block
              size="lg"
              onClick={() => {
                add(product);
                haptic('impact');
                onClose();
              }}
            >
              <PlusIcon />
              {addLabel || 'Savatga'} · {formatPrice(product.price)}
            </Button>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}

