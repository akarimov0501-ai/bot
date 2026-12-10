import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Category, LayoutMode, Product, PromoBanner, Shop } from '@/types';
import { useTheme } from '@/context/ThemeContext';
import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/data/mock';
import { haptic } from '@/sdk/telegram';
import { Button } from '@/components/ui/Button';
import {
  ArrowRightIcon,
  ClockIcon,
  MapPinIcon,
  MegaphoneIcon,
  MinusIcon,
  PlusIcon,
  SearchIcon,
  SlidersIcon,
  StoreIcon,
  TagIcon,
  XIcon,
} from '@/components/ui/icons';

interface StorefrontViewProps {
  shop: Shop;
  categories: Category[];
  products: Product[];
  interactive?: boolean;
}

export function StorefrontView({
  shop,
  categories,
  products,
  interactive = true,
}: StorefrontViewProps) {
  const { theme, cssVars } = useTheme();
  const texts = theme.texts;
  const layout = theme.theme.layout;
  const [activeCategory, setActiveCategory] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (activeCategory !== null && p.category_id !== activeCategory) return false;
      if (q) {
        const hay = `${p.name} ${p.description ?? ''}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [products, activeCategory, searchQuery]);

  const handlePromoClick = (categoryId?: number) => {
    if (categoryId == null) return;
    setActiveCategory(categoryId);
    document
      .getElementById('products-section')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div
      style={cssVars}
      className="relative min-h-full bg-[var(--shop-bg)] text-[var(--shop-text)] pb-28 transition-colors duration-200"
    >
      {theme.sections_order
        .filter((section) => !(theme.sections_hidden ?? []).includes(section))
        .map((section) => {
          switch (section) {
            case 'hero':
              return <HeroSection key="hero" shop={shop} />;
            case 'announcement':
              return (
                <AnnouncementSection key="announcement" text={texts.announcement} />
              );
            case 'promos':
              return (
                <PromoSection
                  key="promos"
                  banners={theme.branding.promo_banners}
                  onPromoClick={handlePromoClick}
                />
              );
            case 'categories':
              return (
                <CategorySection
                  key="categories"
                  categories={categories}
                  active={activeCategory}
                  onSelect={setActiveCategory}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  interactive={interactive}
                />
              );
            case 'products':
              return (
                <ProductSection
                  key="products"
                  products={visibleProducts}
                  layout={layout}
                  addLabel={texts.add_to_cart_label}
                  interactive={interactive}
                  onInspect={interactive ? setSelectedProduct : undefined}
                />
              );
            case 'footer':
              return (
                <FooterSection
                  key="footer"
                  shop={shop}
                  note={texts.footer_note}
                  interactive={interactive}
                />
              );
            default:
              return null;
          }
        })}

      {interactive && selectedProduct && (
        <ProductDetailSheet
          product={selectedProduct}
          addLabel={texts.add_to_cart_label}
          onClose={() => setSelectedProduct(null)}
        />
      )}
    </div>
  );
}

function HeroSection({ shop }: { shop: Shop }) {
  const { theme } = useTheme();
  const texts = theme.texts;
  const branding = theme.branding;
  const title = texts.hero_title || shop.name;

  return (
    <header className="px-4 pt-4">
      <div
        className="relative overflow-hidden rounded-[var(--shop-radius)] border border-[var(--shop-border)] shadow-xl"
        style={{
          background:
            'linear-gradient(135deg, var(--shop-primary), color-mix(in srgb, var(--shop-primary) 28%, #09090B))',
        }}
      >
        {branding.hero_banner_url ? (
          <>
            <img
              src={branding.hero_banner_url}
              alt={title}
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(9,9,11,0.18) 0%, rgba(9,9,11,0.52) 50%, rgba(9,9,11,0.9) 100%)',
              }}
            />
          </>
        ) : (
          <div
            className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full"
            style={{
              background: 'radial-gradient(circle, rgba(255,255,255,0.28), transparent 65%)',
            }}
          />
        )}

        <div className="relative flex min-h-[192px] flex-col justify-between p-4">
          <div className="flex items-start justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Buyurtmalar ochiq
            </span>
            {shop.min_prep_hours != null && shop.min_prep_hours > 0 && (
              <span className="rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[11px] font-medium text-white/90 backdrop-blur-md">
                {shop.min_prep_hours} soat oldin
              </span>
            )}
          </div>

          <div className="flex items-end gap-3.5 pt-8">
            <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/20 bg-black/40 text-white shadow-lg backdrop-blur-md">
              {branding.logo_url ? (
                <img
                  src={branding.logo_url}
                  alt={title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <StoreIcon className="text-2xl" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-xl font-extrabold tracking-tight text-white">
                {title}
              </h1>
              {texts.hero_subtitle && (
                <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-white/80">
                  {texts.hero_subtitle}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--shop-border)] bg-[var(--shop-card)] px-2.5 py-1 text-[var(--shop-muted)]">
          <MapPinIcon className="text-[var(--shop-primary)]" />
          <span className="text-[var(--shop-text)]">{shop.district}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--shop-border)] bg-[var(--shop-card)] px-2.5 py-1 text-[var(--shop-muted)]">
          <TagIcon className="text-[var(--shop-primary)]" />
          <span className="text-[var(--shop-text)]">{shop.category_type}</span>
        </span>
        {shop.work_hours_json?.enabled && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--shop-border)] bg-[var(--shop-card)] px-2.5 py-1 text-[var(--shop-muted)]">
            <ClockIcon className="text-[var(--shop-primary)]" />
            <span className="tabular-nums text-[var(--shop-text)]">
              {shop.work_hours_json.open}–{shop.work_hours_json.close}
            </span>
          </span>
        )}
      </div>
    </header>
  );
}

function AnnouncementSection({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <div className="px-4 pt-3">
      <div
        className="flex items-center gap-2.5 rounded-[var(--shop-radius)] border px-3.5 py-2.5 text-xs font-semibold leading-snug"
        style={{
          background: 'var(--shop-primary-soft)',
          borderColor: 'color-mix(in srgb, var(--shop-primary) 26%, transparent)',
        }}
      >
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--shop-primary)] text-[var(--shop-on-primary)]">
          <MegaphoneIcon className="text-sm" />
        </span>
        <span className="flex-1">{text}</span>
      </div>
    </div>
  );
}

function PromoSection({
  banners,
  onPromoClick,
}: {
  banners: PromoBanner[];
  onPromoClick: (categoryId?: number) => void;
}) {
  if (!banners?.length) return null;
  return (
    <section className="pt-4">
      <div className="no-scrollbar mask-fade-x flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-4 pr-8 pb-1">
        {banners.map((b) => (
          <button
            key={b.id}
            onClick={() => onPromoClick(b.link_category_id)}
            className="group relative h-28 w-[248px] shrink-0 snap-start overflow-hidden rounded-[var(--shop-radius)] border border-white/10 text-left transition active:scale-[0.98]"
            style={{
              background:
                'linear-gradient(135deg, var(--shop-primary), color-mix(in srgb, var(--shop-primary) 30%, #09090B))',
            }}
          >
            {b.image_url && (
              <>
                <img
                  src={b.image_url}
                  alt={b.title}
                  className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(9,9,11,0.12) 0%, rgba(9,9,11,0.84) 100%)',
                  }}
                />
              </>
            )}
            <div className="relative flex h-full flex-col justify-between p-3.5">
              <span className="self-start rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-md">
                Aksiya
              </span>
              <div className="flex items-end justify-between gap-2">
                <span className="line-clamp-2 text-sm font-bold leading-snug text-white">
                  {b.title}
                </span>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/20 text-white backdrop-blur-md">
                  <ArrowRightIcon className="text-xs" />
                </span>
              </div>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

function chipClass(active: boolean): string {
  return `shrink-0 snap-start rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all ${
    active
      ? 'border-[var(--shop-primary)] bg-[var(--shop-primary)] text-[var(--shop-on-primary)] shadow-[0_6px_16px_-4px_var(--shop-primary-glow)]'
      : 'border-[var(--shop-border)] bg-[var(--shop-card)] text-[var(--shop-text)] hover:border-[var(--shop-primary)]'
  }`;
}

function CategorySection({
  categories,
  active,
  onSelect,
  searchQuery,
  onSearchChange,
  interactive,
}: {
  categories: Category[];
  active: number | null;
  onSelect: (id: number | null) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  interactive: boolean;
}) {
  if (!categories.length) return null;
  return (
    <section className="sticky top-0 z-20 pt-3 pb-2 backdrop-blur-xl bg-[color-mix(in_srgb,var(--shop-bg)_86%,transparent)]">
      {interactive && (
        <div className="px-4 pb-2.5">
          <div className="relative flex items-center">
            <SearchIcon className="pointer-events-none absolute left-3.5 text-sm text-[var(--shop-muted)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Mahsulot qidirish..."
              className="w-full rounded-full border border-[var(--shop-border)] bg-[var(--shop-card)] py-2 pl-9 pr-9 text-xs font-medium text-[var(--shop-text)] outline-none placeholder:text-[var(--shop-muted)] focus:border-[var(--shop-primary)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 grid h-5 w-5 place-items-center rounded-full bg-[var(--shop-surface-2)] text-[var(--shop-muted)]"
                aria-label="Tozalash"
              >
                <XIcon className="text-[10px]" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="no-scrollbar mask-fade-x flex snap-x gap-2 overflow-x-auto px-4 pr-8">
        <button onClick={() => onSelect(null)} className={chipClass(active === null)}>
          Barchasi
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            onClick={() => onSelect(c.id)}
            className={chipClass(active === c.id)}
          >
            {c.name}
          </button>
        ))}
      </div>
    </section>
  );
}

function ProductSection({
  products,
  layout,
  addLabel,
  interactive,
  onInspect,
}: {
  products: Product[];
  layout: LayoutMode;
  addLabel?: string;
  interactive: boolean;
  onInspect?: (p: Product) => void;
}) {
  const gridClass =
    layout === 'grid_2' ? 'grid grid-cols-2 gap-3' : 'grid grid-cols-1 gap-3';

  return (
    <section id="products-section" className="scroll-mt-24 px-4 pt-3">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-base font-extrabold tracking-tight">Menyu</h2>
        <span className="text-[11px] font-medium text-[var(--shop-muted)] tabular-nums">
          {products.length} ta mahsulot
        </span>
      </div>

      {products.length === 0 ? (
        <div className="rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] px-4 py-12 text-center">
          <SearchIcon className="mx-auto text-2xl text-[var(--shop-muted)]" />
          <p className="mt-2.5 text-sm font-semibold">Mahsulot topilmadi</p>
          <p className="mt-1 text-xs text-[var(--shop-muted)]">
            Boshqa kategoriya yoki qidiruv so‘zini tanlab ko‘ring.
          </p>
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

function ProductImage({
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
          'linear-gradient(135deg, color-mix(in srgb, var(--shop-primary) 32%, var(--shop-card)), var(--shop-surface-2))',
      }}
    >
      <StoreIcon className="text-3xl text-[var(--shop-primary)] opacity-70" />
    </div>
  );
}

function ProductQtyControl({
  product,
  addLabel,
  compact = true,
}: {
  product: Product;
  addLabel?: string;
  compact?: boolean;
}) {
  const { add, items, setQty } = useCart();
  const inCart = items.find((i) => i.product.id === product.id);
  const unavailable = !product.is_available;

  if (unavailable) {
    return (
      <span className="rounded-full border border-[var(--shop-border)] bg-[var(--shop-surface-2)] px-2.5 py-1 text-[10px] font-semibold text-[var(--shop-muted)]">
        Tugadi
      </span>
    );
  }

  if (inCart) {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center gap-0.5 rounded-full border border-[var(--shop-border)] bg-[var(--shop-bg)] p-0.5 shadow-sm"
      >
        <button
          type="button"
          onClick={() => setQty(product.id, inCart.quantity - 1)}
          className="grid h-7 w-7 place-items-center rounded-full text-[var(--shop-text)] transition hover:bg-[var(--shop-surface-2)]"
          aria-label="Kamaytirish"
        >
          <MinusIcon className="text-xs" />
        </button>
        <span className="min-w-[1.25rem] text-center text-xs font-bold tabular-nums">
          {inCart.quantity}
        </span>
        <button
          type="button"
          onClick={() => {
            setQty(product.id, inCart.quantity + 1);
            haptic('impact');
          }}
          className="grid h-7 w-7 place-items-center rounded-full bg-[var(--shop-primary)] text-[var(--shop-on-primary)]"
          aria-label="Ko'paytirish"
        >
          <PlusIcon className="text-xs" />
        </button>
      </div>
    );
  }

  if (compact) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          add(product);
          haptic('impact');
        }}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--shop-primary)] text-[var(--shop-on-primary)] shadow-[0_6px_16px_-4px_var(--shop-primary-glow)] transition hover:brightness-110 active:scale-95"
        aria-label={addLabel ?? 'Savatga'}
      >
        <PlusIcon className="text-sm" />
      </button>
    );
  }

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
  const unavailable = !product.is_available;

  if (layout === 'list_1') {
    return (
      <div
        onClick={() => onInspect?.(product)}
        className={`group flex items-center gap-3.5 overflow-hidden rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-2.5 transition ${
          interactive ? 'cursor-pointer hover:border-[var(--shop-primary)]' : ''
        } ${unavailable ? 'opacity-60' : ''}`}
      >
        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-[calc(var(--shop-radius)*0.75)]">
          <ProductImage
            product={product}
            className="transition duration-300 group-hover:scale-105"
          />
          {unavailable && (
            <div className="absolute inset-0 bg-black/45" />
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-between self-stretch py-0.5">
          <div>
            <div className="flex items-start justify-between gap-2">
              <h3 className="truncate text-sm font-bold leading-snug">{product.name}</h3>
              {product.unit && (
                <span className="shrink-0 rounded-md bg-[var(--shop-surface-2)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--shop-muted)]">
                  {product.unit}
                </span>
              )}
            </div>
            {product.description && (
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[var(--shop-muted)]">
                {product.description}
              </p>
            )}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-sm font-extrabold tabular-nums text-[var(--shop-primary)]">
              {formatPrice(product.price)}
            </span>
            <ProductQtyControl product={product} addLabel={addLabel} compact />
          </div>
        </div>
      </div>
    );
  }

  if (layout === 'banner') {
    return (
      <div
        onClick={() => onInspect?.(product)}
        className={`group overflow-hidden rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] transition ${
          interactive ? 'cursor-pointer hover:border-[var(--shop-primary)]' : ''
        } ${unavailable ? 'opacity-65' : ''}`}
      >
        <div className="relative aspect-[16/10] w-full overflow-hidden">
          <ProductImage
            product={product}
            className="transition duration-300 group-hover:scale-105"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
          {product.unit && (
            <span className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/55 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
              {product.unit}
            </span>
          )}
          {unavailable && (
            <span className="absolute right-3 top-3 rounded-full bg-black/75 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-md">
              Tugadi
            </span>
          )}
        </div>

        <div className="p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-base font-extrabold leading-snug">{product.name}</h3>
              {product.description && (
                <p className="mt-1 text-xs leading-relaxed text-[var(--shop-muted)]">
                  {product.description}
                </p>
              )}
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-base font-extrabold tabular-nums text-[var(--shop-primary)]">
              {formatPrice(product.price)}
            </span>
            <ProductQtyControl product={product} addLabel={addLabel} compact={false} />
          </div>
        </div>
      </div>
    );
  }

  // Default: grid_2
  return (
    <div
      onClick={() => onInspect?.(product)}
      className={`group flex flex-col overflow-hidden rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] transition ${
        interactive ? 'cursor-pointer hover:border-[var(--shop-primary)]' : ''
      } ${unavailable ? 'opacity-65' : ''}`}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden">
        <ProductImage
          product={product}
          className="transition duration-300 group-hover:scale-105"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/35 to-transparent" />
        {product.unit && (
          <span className="absolute left-2 top-2 rounded-full border border-white/15 bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
            {product.unit}
          </span>
        )}
        {unavailable && (
          <span className="absolute right-2 top-2 rounded-full border border-white/20 bg-black/75 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
            Tugadi
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-3">
        <h3 className="line-clamp-1 text-[13px] font-bold leading-snug">{product.name}</h3>
        {product.description && (
          <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[var(--shop-muted)]">
            {product.description}
          </p>
        )}
        <div className="mt-auto flex items-center justify-between gap-1.5 pt-2.5">
          <span className="truncate text-[13px] font-extrabold tabular-nums text-[var(--shop-primary)]">
            {formatPrice(product.price)}
          </span>
          <ProductQtyControl product={product} addLabel={addLabel} compact />
        </div>
      </div>
    </div>
  );
}

function ProductDetailSheet({
  product,
  addLabel,
  onClose,
}: {
  product: Product;
  addLabel?: string;
  onClose: () => void;
}) {
  const { add, items, setQty } = useCart();
  const inCart = items.find((i) => i.product.id === product.id);
  const unavailable = !product.is_available;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div
        className="absolute inset-0 bg-black/65 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="animate-sheet-up relative w-full max-w-[440px] overflow-hidden rounded-t-3xl border-t border-[var(--shop-border)] bg-[var(--shop-bg)] text-[var(--shop-text)] shadow-2xl pb-[env(safe-area-inset-bottom)]">
        <div className="relative aspect-[16/10] w-full">
          <ProductImage product={product} />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[var(--shop-bg)] via-transparent to-black/35" />
          <button
            type="button"
            onClick={onClose}
            className="absolute right-3.5 top-3.5 grid h-9 w-9 place-items-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur-md"
            aria-label="Yopish"
          >
            <XIcon className="text-sm" />
          </button>
          {product.unit && (
            <span className="absolute left-4 bottom-3 rounded-full border border-white/15 bg-black/55 px-3 py-1 text-xs font-semibold text-white backdrop-blur-md">
              {product.unit}
            </span>
          )}
        </div>

        <div className="px-5 pb-5 pt-2">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-xl font-extrabold tracking-tight">{product.name}</h2>
            <span className="shrink-0 text-lg font-extrabold tabular-nums text-[var(--shop-primary)]">
              {formatPrice(product.price)}
            </span>
          </div>
          {product.description && (
            <p className="mt-2 text-sm leading-relaxed text-[var(--shop-muted)]">
              {product.description}
            </p>
          )}

          <div className="mt-5">
            {unavailable ? (
              <Button block size="lg" disabled variant="soft">
                Hozircha mavjud emas
              </Button>
            ) : inCart ? (
              <div className="flex items-center justify-between gap-3 rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-2">
                <button
                  type="button"
                  onClick={() => setQty(product.id, inCart.quantity - 1)}
                  className="grid h-10 w-10 place-items-center rounded-[calc(var(--shop-radius)*0.75)] bg-[var(--shop-surface-2)] text-[var(--shop-text)]"
                >
                  <MinusIcon />
                </button>
                <span className="text-base font-extrabold tabular-nums">
                  {inCart.quantity} ta savatda · {formatPrice(product.price * inCart.quantity)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setQty(product.id, inCart.quantity + 1);
                    haptic('impact');
                  }}
                  className="grid h-10 w-10 place-items-center rounded-[calc(var(--shop-radius)*0.75)] bg-[var(--shop-primary)] text-[var(--shop-on-primary)]"
                >
                  <PlusIcon />
                </button>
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
      </div>
    </div>
  );
}

function FooterSection({
  shop,
  note,
  interactive,
}: {
  shop: Shop;
  note?: string;
  interactive: boolean;
}) {
  const { theme } = useTheme();
  const locationText =
    shop.region === shop.district
      ? shop.region
      : `${shop.region} · ${shop.district}`;

  return (
    <footer className="px-4 pt-8">
      <div className="rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-5 text-center">
        <div className="mx-auto grid h-11 w-11 place-items-center overflow-hidden rounded-2xl border border-[var(--shop-border)] bg-[var(--shop-surface-2)]">
          {theme.branding.logo_url ? (
            <img
              src={theme.branding.logo_url}
              alt={shop.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <StoreIcon className="text-lg text-[var(--shop-primary)]" />
          )}
        </div>
        <p className="mt-2.5 text-sm font-extrabold">{shop.name}</p>
        {note && (
          <p className="mt-1.5 flex items-center justify-center gap-1.5 text-xs text-[var(--shop-muted)]">
            <MapPinIcon className="shrink-0 text-[var(--shop-primary)]" />
            <span>{note}</span>
          </p>
        )}
        <p className="mt-1 text-[11px] text-[var(--shop-muted)] opacity-75">
          {locationText}
        </p>
        {interactive && (
          <Link
            to="/constructor"
            className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[var(--shop-border)] bg-[var(--shop-surface-2)] px-3.5 py-1.5 text-[11px] font-semibold text-[var(--shop-muted)] transition hover:border-[var(--shop-primary)] hover:text-[var(--shop-text)]"
          >
            <SlidersIcon className="text-xs text-[var(--shop-primary)]" />
            Sotuvchi konstruktori
          </Link>
        )}
      </div>
    </footer>
  );
}
