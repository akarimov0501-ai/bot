import type { KeyboardEvent } from 'react';
import type { Category, LayoutMode, Product } from '@/types';
import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/data/mock';
import { haptic } from '@/sdk/telegram';
import { Button } from '@/components/ui/Button';
import { MinusIcon, PlusIcon, SearchIcon, StoreIcon, TagIcon, TrashIcon } from '@/components/ui/icons';

export function ProductSection({
  products,
  layout,
  addLabel,
  interactive,
  responsiveDesktop,
  activeCategory,
  hasFilter,
  onResetFilters,
  onInspect,
}: {
  products: Product[];
  layout: LayoutMode;
  addLabel?: string;
  interactive: boolean;
  responsiveDesktop: boolean;
  activeCategory: Category | null;
  hasFilter: boolean;
  onResetFilters: () => void;
  onInspect?: (p: Product) => void;
}) {
  const gridClass =
    layout === 'list_1'
      ? `grid grid-cols-1 gap-2.5 sm:gap-3 ${responsiveDesktop ? 'md:grid-cols-2 md:gap-3.5' : ''}`
      : layout === 'banner'
        ? `grid grid-cols-1 gap-3.5 ${responsiveDesktop ? 'md:grid-cols-2 md:gap-4' : ''}`
        : `grid grid-cols-2 gap-2.5 sm:gap-3 ${responsiveDesktop ? 'md:grid-cols-3 md:gap-4' : ''}`;

  return (
    <section id="products-section" className="scroll-mt-28 px-4 pt-3.5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-base font-extrabold tracking-tight sm:text-lg">
            {activeCategory
              ? `${activeCategory.emoji ? `${activeCategory.emoji} ` : ''}${activeCategory.name}`
              : 'Menyu'}
          </h2>
          <span className="shrink-0 rounded-full border border-[var(--shop-border)] bg-[var(--shop-card)] px-2 py-0.5 text-[11px] font-semibold text-[var(--shop-muted)] tabular-nums">
            {products.length} ta
          </span>
        </div>

        {hasFilter && (
          <button
            type="button"
            onClick={onResetFilters}
            className="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold text-[var(--shop-primary)] transition hover:bg-[var(--shop-primary-soft)]"
          >
            Hammasi
          </button>
        )}
      </div>

      {products.length === 0 ? (
        <div className="rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] px-4 py-12 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[var(--shop-surface-2)] text-[var(--shop-muted)]">
            <SearchIcon className="text-xl" />
          </div>
          <p className="mt-3 text-sm font-bold">Mahsulot topilmadi</p>
          <p className="mt-1 text-xs text-[var(--shop-muted)]">
            Boshqa kategoriya yoki qidiruv so‘zini tanlab ko‘ring.
          </p>
          {hasFilter && (
            <Button
              variant="soft"
              size="sm"
              className="mt-4"
              onClick={onResetFilters}
            >
              Filterni tozalash
            </Button>
          )}
        </div>
      ) : (
        <div className={gridClass}>
          {products.map((p) => (
            <ProductCard
              key={p.id}
              product={p}
              layout={layout}
              addLabel={addLabel}
              interactive={interactive}
              onInspect={onInspect}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export function ProductImage({
  product,
  className = '',
}: {
  product: Product;
  className?: string;
}) {
  if (product.image_url) {
    return (
      <img
        src={product.image_url}
        alt={product.name}
        loading="lazy"
        className={`h-full w-full object-cover ${className}`}
      />
    );
  }
  return (
    <div
      className={`grid h-full w-full place-items-center ${className}`}
      style={{
        background:
          'linear-gradient(135deg, color-mix(in srgb, var(--shop-primary) 30%, var(--shop-card)), var(--shop-surface-2))',
      }}
    >
      <StoreIcon className="text-3xl text-[var(--shop-primary)] opacity-75" />
    </div>
  );
}

export function ProductQtyControl({
  product,
  addLabel,
  mode = 'compact',
}: {
  product: Product;
  addLabel?: string;
  mode?: 'compact' | 'full' | 'button';
}) {
  const { add, items, setQty } = useCart();
  const inCart = items.find((i) => i.product.id === product.id);
  const unavailable = !product.is_available;

  if (unavailable) {
    return (
      <span className="inline-flex items-center rounded-full border border-[var(--shop-border)] bg-[var(--shop-surface-2)] px-2.5 py-1 text-[10px] font-semibold text-[var(--shop-muted)]">
        Tugadi
      </span>
    );
  }

  if (inCart) {
    if (mode === 'full') {
      return (
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex w-full items-center justify-between rounded-xl border border-[color-mix(in_srgb,var(--shop-primary)_35%,transparent)] bg-[var(--shop-primary-soft)] p-0.5"
        >
          <button
            type="button"
            onClick={() => {
              setQty(product.id, inCart.quantity - 1);
              haptic('impact');
            }}
            className="grid h-10 w-10 place-items-center rounded-[10px] bg-[var(--shop-card)] text-[var(--shop-text)] shadow-sm transition active:scale-95"
            aria-label={inCart.quantity === 1 ? "Savatdan o'chirish" : 'Kamaytirish'}
          >
            {inCart.quantity === 1 ? (
              <TrashIcon className="text-sm text-[var(--shop-danger)]" />
            ) : (
              <MinusIcon className="text-sm" />
            )}
          </button>
          <span className="text-xs font-extrabold tabular-nums text-[var(--shop-text)]">
            {inCart.quantity} ta
          </span>
          <button
            type="button"
            onClick={() => {
              setQty(product.id, inCart.quantity + 1);
              haptic('impact');
            }}
            className="grid h-10 w-10 place-items-center rounded-[10px] bg-[var(--shop-primary)] text-[var(--shop-on-primary)] shadow-sm transition hover:brightness-110 active:scale-95"
            aria-label="Ko'paytirish"
          >
            <PlusIcon className="text-sm" />
          </button>
        </div>
      );
    }

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center gap-0.5 rounded-full border border-[var(--shop-border)] bg-[var(--shop-bg)] p-0.5 shadow-sm"
      >
        <button
          type="button"
          onClick={() => {
            setQty(product.id, inCart.quantity - 1);
            haptic('impact');
          }}
          className="grid h-10 w-10 place-items-center rounded-full text-[var(--shop-text)] transition hover:bg-[var(--shop-surface-2)] active:scale-95"
          aria-label={inCart.quantity === 1 ? "Savatdan o'chirish" : 'Kamaytirish'}
        >
          {inCart.quantity === 1 ? (
            <TrashIcon className="text-sm text-[var(--shop-danger)]" />
          ) : (
            <MinusIcon className="text-sm" />
          )}
        </button>
        <span className="min-w-[1.35rem] text-center text-xs font-extrabold tabular-nums">
          {inCart.quantity}
        </span>
        <button
          type="button"
          onClick={() => {
            setQty(product.id, inCart.quantity + 1);
            haptic('impact');
          }}
          className="grid h-10 w-10 place-items-center rounded-full bg-[var(--shop-primary)] text-[var(--shop-on-primary)] transition hover:brightness-110 active:scale-95"
          aria-label="Ko'paytirish"
        >
          <PlusIcon className="text-sm" />
        </button>
      </div>
    );
  }

  if (mode === 'button') {
    return (
      <Button
        size="sm"
        onClick={(e) => {
          e.stopPropagation();
          add(product);
          haptic('impact');
        }}
      >
        <PlusIcon className="text-xs" />
        {addLabel || 'Savatga'}
      </Button>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        add(product);
        haptic('impact');
      }}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--shop-primary)] text-[var(--shop-on-primary)] shadow-[0_6px_16px_-4px_var(--shop-primary-glow)] transition hover:brightness-110 active:scale-90"
      aria-label={`${product.name} — ${addLabel ?? 'Savatga'}`}
    >
      <PlusIcon className="text-sm" />
    </button>
  );
}

function DiscountReasonLine({ text }: { text?: string | null }) {
  if (!text) return null;
  return (
    <p className="mt-1 line-clamp-2 text-xs font-semibold leading-snug text-[var(--shop-text)]">
      <TagIcon className="mr-1 inline-block align-[-0.1em] text-[var(--shop-primary)]" />
      {text}
    </p>
  );
}

function ProductCard({
  product,
  layout,
  addLabel,
  interactive,
  onInspect,
}: {
  product: Product;
  layout: LayoutMode;
  addLabel?: string;
  interactive: boolean;
  onInspect?: (p: Product) => void;
}) {
  const { items } = useCart();
  const inCart = items.find((i) => i.product.id === product.id);
  const unavailable = !product.is_available;
  const canInspect = Boolean(interactive && onInspect);

  const handleCardKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (!canInspect) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onInspect?.(product);
    }
  };

  const inspectA11yProps = canInspect
    ? {
        role: 'button' as const,
        tabIndex: 0,
        onKeyDown: handleCardKeyDown,
        'aria-label': `${product.name}, ${formatPrice(product.price)} — batafsil ko'rish`,
      }
    : {};

  const compareAt = product.compare_at_price != null ? Number(product.compare_at_price) : 0;
  const hasDiscount = !unavailable && compareAt > product.price;
  const discountPct = hasDiscount ? Math.round(((compareAt - product.price) / compareAt) * 100) : 0;

  if (layout === 'list_1') {
    return (
      <article
        onClick={() => onInspect?.(product)}
        {...inspectA11yProps}
        className={`group flex min-w-0 items-center gap-3.5 overflow-hidden rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-2.5 shadow-sm transition ${
          interactive
            ? 'cursor-pointer hover:border-[color-mix(in_srgb,var(--shop-primary)_55%,transparent)] active:scale-[0.995]'
            : ''
        } ${unavailable ? 'opacity-65' : ''}`}
      >
        <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-[calc(var(--shop-radius)*0.75)] bg-[var(--shop-surface-2)]">
          <ProductImage
            product={product}
            className={`transition duration-300 group-hover:scale-105 ${unavailable ? 'grayscale-[45%]' : ''}`}
          />
          {inCart && !unavailable && (
            <span className="absolute left-1.5 top-1.5 rounded-full bg-[var(--shop-primary)] px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--shop-on-primary)] shadow">
              {inCart.quantity}×
            </span>
          )}
          {hasDiscount && discountPct > 0 && (
            <span className="absolute bottom-1.5 left-1.5 rounded-full bg-[#B85D3B] px-1.5 py-0.5 text-[10px] font-extrabold text-white shadow">
              -{discountPct}%
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-between self-stretch py-0.5">
          <div>
            <div className="flex items-start justify-between gap-2">
              <h3 className="line-clamp-1 text-sm font-bold leading-snug">{product.name}</h3>
              {product.unit && (
                <span className="shrink-0 rounded-md bg-[var(--shop-surface-2)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--shop-muted)]">
                  {product.unit}
                </span>
              )}
            </div>
            {product.description && (
              <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--shop-muted)]">
                {product.description}
              </p>
            )}
            {hasDiscount && <DiscountReasonLine text={product.discount_text} />}
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <span
                className={`whitespace-nowrap text-sm font-extrabold tabular-nums ${
                  unavailable ? 'line-through text-[var(--shop-muted)]' : 'text-[var(--shop-primary)]'
                }`}
              >
                {formatPrice(product.price)}
              </span>
              {hasDiscount && (
                <span className="whitespace-nowrap text-[11px] font-semibold tabular-nums line-through text-[var(--shop-muted)]">
                  {formatPrice(compareAt)}
                </span>
              )}
            </div>
            <ProductQtyControl product={product} addLabel={addLabel} mode="compact" />
          </div>
        </div>
      </article>
    );
  }

  if (layout === 'banner') {
    return (
      <article
        onClick={() => onInspect?.(product)}
        {...inspectA11yProps}
        className={`group flex min-w-0 flex-col overflow-hidden rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] shadow-sm transition ${
          interactive
            ? 'cursor-pointer hover:border-[color-mix(in_srgb,var(--shop-primary)_55%,transparent)] active:scale-[0.995]'
            : ''
        } ${unavailable ? 'opacity-65' : ''}`}
      >
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-[var(--shop-surface-2)]">
          <ProductImage
            product={product}
            className={`transition duration-300 group-hover:scale-105 ${unavailable ? 'grayscale-[45%]' : ''}`}
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />
          {product.unit && (
            <span className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/55 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
              {product.unit}
            </span>
          )}
          {unavailable ? (
            <span className="absolute right-3 top-3 rounded-full bg-black/75 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-md">
              Tugadi
            </span>
          ) : (
            inCart && (
              <span className="absolute right-3 top-3 rounded-full bg-[var(--shop-primary)] px-2.5 py-0.5 text-[10px] font-extrabold text-[var(--shop-on-primary)] shadow-md">
                {inCart.quantity}× savatda
              </span>
            )
          )}
          {hasDiscount && discountPct > 0 && (
            <span className="absolute bottom-3 left-3 rounded-full bg-[#B85D3B] px-2.5 py-0.5 text-[11px] font-extrabold text-white shadow">
              -{discountPct}%
            </span>
          )}
        </div>

        <div className="flex flex-1 flex-col p-3.5 sm:p-4">
          <h3 className="text-base font-extrabold leading-snug">{product.name}</h3>
          {product.description && (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--shop-muted)]">
              {product.description}
            </p>
          )}
          {hasDiscount && <DiscountReasonLine text={product.discount_text} />}
          <div className="mt-auto flex items-center justify-between gap-3 pt-3">
            <div className="flex flex-wrap items-baseline gap-2">
              <span
                className={`whitespace-nowrap text-base font-extrabold tabular-nums ${
                  unavailable ? 'line-through text-[var(--shop-muted)]' : 'text-[var(--shop-primary)]'
                }`}
              >
                {formatPrice(product.price)}
              </span>
              {hasDiscount && (
                <span className="whitespace-nowrap text-xs font-semibold tabular-nums line-through text-[var(--shop-muted)]">
                  {formatPrice(compareAt)}
                </span>
              )}
            </div>
            <ProductQtyControl product={product} addLabel={addLabel} mode="button" />
          </div>
        </div>
      </article>
    );
  }

  // Default: grid_2
  return (
    <article
      onClick={() => onInspect?.(product)}
      {...inspectA11yProps}
      className={`group flex min-w-0 flex-col overflow-hidden rounded-[var(--shop-radius)] border transition ${
        inCart && !unavailable
          ? 'border-[color-mix(in_srgb,var(--shop-primary)_50%,transparent)] shadow-[0_8px_24px_-12px_var(--shop-primary-glow)]'
          : 'border-[var(--shop-border)] shadow-sm'
      } bg-[var(--shop-card)] ${
        interactive
          ? 'cursor-pointer hover:border-[color-mix(in_srgb,var(--shop-primary)_60%,transparent)] active:scale-[0.99]'
          : ''
      } ${unavailable ? 'opacity-65' : ''}`}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[var(--shop-surface-2)]">
        <ProductImage
          product={product}
          className={`transition duration-300 group-hover:scale-105 ${unavailable ? 'grayscale-[45%]' : ''}`}
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/40 to-transparent" />
        {product.unit && (
          <span className="absolute left-2 top-2 rounded-full border border-white/15 bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
            {product.unit}
          </span>
        )}
        {unavailable ? (
          <span className="absolute right-2 top-2 rounded-full border border-white/20 bg-black/75 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
            Tugadi
          </span>
        ) : (
          inCart && (
            <span className="absolute right-2 top-2 rounded-full bg-[var(--shop-primary)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--shop-on-primary)] shadow-md tabular-nums">
              {inCart.quantity}×
            </span>
          )
        )}
        {hasDiscount && discountPct > 0 && (
          <span className="absolute bottom-2 left-2 rounded-full bg-[#B85D3B] px-2 py-0.5 text-[10px] font-extrabold text-white shadow">
            -{discountPct}%
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-2.5 sm:p-3">
        <h3 className="line-clamp-1 text-[13px] font-bold leading-snug sm:text-sm">
          {product.name}
        </h3>
        {product.description && (
          <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[var(--shop-muted)]">
            {product.description}
          </p>
        )}
        {hasDiscount && <DiscountReasonLine text={product.discount_text} />}

        <div className="mt-auto pt-2.5">
          {unavailable ? (
            <div className="flex items-center justify-between gap-1.5">
              <span className="whitespace-nowrap text-xs font-bold tabular-nums line-through text-[var(--shop-muted)]">
                {formatPrice(product.price)}
              </span>
              <span className="text-[10px] font-semibold text-[var(--shop-muted)]">
                Mavjud emas
              </span>
            </div>
          ) : inCart ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-baseline gap-1.5">
                <span className="whitespace-nowrap text-[13px] font-extrabold tabular-nums text-[var(--shop-primary)] sm:text-sm">
                  {formatPrice(product.price)}
                </span>
                {hasDiscount && (
                  <span className="whitespace-nowrap text-[10.5px] font-semibold tabular-nums line-through text-[var(--shop-muted)]">
                    {formatPrice(compareAt)}
                  </span>
                )}
              </div>
              <ProductQtyControl product={product} addLabel={addLabel} mode="full" />
            </div>
          ) : (
            <div className="flex items-center justify-between gap-1.5">
              <div className="min-w-0">
                <span className="block whitespace-nowrap text-[12.5px] font-extrabold tracking-tight tabular-nums text-[var(--shop-primary)] min-[375px]:text-[13.5px]">
                  {formatPrice(product.price)}
                </span>
                {hasDiscount && (
                  <span className="block whitespace-nowrap text-[10px] font-semibold tabular-nums line-through text-[var(--shop-muted)]">
                    {formatPrice(compareAt)}
                  </span>
                )}
              </div>
              <ProductQtyControl product={product} addLabel={addLabel} mode="compact" />
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

