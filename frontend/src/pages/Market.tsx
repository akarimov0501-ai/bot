import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { ApiError, fetchMarketApi, type MarketSort } from '@/api/client';
import { SHOP_CATEGORY_TYPES } from '@/data/constants';
import { formatPrice } from '@/data/mock';
import { DealAlert } from '@/components/market/DealAlert';
import { RegionSelects, fieldClass } from '@/components/market/RegionSelects';
import { DISCOUNT_REASONS, DealBadge } from '@/components/storefront/DealInfo';
import { PlatformHeader } from '@/components/ui/PlatformHeader';
import { SearchIcon, SlidersIcon, StoreIcon } from '@/components/ui/icons';
import { useFeature } from '@/utils/features';
import { resolveAppRole } from '@/utils/role';
import type { MarketProduct } from '@/types';

const FILTER_KEYS = ['region', 'district', 'category_type', 'price_min', 'price_max'] as const;
const SORTS: { key: MarketSort; label: string }[] = [
  { key: 'new', label: 'Avval yangilari' },
  { key: 'cheap', label: 'Avval arzonlari' },
  { key: 'expensive', label: 'Avval qimmatlari' },
];

interface Results {
  query: string;
  items: MarketProduct[];
  hasMore: boolean;
  /** Serverdan so'ralgan qatorlar soni: takrorlar olib tashlansa ham keyingi sahifa to'g'ri keladi. */
  offset: number;
}

/** Do'kondan qaytganda ro'yxat va joylashuv o'z o'rnida qoladi. */
let lastVisit: (Results & { scrollY: number }) | null = null;

/** Matn maydoni: yozib bo'lingach (0.35 s) qiymat URL'ga o'tadi. */
function useDebouncedParam(value: string, commit: (v: string) => void) {
  const [text, setText] = useState(value);
  const committed = useRef(value);
  const commitRef = useRef(commit);
  commitRef.current = commit;

  // URL tashqaridan o'zgardi (tozalash, orqaga tugmasi)
  useEffect(() => {
    if (value !== committed.current) {
      committed.current = value;
      setText(value);
    }
  }, [value]);

  useEffect(() => {
    const next = text.trim();
    if (next === committed.current) return;
    const id = window.setTimeout(() => {
      committed.current = next;
      commitRef.current(next);
    }, 350);
    return () => window.clearTimeout(id);
  }, [text]);

  return [text, setText] as const;
}

export default function Market() {
  const location = useLocation();
  const isSeller = useMemo(() => resolveAppRole(location.search) === 'seller', [location.search]);
  const [params, setParams] = useSearchParams();

  const query = useMemo(() => {
    const sp = new URLSearchParams();
    for (const key of ['q', 'deals', 'reason', ...FILTER_KEYS, 'sort']) {
      const value = params.get(key);
      if (value) sp.set(key, value);
    }
    return sp.toString();
  }, [params]);

  const update = useCallback(
    (patch: Record<string, string>) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(patch)) {
            if (value) next.set(key, value);
            else next.delete(key);
          }
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  const get = (key: string) => params.get(key) ?? '';
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 12);
  const [search, setSearch] = useDebouncedParam(get('q'), (q) => update({ q }));
  const [priceMin, setPriceMin] = useDebouncedParam(get('price_min'), (v) => update({ price_min: v }));
  const [priceMax, setPriceMax] = useDebouncedParam(get('price_max'), (v) => update({ price_max: v }));
  const region = get('region');
  const showDeals = get('deals') === '1';
  const dealsEnabled = useFeature('market_deals') || showDeals;
  const activeFilters = FILTER_KEYS.filter((key) => params.get(key)).length;

  const [filtersOpen, setFiltersOpen] = useState(activeFilters > 0);
  const [results, setResults] = useState<Results | null>(() =>
    lastVisit?.query === query ? lastVisit : null,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [featureOff, setFeatureOff] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async (forQuery: string, previous: Results | null) => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const offset = previous?.offset ?? 0;
      const page = await fetchMarketApi(Object.fromEntries(new URLSearchParams(forQuery)), offset);
      if (id !== requestId.current) return;
      const known = new Set(previous?.items.map((p) => p.id));
      setResults({
        query: forQuery,
        items: [...(previous?.items ?? []), ...page.items.filter((p) => !known.has(p.id))],
        hasMore: page.has_more,
        offset: offset + page.items.length,
      });
    } catch (e) {
      if (id !== requestId.current) return;
      if (e instanceof ApiError && e.status === 404) {
        // Faqat arzonlashtirilganlar o'chiq bo'lsa, bozorning o'zi ochiq qoladi
        setFeatureOff(new URLSearchParams(forQuery).has('deals') ? '/market' : '/catalog');
      }
      else setError(e instanceof ApiError ? e.message : "Internet aloqasini tekshirib, qayta urinib ko'ring.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  const resultsRef = useRef(results);
  resultsRef.current = results;

  useEffect(() => {
    if (resultsRef.current?.query === query) return;
    load(query, null);
  }, [query, load]);

  useEffect(() => {
    if (lastVisit && lastVisit === resultsRef.current) window.scrollTo(0, lastVisit.scrollY);
    return () => {
      requestId.current += 1;
    };
  }, []);

  const remember = () => {
    if (results) lastVisit = { ...results, scrollY: window.scrollY };
  };

  useEffect(() => {
    // "/market" shu sahifaning o'zi: qayta ochilmaydi, belgini o'zimiz tozalaymiz
    if (featureOff === '/market' && !showDeals) setFeatureOff('');
  }, [featureOff, showDeals]);

  if (featureOff) return <Navigate to={featureOff} replace />;

  const items = results?.items ?? [];
  const marketUrl = `/market${query ? `?${query}` : ''}`;

  return (
    <div className="min-h-[100dvh] bg-platform-bg pb-[calc(5rem+env(safe-area-inset-bottom))] text-platform-ink">
      <PlatformHeader active="market" title="Bozor" isSeller={isSeller} />

      <main className="mx-auto max-w-4xl px-4 pt-5 sm:px-6 sm:pt-8">
        <h1 className="sr-only">Umumiy bozor</h1>
        <section aria-label="Qidiruv va filtrlar" className="space-y-2.5">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-platform-muted" />
            <input
              type="search"
              value={search}
              maxLength={100}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Mahsulot qidirish"
              placeholder="Masalan, napoleon tort"
              className={`${fieldClass} pl-10`}
            />
          </div>
          {dealsEnabled && (
            <div role="group" aria-label="Bo'lim" className="grid grid-cols-2 gap-1 rounded-md bg-[#D7E5E2] p-1">
              {[
                { label: 'Hammasi', deals: '' },
                { label: 'Arzonlashtirilgan', deals: '1' },
              ].map((tab) => {
                const active = showDeals === (tab.deals === '1');
                return (
                  <button
                    key={tab.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => !active && update({ deals: tab.deals, reason: '' })}
                    className={`min-h-[44px] rounded text-sm font-semibold transition ${
                      active ? 'bg-platform-surface text-platform-ink shadow-sm' : 'text-platform-muted'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex gap-2.5">
            <button
              type="button"
              aria-expanded={filtersOpen}
              aria-controls="market-filters"
              onClick={() => setFiltersOpen((v) => !v)}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-md border border-platform-border bg-platform-surface px-3.5 text-sm font-semibold"
            >
              <SlidersIcon className="text-sm" /> Filtrlar{activeFilters > 0 && ` (${activeFilters})`}
            </button>
            <select
              value={get('sort') || 'new'}
              onChange={(e) => update({ sort: e.target.value === 'new' ? '' : e.target.value })}
              aria-label="Saralash"
              className={fieldClass}
            >
              {SORTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          {filtersOpen && (
            <div
              id="market-filters"
              className="grid grid-cols-2 gap-2.5 rounded-lg border border-platform-border bg-[#D7E5E2] p-3 sm:grid-cols-5"
            >
              <select
                value={get('category_type')}
                onChange={(e) => update({ category_type: e.target.value })}
                aria-label="Kategoriya"
                className={`${fieldClass} col-span-2 sm:col-span-1`}
              >
                <option value="">Barcha kategoriyalar</option>
                {SHOP_CATEGORY_TYPES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <RegionSelects
                region={region}
                district={get('district')}
                onChange={(r, d) => update({ region: r, district: d })}
                className="col-span-2 sm:col-span-1"
              />
              <input
                inputMode="numeric"
                value={priceMin}
                onChange={(e) => setPriceMin(digits(e.target.value))}
                aria-label="Eng past narx, so'm"
                placeholder="Narxi, dan"
                className={fieldClass}
              />
              <input
                inputMode="numeric"
                value={priceMax}
                onChange={(e) => setPriceMax(digits(e.target.value))}
                aria-label="Eng yuqori narx, so'm"
                placeholder="gacha"
                className={fieldClass}
              />
              {activeFilters > 0 && (
                <button
                  type="button"
                  onClick={() => update(Object.fromEntries(FILTER_KEYS.map((key) => [key, ''])))}
                  className="col-span-2 min-h-[36px] justify-self-end text-xs font-semibold underline underline-offset-4 hover:text-platform-brand sm:col-span-5"
                >
                  Filtrlarni tozalash
                </button>
              )}
            </div>
          )}
          {showDeals && (
            <>
              <select
                value={get('reason')}
                onChange={(e) => update({ reason: e.target.value })}
                aria-label="Arzonlashtirish sababi"
                className={fieldClass}
              >
                <option value="">Barcha sabablar</option>
                {DISCOUNT_REASONS.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.label}
                  </option>
                ))}
              </select>
              <DealAlert region={region} district={get('district')} />
            </>
          )}
        </section>

        {error && (
          <div
            role="alert"
            className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-platform-danger/40 bg-platform-danger-soft px-4 py-3 text-sm"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => load(query, results?.query === query ? results : null)}
              className="min-h-[36px] font-semibold underline underline-offset-4"
            >
              Qayta urinish
            </button>
          </div>
        )}

        <div aria-live="polite" className="sr-only">
          {loading ? 'Yuklanmoqda' : results && `${items.length} ta mahsulot ko'rsatildi`}
        </div>

        {!results && loading && (
          <div className="mt-5 grid animate-pulse grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="h-60 rounded-lg bg-platform-surface" />
            ))}
          </div>
        )}

        {results && items.length === 0 && !loading && !error && (
          <div className="mt-5 rounded-lg border border-dashed border-platform-border bg-platform-surface p-8 text-center">
            <p className="font-display text-lg font-bold">Mahsulot topilmadi</p>
            <p className="mx-auto mt-1.5 max-w-sm text-sm text-platform-muted">
              {showDeals && query === 'deals=1'
                ? "Hozircha arzonlashtirilgan mahsulot yo'q."
                : query
                ? "Boshqa so'z bilan qidiring yoki filtrlarni kamaytiring."
                : "Hozircha ochiq do'konlarda mahsulot yo'q."}
            </p>
          </div>
        )}

        <ul
          className={`mt-5 grid grid-cols-2 gap-3 transition-opacity sm:grid-cols-3 lg:grid-cols-4 ${
            loading && results?.query !== query ? 'opacity-50' : ''
          }`}
        >
          {items.map((p) => (
            <li key={p.id}>
              <MarketCard product={p} marketUrl={marketUrl} onOpen={remember} />
            </li>
          ))}
        </ul>

        {results?.hasMore && results.query === query && (
          <button
            type="button"
            disabled={loading}
            onClick={() => load(query, results)}
            className="mx-auto mt-6 block min-h-[44px] rounded-md bg-platform-ink px-6 text-sm font-semibold text-platform-bg transition hover:bg-platform-brand disabled:opacity-60"
          >
            {loading ? 'Yuklanmoqda...' : "Yana ko'rsatish"}
          </button>
        )}
      </main>
    </div>
  );
}

function MarketCard({
  product,
  marketUrl,
  onOpen,
}: {
  product: MarketProduct;
  marketUrl: string;
  onOpen: () => void;
}) {
  const { shop } = product;
  const oldPrice = Number(product.compare_at_price ?? 0);
  const discount = oldPrice > product.price ? Math.round((1 - product.price / oldPrice) * 100) : 0;
  return (
    <Link
      to={`/shop/${encodeURIComponent(shop.slug)}?product=${product.id}`}
      state={{ marketUrl }}
      onClick={onOpen}
      className="group flex h-full flex-col overflow-hidden rounded-lg border border-platform-border bg-platform-surface transition hover:border-platform-ink/35"
    >
      <div className="relative grid aspect-square place-items-center overflow-hidden bg-[#D7E5E2]">
        {product.image_url ? (
          <img src={product.image_url} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <span className="text-4xl" aria-hidden="true">
            {product.emoji || <StoreIcon className="text-3xl text-platform-brand" />}
          </span>
        )}
        {discount > 0 && (
          <span className="absolute bottom-2 left-2 rounded-full bg-[#B85D3B] px-2 py-0.5 text-[11px] font-bold text-white">
            -{discount}%
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-3">
        <h2 className="line-clamp-2 break-words text-sm font-semibold leading-snug group-hover:text-platform-brand">
          {product.name}
        </h2>
        <DealBadge product={product} />
        <p className="mt-1.5 text-sm font-bold tabular-nums">
          {formatPrice(product.price)}
          {product.unit && (
            <span className="text-xs font-normal text-platform-muted"> · {product.unit}</span>
          )}
        </p>
        {discount > 0 && (
          <p className="text-xs tabular-nums text-platform-muted line-through">{formatPrice(oldPrice)}</p>
        )}
        <div className="mt-auto pt-2.5 text-xs leading-snug text-platform-muted">
          <p className="truncate font-medium text-platform-ink">{shop.name}</p>
          <p className="truncate">{shop.district}</p>
        </div>
      </div>
    </Link>
  );
}
