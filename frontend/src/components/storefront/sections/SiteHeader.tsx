import { useEffect, useRef, type ReactNode } from 'react';
import { StoreIcon } from '@/components/ui/icons';
import { useTheme } from '@/context/ThemeContext';
import type { PageId } from '@/data/shopBlocks';
import { HOME_TITLE, shopPath } from '@/data/shopPages';
import type { Shop, ShopPage } from '@/types';

export interface PageLinkProps {
  shopSlug: string;
  onOpenPage: (pageId: PageId) => void;
}

/** Do'kon ichidagi havola: yangi oynada ham ochsa bo'ladi, oddiy bosilganda qayta yuklanmaydi. */
export function PageLink({
  shopSlug,
  onOpenPage,
  pageId,
  current = false,
  className,
  children,
}: PageLinkProps & {
  pageId: PageId;
  current?: boolean;
  className: string;
  children: ReactNode;
}) {
  return (
    <a
      href={shopPath(shopSlug, pageId)}
      aria-current={current ? 'page' : undefined}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (!current) onOpenPage(pageId);
      }}
      className={className}
    >
      {children}
    </a>
  );
}

/** Sahifalar menyusi. Ichki sahifada do'kon logosi va nomi ham chiqadi: bosh sahifada ular hero'da. */
export function SiteHeader({
  shop,
  pages,
  current,
  ...link
}: PageLinkProps & { shop: Shop; pages: ShopPage[]; current: PageId }) {
  const { theme } = useTheme();
  const logo = theme.branding.logo_url;
  const navRef = useRef<HTMLElement>(null);

  // Menyu ekranga sig'masa, ochiq sahifa nomi ko'rinadigan joyga suriladi (sahifaning o'zi emas)
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current]');
    if (!nav || !active) return;
    const offset = active.getBoundingClientRect().left - nav.getBoundingClientRect().left;
    nav.scrollLeft += offset - (nav.clientWidth - active.offsetWidth) / 2;
  }, [current, pages.length]);

  const items: { id: PageId; title: string }[] = [{ id: null, title: HOME_TITLE }, ...pages];

  return (
    <header className="border-b border-[var(--shop-border)] bg-[var(--shop-card)]">
      {current !== null && (
        <PageLink
          {...link}
          pageId={null}
          className="flex min-h-[56px] items-center gap-2.5 px-4 pt-1.5"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl border border-[var(--shop-border)] bg-[var(--shop-surface-2)]">
            {logo ? (
              <img src={logo} alt="" className="h-full w-full object-cover" />
            ) : (
              <StoreIcon className="text-[var(--shop-primary-text)]" />
            )}
          </span>
          <span className="shop-heading truncate text-base font-extrabold tracking-tight">
            {theme.texts.hero_title?.trim() || shop.name}
          </span>
        </PageLink>
      )}
      {pages.length > 0 && (
        <nav
          ref={navRef}
          aria-label="Do'kon sahifalari"
          className="no-scrollbar scroll-x-strip flex gap-5 overflow-x-auto px-4"
        >
          {items.map((item) => {
            const active = item.id === current;
            return (
              <PageLink
                key={item.id ?? ''}
                {...link}
                pageId={item.id}
                current={active}
                className={`inline-flex min-h-[44px] shrink-0 items-center border-b-2 text-sm font-semibold transition ${
                  active
                    ? 'border-[var(--shop-primary)] text-[var(--shop-text)]'
                    : 'border-transparent text-[var(--shop-muted)] hover:text-[var(--shop-text)]'
                }`}
              >
                {item.title || 'Sahifa'}
              </PageLink>
            );
          })}
        </nav>
      )}
    </header>
  );
}
