import type { Category, ShopStyle } from '@/types';
import { useTheme } from '@/context/ThemeContext';
import { haptic } from '@/sdk/telegram';
import { SearchIcon, XIcon } from '@/components/ui/icons';

const FILLED_CHIP = {
  active:
    'border-[var(--shop-primary)] bg-[var(--shop-primary)] text-[var(--shop-on-primary)] shadow-[0_8px_20px_-6px_var(--shop-primary-glow)]',
  idle: 'border-[var(--shop-border)] bg-[var(--shop-card)] text-[var(--shop-text)] hover:border-[var(--shop-primary)]',
};
const UNDERLINE_CHIP = {
  active: 'border-transparent border-b-[var(--shop-primary)] text-[var(--shop-text)]',
  idle: 'border-transparent text-[var(--shop-muted)] hover:text-[var(--shop-text)]',
};

const chipSkins: Record<ShopStyle, { base: string; active: string; idle: string }> = {
  classic: { base: 'rounded-full border px-3.5 text-xs font-semibold', ...FILLED_CHIP },
  minimal: { base: 'border-b-2 px-2 text-sm font-semibold', ...UNDERLINE_CHIP },
  sweet: { base: 'rounded-full border px-4 text-[13px] font-bold', ...FILLED_CHIP },
  premium: { base: 'border-b px-2.5 text-[13px] font-medium', ...UNDERLINE_CHIP },
  bazaar: {
    base: 'rounded-[var(--shop-radius)] border px-3 text-[13px] font-semibold',
    ...FILLED_CHIP,
  },
};

function chipClass(style: ShopStyle, active: boolean): string {
  const skin = chipSkins[style] ?? chipSkins.classic;
  return `inline-flex min-h-[36px] shrink-0 snap-start items-center gap-1.5 py-1.5 transition-all active:scale-95 ${
    skin.base
  } ${active ? skin.active : skin.idle}`;
}

/** Kategoriyasiz do'konda qidiruv faqat ro'yxat bir ekrandan oshganda kerak. */
const MIN_PRODUCTS_FOR_SEARCH = 6;

export function CategorySection({
  categories,
  productCount,
  active,
  onSelect,
  searchQuery,
  onSearchChange,
  interactive,
}: {
  categories: Category[];
  productCount: number;
  active: number | null;
  onSelect: (id: number | null) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  interactive: boolean;
}) {
  const { style } = useTheme().theme.theme;
  const hasCategories = categories.length > 0;
  if (!hasCategories && !(interactive && productCount >= MIN_PRODUCTS_FOR_SEARCH)) return null;
  return (
    <section
      id="shop-filters"
      className={`sticky top-0 z-30 border-b ${
        style === 'classic' ? 'border-[var(--shop-border)]/70' : 'border-[var(--shop-border)]'
      } bg-[color-mix(in_srgb,var(--shop-bg)_88%,transparent)] pt-3 pb-2.5 backdrop-blur-xl`}
    >
      {interactive && (
        <div className={hasCategories ? 'px-4 pb-2.5' : 'px-4'}>
          <div className="relative flex items-center">
            <SearchIcon className="pointer-events-none absolute left-3.5 text-sm text-[var(--shop-muted)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              aria-label="Mahsulot qidirish"
              placeholder="Mahsulot qidirish..."
              className={`min-h-[44px] w-full ${
                style === 'classic' || style === 'sweet' ? 'rounded-full' : 'rounded-[var(--shop-radius)]'
              } border border-[var(--shop-border)] bg-[var(--shop-card)] py-2 pl-10 pr-11 text-base font-medium text-[var(--shop-text)] outline-none transition placeholder:text-xs placeholder:text-[var(--shop-muted)] focus:border-[var(--shop-primary)] focus-visible:ring-2 focus-visible:ring-[var(--shop-primary-soft)] sm:text-sm`}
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

      {hasCategories && (
        <div className="no-scrollbar scroll-x-strip flex snap-x gap-2 overflow-x-auto scroll-px-4 px-4">
          <button
            type="button"
            onClick={() => {
              onSelect(null);
              haptic('impact');
            }}
            className={chipClass(style, active === null)}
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
              className={chipClass(style, active === c.id)}
            >
              {c.emoji && <span className="text-[13px] leading-none">{c.emoji}</span>}
              <span>{c.name}</span>
            </button>
          ))}
          <span aria-hidden="true" className="w-2 shrink-0" />
        </div>
      )}
    </section>
  );
}

