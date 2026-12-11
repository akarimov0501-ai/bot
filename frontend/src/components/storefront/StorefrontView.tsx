import { useMemo, useState, type KeyboardEvent } from 'react';
import type { Category, LayoutMode, Product, PromoBanner, Shop } from '@/types';
import { useTheme } from '@/context/ThemeContext';
import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/data/mock';
import { haptic } from '@/sdk/telegram';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import {
  ArrowRightIcon,
  CardIcon,
  ChevronDownIcon,
  ClockIcon,
  HelpCircleIcon,
  InfoIcon,
  MapPinIcon,
  MegaphoneIcon,
  MinusIcon,
  PhoneIcon,
  PlusIcon,
  SearchIcon,
  ShieldCheckIcon,
  SparkIcon,
  StoreIcon,
  TagIcon,
  TrashIcon,
  TruckIcon,
  XIcon,
} from '@/components/ui/icons';

interface StorefrontViewProps {
  shop: Shop;
  categories: Category[];
  products: Product[];
  interactive?: boolean;
  responsiveDesktop?: boolean;
}

export function StorefrontView({
  shop,
  categories,
  products,
  interactive = true,
  responsiveDesktop = false,
}: StorefrontViewProps) {
  const { theme, cssVars } = useTheme();
  const { totalItems } = useCart();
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

  const activeCategoryObj = useMemo(
    () => categories.find((c) => c.id === activeCategory) ?? null,
    [categories, activeCategory],
  );

  const selectedProductCategory = useMemo(
    () =>
      selectedProduct
        ? categories.find((c) => c.id === selectedProduct.category_id) ?? null
        : null,
    [categories, selectedProduct],
  );

  const handlePromoClick = (categoryId?: number) => {
    if (categoryId == null) return;
    setActiveCategory(categoryId);
    document
      .getElementById('products-section')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const resetFilters = () => {
    setActiveCategory(null);
    setSearchQuery('');
  };

  return (
    <div
      style={cssVars}
      className={`relative min-h-full w-full max-w-full overflow-x-clip bg-[var(--shop-bg)] text-[var(--shop-text)] transition-colors duration-200 ${
        interactive && totalItems > 0
          ? 'pb-[calc(7rem+env(safe-area-inset-bottom))]'
          : 'pb-[calc(2rem+env(safe-area-inset-bottom))]'
      }`}
    >
      {theme.sections_order
        .filter((section) => !(theme.sections_hidden ?? []).includes(section))
        .map((section) => {
          switch (section) {
            case 'hero':
              return (
                <HeroSection
                  key="hero"
                  shop={shop}
                  responsiveDesktop={responsiveDesktop}
                />
              );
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
                  responsiveDesktop={responsiveDesktop}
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
                  responsiveDesktop={responsiveDesktop}
                  activeCategory={activeCategoryObj}
                  hasFilter={activeCategory !== null || searchQuery.trim().length > 0}
                  onResetFilters={resetFilters}
                  onInspect={interactive ? setSelectedProduct : undefined}
                />
              );
            case 'info':
              return (
                <InfoSection
                  key="info"
                  shop={shop}
                  responsiveDesktop={responsiveDesktop}
                />
              );
            case 'footer':
              return (
                <FooterSection
                  key="footer"
                  shop={shop}
                  note={texts.footer_note}
                />
              );
            default:
              return null;
          }
        })}

      {interactive && selectedProduct && (
        <ProductDetailSheet
          product={selectedProduct}
          category={selectedProductCategory}
          addLabel={texts.add_to_cart_label}
          onClose={() => setSelectedProduct(null)}
        />
      )}
    </div>
  );
}

function parseHHMM(val?: string): number | null {
  if (!val) return null;
  const parts = val.split(':');
  if (parts.length !== 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function getTashkentOpenStatus(
  workHours?: Shop['work_hours_json'],
): { isOpen: boolean; scheduleLabel: string } | null {
  if (!workHours?.enabled) return null;
  const openMin = parseHHMM(workHours.open);
  const closeMin = parseHHMM(workHours.close);
  const scheduleLabel = `${workHours.open}–${workHours.close}`;
  if (openMin === null || closeMin === null) return null;

  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tashkent',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const weekdayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  const wdStr = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const curDay = weekdayMap[wdStr] ?? 1;
  const curHour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const curMin = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const curTotal = curHour * 60 + curMin;

  const days = Array.isArray(workHours.days) && workHours.days.length > 0 ? workHours.days : [1, 2, 3, 4, 5, 6, 7];
  const dayMatches = days.includes(curDay);
  const timeMatches =
    closeMin >= openMin
      ? curTotal >= openMin && curTotal < closeMin
      : curTotal >= openMin || curTotal < closeMin;

  return { isOpen: dayMatches && timeMatches, scheduleLabel };
}

function HeroSection({
  shop,
  responsiveDesktop,
}: {
  shop: Shop;
  responsiveDesktop: boolean;
}) {
  const { theme } = useTheme();
  const texts = theme.texts;
  const branding = theme.branding;
  const title = texts.hero_title || shop.name;

  return (
    <header className="px-4 pt-3.5 sm:pt-4">
      <div
        className={`relative overflow-hidden rounded-[var(--shop-radius)] border border-[var(--shop-border)] ${
          responsiveDesktop ? 'min-h-[196px] md:min-h-[232px]' : 'min-h-[188px]'
        } flex flex-col justify-between`}
        style={{
          background:
            'linear-gradient(135deg, var(--shop-primary), color-mix(in srgb, var(--shop-primary) 45%, #102542))',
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
                  'linear-gradient(180deg, rgba(9,9,11,0.28) 0%, rgba(9,9,11,0.48) 46%, rgba(9,9,11,0.92) 100%)',
              }}
            />
          </>
        ) : (
          <>
            <div
              className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full"
              style={{
                background: 'radial-gradient(circle, rgba(255,255,255,0.28), transparent 66%)',
              }}
            />
            <div
              className="pointer-events-none absolute -bottom-16 -left-10 h-44 w-44 rounded-full"
              style={{
                background: 'radial-gradient(circle, rgba(0,0,0,0.45), transparent 70%)',
              }}
            />
          </>
        )}

        <div className="relative flex flex-1 flex-col justify-between p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-[#102542]/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
              Buyurtmalar ochiq
            </span>
            {shop.min_prep_hours != null && shop.min_prep_hours > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md border border-white/20 bg-[#102542]/70 px-2.5 py-1 text-[11px] font-medium text-white/95 backdrop-blur-sm">
                <ClockIcon className="text-[11px] text-white/75" />
                {shop.min_prep_hours} soat oldin
              </span>
            )}
          </div>

          <div className="flex items-end gap-3.5 pt-8">
            <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/25 bg-[#102542]/60 text-white backdrop-blur-sm sm:h-16 sm:w-16">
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
              <h1
                className={`font-display font-extrabold tracking-tight text-white leading-tight ${
                  responsiveDesktop ? 'text-2xl md:text-3xl' : 'text-xl'
                } line-clamp-2`}
              >
                {title}
              </h1>
              {texts.hero_subtitle && (
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/85 sm:text-[13px]">
                  {texts.hero_subtitle}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="no-scrollbar scroll-x-strip mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px] font-medium">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[var(--shop-border)] bg-[var(--shop-card)] px-2.5 py-1.5 text-[var(--shop-muted)]">
          <MapPinIcon className="text-[var(--shop-primary)]" />
          <span className="text-[var(--shop-text)]">{shop.district}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[var(--shop-border)] bg-[var(--shop-card)] px-2.5 py-1.5 text-[var(--shop-muted)]">
          <TagIcon className="text-[var(--shop-primary)]" />
          <span className="text-[var(--shop-text)]">{shop.category_type}</span>
        </span>
        {shop.work_hours_json?.enabled && (() => {
          const st = getTashkentOpenStatus(shop.work_hours_json);
          return (
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 ${
                st?.isOpen
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700'
                  : 'border-amber-500/35 bg-amber-500/10 text-amber-800'
              }`}
            >
              <ClockIcon className={st?.isOpen ? 'text-emerald-600' : 'text-amber-600'} />
              <span className="font-semibold">{st?.isOpen ? 'Ochiq' : 'Hozir yopiq'}</span>
              <span className="tabular-nums opacity-85">
                · {shop.work_hours_json.open}–{shop.work_hours_json.close}
              </span>
            </span>
          );
        })()}
      </div>
    </header>
  );
}

function AnnouncementSection({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <div className="px-4 pt-3">
      <div
        className="flex items-center gap-3 rounded-[var(--shop-radius)] border px-3.5 py-2.5 text-xs font-semibold leading-snug shadow-sm"
        style={{
          background:
            'linear-gradient(90deg, var(--shop-primary-soft), color-mix(in srgb, var(--shop-card) 85%, transparent))',
          borderColor: 'color-mix(in srgb, var(--shop-primary) 28%, transparent)',
        }}
      >
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-[var(--shop-primary)] text-[var(--shop-on-primary)] shadow-[0_4px_12px_-2px_var(--shop-primary-glow)]">
          <MegaphoneIcon className="text-sm" />
        </span>
        <span className="flex-1 text-[12px] sm:text-[13px]">{text}</span>
      </div>
    </div>
  );
}

function PromoSection({
  banners,
  onPromoClick,
  responsiveDesktop,
}: {
  banners: PromoBanner[];
  onPromoClick: (categoryId?: number) => void;
  responsiveDesktop: boolean;
}) {
  if (!banners?.length) return null;

  return (
    <section className="pt-3.5">
      <div
        className={
          responsiveDesktop
            ? 'no-scrollbar scroll-x-strip flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 md:grid md:grid-cols-2 md:overflow-visible'
            : 'no-scrollbar scroll-x-strip flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-px-4 px-4 pb-1'
        }
      >
        {banners.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => onPromoClick(b.link_category_id)}
            className={`group relative h-[116px] shrink-0 snap-start overflow-hidden rounded-[var(--shop-radius)] border border-white/10 text-left shadow-md transition active:scale-[0.985] ${
              responsiveDesktop
                ? 'w-[78%] min-w-[244px] max-w-[300px] md:h-[124px] md:w-full md:max-w-none'
                : 'w-[78%] min-w-[240px] max-w-[272px]'
            }`}
            style={{
              background:
                'linear-gradient(135deg, var(--shop-primary), color-mix(in srgb, var(--shop-primary) 28%, #09090B))',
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
                      'linear-gradient(180deg, rgba(9,9,11,0.16) 0%, rgba(9,9,11,0.52) 48%, rgba(9,9,11,0.88) 100%)',
                  }}
                />
              </>
            )}
            <div className="relative flex h-full flex-col justify-between p-3.5">
              <span className="inline-flex items-center gap-1 self-start rounded-full border border-white/15 bg-black/35 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-md">
                <SparkIcon className="text-[10px] text-amber-300" />
                Aksiya
              </span>
              <div className="flex items-end justify-between gap-2.5">
                <span className="line-clamp-2 text-sm font-extrabold leading-snug text-white drop-shadow-sm">
                  {b.title}
                </span>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/20 bg-white/15 text-white backdrop-blur-md transition group-hover:translate-x-0.5 group-hover:bg-white/25">
                  <ArrowRightIcon className="text-xs" />
                </span>
              </div>
            </div>
          </button>
        ))}
        <span aria-hidden="true" className={`w-1 shrink-0 ${responsiveDesktop ? 'md:hidden' : ''}`} />
      </div>
    </section>
  );
}

function chipClass(active: boolean): string {
  return `inline-flex min-h-[36px] shrink-0 snap-start items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-95 ${
    active
      ? 'border-[var(--shop-primary)] bg-[var(--shop-primary)] text-[var(--shop-on-primary)] shadow-[0_8px_20px_-6px_var(--shop-primary-glow)]'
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
    <section className="sticky top-0 z-30 border-b border-[var(--shop-border)]/70 bg-[color-mix(in_srgb,var(--shop-bg)_88%,transparent)] pt-3 pb-2.5 backdrop-blur-xl">
      {interactive && (
        <div className="px-4 pb-2.5">
          <div className="relative flex items-center">
            <SearchIcon className="pointer-events-none absolute left-3.5 text-sm text-[var(--shop-muted)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              aria-label="Mahsulot qidirish"
              placeholder="Mahsulot qidirish..."
              className="min-h-[44px] w-full rounded-full border border-[var(--shop-border)] bg-[var(--shop-card)] py-2 pl-10 pr-11 text-base font-medium text-[var(--shop-text)] outline-none transition placeholder:text-xs placeholder:text-[var(--shop-muted)] focus:border-[var(--shop-primary)] focus-visible:ring-2 focus-visible:ring-[var(--shop-primary-soft)] sm:text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-1.5 grid h-9 w-9 place-items-center rounded-full bg-[var(--shop-surface-2)] text-[var(--shop-muted)] transition hover:text-[var(--shop-text)]"
                aria-label="Qidiruvni tozalash"
              >
                <XIcon className="text-xs" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="no-scrollbar scroll-x-strip flex snap-x gap-2 overflow-x-auto scroll-px-4 px-4">
        <button
          type="button"
          onClick={() => {
            onSelect(null);
            haptic('impact');
          }}
          className={chipClass(active === null)}
        >
          Barchasi
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              onSelect(c.id);
              haptic('impact');
            }}
            className={chipClass(active === c.id)}
          >
            {c.emoji && <span className="text-[13px] leading-none">{c.emoji}</span>}
            <span>{c.name}</span>
          </button>
        ))}
        <span aria-hidden="true" className="w-2 shrink-0" />
      </div>
    </section>
  );
}

function ProductSection({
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
          'linear-gradient(135deg, color-mix(in srgb, var(--shop-primary) 30%, var(--shop-card)), var(--shop-surface-2))',
      }}
    >
      <StoreIcon className="text-3xl text-[var(--shop-primary)] opacity-75" />
    </div>
  );
}

function ProductQtyControl({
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
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span
              className={`whitespace-nowrap text-sm font-extrabold tabular-nums ${
                unavailable ? 'line-through text-[var(--shop-muted)]' : 'text-[var(--shop-primary)]'
              }`}
            >
              {formatPrice(product.price)}
            </span>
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
        </div>

        <div className="flex flex-1 flex-col p-3.5 sm:p-4">
          <h3 className="text-base font-extrabold leading-snug">{product.name}</h3>
          {product.description && (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--shop-muted)]">
              {product.description}
            </p>
          )}
          <div className="mt-auto flex items-center justify-between gap-3 pt-3">
            <span
              className={`whitespace-nowrap text-base font-extrabold tabular-nums ${
                unavailable ? 'line-through text-[var(--shop-muted)]' : 'text-[var(--shop-primary)]'
              }`}
            >
              {formatPrice(product.price)}
            </span>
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
              <div className="whitespace-nowrap text-[13px] font-extrabold tabular-nums text-[var(--shop-primary)] sm:text-sm">
                {formatPrice(product.price)}
              </div>
              <ProductQtyControl product={product} addLabel={addLabel} mode="full" />
            </div>
          ) : (
            <div className="flex items-center justify-between gap-1.5">
              <span className="whitespace-nowrap text-[12.5px] font-extrabold tracking-tight tabular-nums text-[var(--shop-primary)] min-[375px]:text-[13.5px]">
                {formatPrice(product.price)}
              </span>
              <ProductQtyControl product={product} addLabel={addLabel} mode="compact" />
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

function ProductDetailSheet({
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
          <span className="shrink-0 whitespace-nowrap rounded-xl bg-[var(--shop-primary-soft)] px-2.5 py-1 text-base font-extrabold tabular-nums text-[var(--shop-primary)]">
            {formatPrice(product.price)}
          </span>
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

function normalizeExternalLink(raw: string | undefined, kind: 'telegram' | 'instagram'): string | null {
  const val = raw?.trim();
  if (!val) return null;
  if (/^https?:\/\//i.test(val)) return val;
  const handle = val.replace(/^@/, '').replace(/\/+$/, '');
  if (!handle) return null;
  return kind === 'telegram' ? `https://t.me/${handle}` : `https://instagram.com/${handle}`;
}

function formatWorkDays(days?: number[]): string {
  if (!days || days.length === 0 || days.length === 7) return 'Har kuni';
  const labels: Record<number, string> = {
    1: 'Dush',
    2: 'Sesh',
    3: 'Chor',
    4: 'Pay',
    5: 'Jum',
    6: 'Shan',
    7: 'Yak',
  };
  const sorted = [...new Set(days)].filter((d) => labels[d]).sort((a, b) => a - b);
  if (sorted.length === 0) return 'Har kuni';
  if (sorted.length === 1) return labels[sorted[0]];
  const isContiguous = sorted.every((d, idx) => idx === 0 || d === sorted[idx - 1] + 1);
  if (isContiguous) {
    return `${labels[sorted[0]]}–${labels[sorted[sorted.length - 1]]}`;
  }
  return sorted.map((d) => labels[d]).join(', ');
}

function InfoSection({
  shop,
  responsiveDesktop,
}: {
  shop: Shop;
  responsiveDesktop: boolean;
}) {
  const { theme } = useTheme();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const locationText =
    shop.region === shop.district
      ? shop.region
      : `${shop.region}, ${shop.district}`;

  const addressText = theme.texts.footer_note?.trim() || locationText;

  const workHoursText = shop.work_hours_json?.enabled
    ? `${shop.work_hours_json.open}–${shop.work_hours_json.close}`
    : 'Har kuni onlayn';

  const workDaysText = shop.work_hours_json?.enabled
    ? formatWorkDays(shop.work_hours_json.days)
    : 'Buyurtmalar 24/7 qabul qilinadi';

  const paymentMethods: string[] = [];
  if (shop.payment_cash_enabled) paymentMethods.push('Naqd pul');
  if (shop.payment_card_enabled) paymentMethods.push('Karta orqali');
  const paymentSummary =
    paymentMethods.length > 0 ? paymentMethods.join(' · ') : 'Kelishuv asosida';

  const prepSummary =
    shop.min_prep_hours != null && shop.min_prep_hours > 0
      ? `Kamida ${shop.min_prep_hours} soat oldin`
      : 'Tezkor yetkazish va olib ketish';

  const aboutText =
    theme.texts.about_text?.trim() ||
    `${shop.name} — ${shop.district} hududida sifatli ${shop.category_type.toLowerCase()} mahsulotlarini qulay narxlarda taqdim etuvchi rasmiy onlayn do‘kon.`;

  const faqs = [
    {
      q: 'Buyurtmani qanday rasmiylashtiraman?',
      a: "Kerakli mahsulotlarni savatga qo'shing, pastdagi savat tugmasini bosing va aloqa ma'lumotlaringiz hamda yetkazib berish usulini kiriting.",
    },
    {
      q: "To'lovni qanday amalga oshirish mumkin?",
      a:
        shop.payment_cash_enabled && shop.payment_card_enabled
          ? "Buyurtma uchun naqd pul (yetkazib berilganda yoki olib ketishda) hamda plastik karta orqali to'lov qilishingiz mumkin."
          : shop.payment_card_enabled
            ? "To'lov plastik karta orqali qabul qilinadi. Buyurtma vaqtida karta raqami ko'rsatiladi."
            : "To'lov naqd pul ko'rinishida yetkazib berilganda yoki do'kondan olib ketishda amalga oshiriladi.",
    },
    {
      q: 'Yetkazib berish qancha vaqt oladi?',
      a:
        shop.min_prep_hours != null && shop.min_prep_hours > 0
          ? `Buyurtmalar kamida ${shop.min_prep_hours} soat oldin qabul qilinadi. ${shop.district} bo'ylab kuryer orqali yetkazish yoki do'kondan olib ketish mavjud.`
          : `${shop.district} hududi bo'ylab kuryer orqali tezkor yetkazib berish yoki do'kondan o'zingiz olib ketish imkoniyati mavjud.`,
    },
    {
      q: 'Buyurtma holatini qayerdan bilaman?',
      a: "Buyurtma tasdiqlangandan so'ng har bir bosqich (qabul qilindi, tayyorlanmoqda, yo'lda) haqida Telegram orqali xabarnoma yuboriladi.",
    },
  ];

  const steps = [
    {
      num: '01',
      title: 'Mahsulot tanlang',
      desc: "Katalogdan kerakli mahsulotlarni savatga qo'shing",
    },
    {
      num: '02',
      title: "Ma'lumotlarni kiriting",
      desc: "Yetkazib berish yoki olib ketish va to'lov turini tanlang",
    },
    {
      num: '03',
      title: 'Tezkor tasdiqlash',
      desc: 'Buyurtmangiz qabul qilinadi va Telegram orqali xabar beriladi',
    },
  ];

  return (
    <section aria-labelledby="store-info-heading" className="space-y-4 px-4 pt-7">
      {/* Ma'lumotnoma karta */}
      <div className="rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-4 shadow-sm sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[var(--shop-primary-soft)] text-[var(--shop-primary)]">
              <InfoIcon className="text-base" />
            </span>
            <div>
              <h2
                id="store-info-heading"
                className="text-base font-extrabold tracking-tight leading-tight"
              >
                Ma'lumotnoma
              </h2>
              <p className="text-[11px] text-[var(--shop-muted)]">
                Do'kon haqida asosiy ma'lumotlar
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full border border-[var(--shop-border)] bg-[var(--shop-surface-2)] px-2.5 py-1 text-[11px] font-semibold text-[var(--shop-muted)]">
            {shop.category_type}
          </span>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-[var(--shop-muted)] sm:text-[13px]">
          {aboutText}
        </p>

        <div
          className={`mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 ${
            responsiveDesktop ? 'md:grid-cols-2' : ''
          }`}
        >
          <div className="flex items-start gap-2.5 rounded-[calc(var(--shop-radius)*0.75)] border border-[var(--shop-border)] bg-[var(--shop-surface-2)]/65 p-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--shop-card)] text-[var(--shop-primary)] shadow-xs">
              <ClockIcon className="text-sm" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[var(--shop-muted)]">Ish vaqti</p>
              <p className="mt-0.5 text-xs font-bold tabular-nums text-[var(--shop-text)]">
                {workHoursText}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--shop-muted)]">{workDaysText}</p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-[calc(var(--shop-radius)*0.75)] border border-[var(--shop-border)] bg-[var(--shop-surface-2)]/65 p-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--shop-card)] text-[var(--shop-primary)] shadow-xs">
              <TruckIcon className="text-sm" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[var(--shop-muted)]">Yetkazib berish</p>
              <p className="mt-0.5 text-xs font-bold text-[var(--shop-text)]">
                Kuryer va olib ketish
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--shop-muted)]">{prepSummary}</p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-[calc(var(--shop-radius)*0.75)] border border-[var(--shop-border)] bg-[var(--shop-surface-2)]/65 p-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--shop-card)] text-[var(--shop-primary)] shadow-xs">
              <CardIcon className="text-sm" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[var(--shop-muted)]">To'lov usullari</p>
              <p className="mt-0.5 text-xs font-bold text-[var(--shop-text)]">{paymentSummary}</p>
              <p className="mt-0.5 text-[11px] text-[var(--shop-muted)]">
                Xavfsiz va qulay hisob-kitob
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-[calc(var(--shop-radius)*0.75)] border border-[var(--shop-border)] bg-[var(--shop-surface-2)]/65 p-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--shop-card)] text-[var(--shop-primary)] shadow-xs">
              <MapPinIcon className="text-sm" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[var(--shop-muted)]">Manzil</p>
              <p className="mt-0.5 line-clamp-2 text-xs font-bold text-[var(--shop-text)]">
                {addressText}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--shop-muted)]">{locationText}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Qanday buyurtma beriladi */}
      <div className="rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-4 shadow-sm sm:p-5">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[var(--shop-primary-soft)] text-[var(--shop-primary)]">
            <ShieldCheckIcon className="text-base" />
          </span>
          <div>
            <h3 className="text-sm font-extrabold tracking-tight sm:text-base">
              Qanday buyurtma beriladi?
            </h3>
            <p className="text-[11px] text-[var(--shop-muted)]">
              3 ta oddiy qadamda tezkor xarid
            </p>
          </div>
        </div>

        <ol
          className={`mt-3.5 grid grid-cols-1 gap-2.5 ${
            responsiveDesktop ? 'md:grid-cols-3' : ''
          }`}
        >
          {steps.map((step) => (
            <li
              key={step.num}
              className="flex items-start gap-3 rounded-[calc(var(--shop-radius)*0.75)] border border-[var(--shop-border)] bg-[var(--shop-surface-2)]/55 p-3"
            >
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--shop-primary)] text-[11px] font-extrabold tabular-nums text-[var(--shop-on-primary)]">
                {step.num}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--shop-text)]">{step.title}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--shop-muted)]">
                  {step.desc}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      {/* Ko'p so'raladigan savollar */}
      <div className="rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-4 shadow-sm sm:p-5">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[var(--shop-primary-soft)] text-[var(--shop-primary)]">
            <HelpCircleIcon className="text-base" />
          </span>
          <div>
            <h3 className="text-sm font-extrabold tracking-tight sm:text-base">
              Ko'p so'raladigan savollar
            </h3>
            <p className="text-[11px] text-[var(--shop-muted)]">
              Xaridorlar uchun foydali javoblar
            </p>
          </div>
        </div>

        <div className="mt-3 divide-y divide-[var(--shop-border)]">
          {faqs.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className="py-1 first:pt-0 last:pb-0">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => {
                    setOpenFaq(isOpen ? null : idx);
                    haptic('impact');
                  }}
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 py-2 text-left text-xs font-bold text-[var(--shop-text)] transition hover:text-[var(--shop-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--shop-primary-soft)] sm:text-[13px]"
                >
                  <span>{item.q}</span>
                  <ChevronDownIcon
                    className={`shrink-0 text-sm text-[var(--shop-muted)] transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[var(--shop-primary)]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="pb-2.5 pr-6 text-xs leading-relaxed text-[var(--shop-muted)]">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function FooterSection({
  shop,
  note,
}: {
  shop: Shop;
  note?: string;
}) {
  const { theme } = useTheme();
  const locationText =
    shop.region === shop.district
      ? shop.region
      : `${shop.region} · ${shop.district}`;
  const phone = theme.texts.contact_phone?.trim();
  const tgLink = normalizeExternalLink(theme.texts.telegram_url, 'telegram');
  const igLink = normalizeExternalLink(theme.texts.instagram_url, 'instagram');
  const year = new Date().getFullYear();

  return (
    <footer className="px-4 pt-6 pb-2">
      <div className="rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-5 text-center shadow-sm">
        <div className="mx-auto grid h-12 w-12 place-items-center overflow-hidden rounded-2xl border border-[var(--shop-border)] bg-[var(--shop-surface-2)] shadow-sm">
          {theme.branding.logo_url ? (
            <img
              src={theme.branding.logo_url}
              alt={shop.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <StoreIcon className="text-xl text-[var(--shop-primary)]" />
          )}
        </div>
        <p className="mt-3 text-sm font-extrabold tracking-tight">{shop.name}</p>
        {note && (
          <p className="mt-1.5 flex items-center justify-center gap-1.5 text-xs text-[var(--shop-muted)]">
            <MapPinIcon className="shrink-0 text-[var(--shop-primary)]" />
            <span>{note}</span>
          </p>
        )}
        <p className="mt-1 text-[11px] text-[var(--shop-muted)] opacity-80">
          {locationText}
        </p>
        {(phone || tgLink || igLink) && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {phone && (
              <a
                href={`tel:${phone.replace(/[^+\d]/g, '')}`}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[var(--shop-border)] bg-[var(--shop-surface-2)] px-3 py-1.5 text-[11px] font-semibold text-[var(--shop-text)] transition hover:border-[var(--shop-primary)]"
              >
                <PhoneIcon className="text-xs text-[var(--shop-primary)]" />
                {phone}
              </a>
            )}
            {tgLink && (
              <a
                href={tgLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[var(--shop-border)] bg-[var(--shop-surface-2)] px-3 py-1.5 text-[11px] font-semibold text-[var(--shop-text)] transition hover:border-[var(--shop-primary)]"
              >
                Telegram
              </a>
            )}
            {igLink && (
              <a
                href={igLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[var(--shop-border)] bg-[var(--shop-surface-2)] px-3 py-1.5 text-[11px] font-semibold text-[var(--shop-text)] transition hover:border-[var(--shop-primary)]"
              >
                Instagram
              </a>
            )}
          </div>
        )}
        <p className="mt-4 border-t border-[var(--shop-border)] pt-3 text-[11px] text-[var(--shop-muted)] opacity-75">
          © {year} {shop.name} · Onlayn do'kon
        </p>
      </div>
    </footer>
  );
}
