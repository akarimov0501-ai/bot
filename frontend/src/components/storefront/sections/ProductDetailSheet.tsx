import { useMemo, useRef, useState } from 'react';
import type { Category, Product } from '@/types';
import { useTheme } from '@/context/ThemeContext';
import { useCart } from '@/context/CartContext';
import { formatIsoDate } from '@/data/discounts';
import { formatPrice } from '@/data/mock';
import { haptic } from '@/sdk/telegram';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { MinusIcon, PlusIcon, TagIcon, TrashIcon, XIcon } from '@/components/ui/icons';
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
  const hasDiscount = Number(product.compare_at_price ?? 0) > product.price;

  const gallery = useMemo(() => {
    const urls = Array.isArray(product.image_urls)
      ? product.image_urls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      : [];
    if (urls.length > 0) return urls;
    return product.image_url ? [product.image_url] : [];
  }, [product.image_urls, product.image_url]);

  const [activeIdx, setActiveIdx] = useState(0);
  const touchStartX = useRef<number | null>(null);
  const safeIdx = gallery.length > 0 ? Math.min(activeIdx, gallery.length - 1) : 0;

  const goPrev = () => {
    if (gallery.length <= 1) return;
    setActiveIdx((prev) => (prev - 1 + gallery.length) % gallery.length);
  };
  const goNext = () => {
    if (gallery.length <= 1) return;
    setActiveIdx((prev) => (prev + 1) % gallery.length);
  };

  return (
    <BottomSheet
      open
      onClose={onClose}
      ariaLabelledBy="product-detail-title"
      style={cssVars}
    >
      <div
        className="relative aspect-[16/10] w-full shrink-0 overflow-hidden bg-[var(--shop-surface-2)]"
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartX.current === null || gallery.length <= 1) return;
          const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
          const delta = endX - touchStartX.current;
          touchStartX.current = null;
          if (Math.abs(delta) > 36) {
            if (delta < 0) goNext();
            else goPrev();
          }
        }}
      >
        {gallery.length > 0 ? (
          <img
            src={gallery[safeIdx]}
            alt={product.name}
            className={`h-full w-full object-cover ${unavailable ? 'grayscale-[45%]' : ''}`}
          />
        ) : (
          <ProductImage
            product={product}
            className={unavailable ? 'grayscale-[45%]' : ''}
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[var(--shop-bg)] via-transparent to-black/40" />
        <div className="pointer-events-none absolute inset-x-0 top-2.5 flex justify-center sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-white/40 backdrop-blur" />
        </div>
        {gallery.length > 1 && (
          <>
            <span className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/55 px-2.5 py-1 text-[11px] font-bold tabular-nums text-white backdrop-blur-md">
              {safeIdx + 1} / {gallery.length}
            </span>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Oldingi rasm"
              className="absolute left-2.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-black/50 text-base font-bold text-white backdrop-blur-md transition hover:bg-black/75 active:scale-95"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Keyingi rasm"
              className="absolute right-2.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-black/50 text-base font-bold text-white backdrop-blur-md transition hover:bg-black/75 active:scale-95"
            >
              ›
            </button>
          </>
        )}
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

      {gallery.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto px-5 pt-2.5">
          {gallery.map((url, idx) => (
            <button
              key={`${url}-${idx}`}
              type="button"
              onClick={() => setActiveIdx(idx)}
              aria-label={`Rasm ${idx + 1}`}
              className={`h-12 w-12 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                idx === safeIdx
                  ? 'border-[var(--shop-primary)] opacity-100'
                  : 'border-transparent opacity-60 hover:opacity-90'
              }`}
            >
              <img src={url} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}

      <div className="overflow-y-auto px-5 pb-5 pt-2">
        <div className="flex items-start justify-between gap-3">
          <h2 id="product-detail-title" className="text-xl font-extrabold tracking-tight">
            {product.name}
          </h2>
          <div className="shrink-0 text-right">
            <span className="inline-block whitespace-nowrap rounded-xl bg-[var(--shop-primary-soft)] px-2.5 py-1 text-base font-extrabold tabular-nums text-[var(--shop-primary)]">
              {formatPrice(product.price)}
            </span>
            {hasDiscount && (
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
        {hasDiscount && (product.discount_text || product.discount_ends_on) && (
          <div className="mt-3 flex items-start gap-2 rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-3 text-sm">
            <TagIcon className="mt-0.5 shrink-0 text-[var(--shop-primary)]" />
            <div className="min-w-0 break-words">
              {product.discount_text && (
                <p>
                  <span className="font-bold">Nega arzon:</span> {product.discount_text}
                </p>
              )}
              {product.discount_ends_on && (
                <p className="text-[var(--shop-muted)]">
                  Chegirma {formatIsoDate(product.discount_ends_on)} gacha
                </p>
              )}
            </div>
          </div>
        )}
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

