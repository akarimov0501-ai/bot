import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { StoreIcon } from '@/components/ui/icons';
import { useFeature } from '@/utils/features';

/** Katalog va Bozor sahifalarining umumiy sarlavhasi hamda navigatsiyasi. */
export function PlatformHeader({
  active,
  title,
  isSeller,
  action,
}: {
  active: 'catalog' | 'market';
  title: string;
  isSeller: boolean;
  action?: ReactNode;
}) {
  const marketEnabled = useFeature('marketplace') || active === 'market';
  const links = [
    ...(marketEnabled ? [{ key: 'market', to: '/market', label: 'Bozor' }] : []),
    { key: 'catalog', to: '/catalog', label: marketEnabled ? "Do'konlar" : 'Katalog' },
    ...(isSeller
      ? [
          { key: 'constructor', to: '/constructor', label: 'Konstruktor' },
          { key: 'orders', to: '/orders', label: 'Buyurtmalar' },
        ]
      : []),
    { key: 'my-orders', to: '/my-orders', label: 'Mening buyurtmalarim' },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-platform-border bg-platform-bg/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <Link to={`/${active}`} className="flex items-center gap-2.5 text-platform-ink">
          <span className="grid h-9 w-9 place-items-center rounded-md bg-platform-ink text-platform-bg">
            <StoreIcon className="text-base" />
          </span>
          <span className="font-display text-lg font-extrabold tracking-tight">{title}</span>
        </Link>

        <nav className="hidden items-center gap-6 text-sm font-medium sm:flex" aria-label="Asosiy bo'limlar">
          {links.map((l) => (
            <Link
              key={l.key}
              to={l.to}
              aria-current={l.key === active ? 'page' : undefined}
              className={`border-b-2 pb-0.5 transition ${
                l.key === active
                  ? 'border-platform-brand text-platform-ink'
                  : 'border-transparent text-platform-muted hover:text-platform-ink'
              }`}
            >
              {l.label}
            </Link>
          ))}
        </nav>

        {action}
      </div>

      <nav
        className="no-scrollbar mx-auto flex max-w-4xl gap-5 overflow-x-auto border-t border-platform-border px-4 text-xs font-medium sm:hidden"
        aria-label="Mobil navigatsiya"
      >
        {links.map((l) => (
          <Link
            key={l.key}
            to={l.to}
            aria-current={l.key === active ? 'page' : undefined}
            className={`inline-flex min-h-[44px] shrink-0 items-center ${
              l.key === active ? 'font-semibold text-platform-brand' : 'text-platform-muted'
            }`}
          >
            {l.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
