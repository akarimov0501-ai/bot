import type { Category } from '@/types';
import { haptic } from '@/sdk/telegram';
import { SearchIcon, XIcon } from '@/components/ui/icons';

function chipClass(active: boolean): string {
  return `inline-flex min-h-[36px] shrink-0 snap-start items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-95 ${
    active
      ? 'border-[var(--shop-primary)] bg-[var(--shop-primary)] text-[var(--shop-on-primary)] shadow-[0_8px_20px_-6px_var(--shop-primary-glow)]'
      : 'border-[var(--shop-border)] bg-[var(--shop-card)] text-[var(--shop-text)] hover:border-[var(--shop-primary)]'
  }`;
}

export function CategorySection({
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

