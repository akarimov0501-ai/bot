import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { fetchPublicCatalog } from '@/api/client';
import { SHOP_CATEGORY_TYPES, UZ_REGIONS, getDistrictsForRegion } from '@/data/constants';
import { demoShop } from '@/data/mock';
import { MapPinIcon, SearchIcon, SlidersIcon, StoreIcon, TagIcon } from '@/components/ui/icons';
import { resolveAppRole } from '@/utils/role';
import type { Shop } from '@/types';

const REGIONS = ['Barchasi', ...UZ_REGIONS];

const CATEGORIES = ['Barchasi', ...SHOP_CATEGORY_TYPES];

export default function Catalog() {
  const location = useLocation();
  const isSeller = useMemo(() => resolveAppRole(location.search) === 'seller', [location.search]);
  const [shops, setShops] = useState<Shop[]>([demoShop]);
  const [region, setRegion] = useState('Barchasi');
  const [district, setDistrict] = useState('');
  const [categoryType, setCategoryType] = useState('Barchasi');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const districtOptions = useMemo(
    () => (region === 'Barchasi' ? [] : getDistrictsForRegion(region)),
    [region]
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchPublicCatalog({
      region: region !== 'Barchasi' ? region : undefined,
      district: district.trim() || undefined,
      category_type: categoryType !== 'Barchasi' ? categoryType : undefined,
      q: search.trim() || undefined,
    })
      .then((data) => {
        if (!active) return;
        setShops(data);
      })
      .catch(() => {
        if (!active) return;
        setShops([demoShop]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [region, district, categoryType, search]);

  const filtered = useMemo(() => {
    return shops.filter((s) => {
      if (region !== 'Barchasi' && s.region !== region) return false;
      if (district.trim() && !s.district.toLowerCase().includes(district.toLowerCase())) return false;
      if (categoryType !== 'Barchasi' && s.category_type !== categoryType) return false;
      if (search.trim() && !s.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [shops, region, district, categoryType, search]);

  const hasActiveFilter =
    region !== 'Barchasi' || district.trim() !== '' || categoryType !== 'Barchasi' || search.trim() !== '';

  return (
    <div className="min-h-[100dvh] bg-platform-bg text-platform-ink pb-[calc(5rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-30 border-b border-platform-border bg-platform-bg/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <Link to="/catalog" className="flex items-center gap-2.5 text-[#102542]">
            <span className="grid h-9 w-9 place-items-center rounded-md bg-[#102542] text-[#EEF2F5]">
              <StoreIcon className="text-base" />
            </span>
            <span className="font-display text-lg font-extrabold tracking-tight">Do'konlar</span>
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium sm:flex" aria-label="Asosiy bo'limlar">
            <Link
              to="/catalog"
              className="border-b-2 border-[#1A6B72] pb-0.5 text-[#102542]"
            >
              Katalog
            </Link>
            {isSeller && (
              <>
                <Link
                  to="/constructor"
                  className="border-b-2 border-transparent pb-0.5 text-[#465A73] transition hover:text-[#102542]"
                >
                  Konstruktor
                </Link>
                <Link
                  to="/orders"
                  className="border-b-2 border-transparent pb-0.5 text-[#465A73] transition hover:text-[#102542]"
                >
                  Buyurtmalar
                </Link>
              </>
            )}
            <Link
              to="/my-orders"
              className="border-b-2 border-transparent pb-0.5 text-[#465A73] transition hover:text-[#102542]"
            >
              Mening buyurtmalarim
            </Link>
          </nav>

          {isSeller && (
            <Link
              to="/constructor?new=1"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-platform-ink px-3.5 py-2 text-xs font-semibold text-platform-bg transition hover:bg-platform-brand"
            >
              <SlidersIcon className="text-sm" /> Do'kon ochish
            </Link>
          )}
        </div>

        {/* Mobile navigation */}
        <nav
          className="no-scrollbar mx-auto flex max-w-4xl gap-5 overflow-x-auto border-t border-platform-border px-4 text-xs font-medium sm:hidden"
          aria-label="Mobil navigatsiya"
        >
          <Link to="/catalog" className="inline-flex min-h-[44px] shrink-0 items-center font-semibold text-platform-brand">
            Katalog
          </Link>
          {isSeller && (
            <>
              <Link to="/constructor" className="inline-flex min-h-[44px] shrink-0 items-center text-platform-muted">
                Konstruktor
              </Link>
              <Link to="/orders" className="inline-flex min-h-[44px] shrink-0 items-center text-platform-muted">
                Buyurtmalar
              </Link>
            </>
          )}
          <Link to="/my-orders" className="inline-flex min-h-[44px] shrink-0 items-center text-platform-muted">
            Mening buyurtmalarim
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-4xl px-4 pt-8 sm:px-6 sm:pt-10">
        {/* Editorial intro */}
        <section className="mb-8 flex flex-col justify-between gap-4 border-b border-[#102542]/12 pb-7 sm:flex-row sm:items-end">
          <div className="max-w-xl">
            <h1 className="font-display text-3xl font-extrabold leading-[1.08] tracking-tight text-[#102542] sm:text-4xl">
              Hududingizdagi ochiq do'konlar vitrinasi
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[#465A73] sm:text-[15px]">
              Mahalliy qandolatchilar, kafelar va ustaxonalarni viloyat, tuman hamda soha bo'yicha topib, to'g'ridan-to'g'ri buyurtma bering.
            </p>
          </div>
          <div className="shrink-0 text-left sm:text-right">
            <span className="font-display text-2xl font-bold tabular-nums text-[#1A6B72]">
              {filtered.length}
            </span>
            <p className="text-xs text-[#465A73]">ta faol do'kon</p>
          </div>
        </section>

        {/* Celadon filter workbench */}
        <section
          aria-label="Do'konlarni saralash"
          className="mb-8 rounded-lg border border-[#102542]/12 bg-[#D7E5E2] p-4 sm:p-5"
        >
          <div className="grid gap-3 sm:grid-cols-12">
            <div className="relative sm:col-span-5">
              <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-platform-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Do'kon yoki kafe nomi"
                placeholder="Do'kon yoki kafe nomi"
                className="min-h-[44px] w-full rounded-md border border-platform-border bg-platform-surface py-2.5 pl-10 pr-3.5 text-base text-platform-ink placeholder:text-platform-muted/75 focus:border-platform-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-platform-brand/25 sm:text-sm"
              />
            </div>

            <div className="sm:col-span-3">
              <select
                value={region}
                onChange={(e) => {
                  setRegion(e.target.value);
                  setDistrict('');
                }}
                aria-label="Viloyat"
                className="min-h-[44px] w-full rounded-md border border-platform-border bg-platform-surface px-3 py-2.5 text-base font-medium text-platform-ink focus:border-platform-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-platform-brand/25 sm:text-sm"
              >
                {REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r === 'Barchasi' ? 'Barcha viloyatlar' : r}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              {districtOptions.length > 0 ? (
                <select
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  aria-label="Shahar yoki tuman"
                  className="min-h-[44px] w-full rounded-md border border-platform-border bg-platform-surface px-3 py-2.5 text-base font-medium text-platform-ink focus:border-platform-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-platform-brand/25 sm:text-sm"
                >
                  <option value="">Barcha tumanlar</option>
                  {districtOptions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder="Tuman"
                  aria-label="Shahar yoki tuman"
                  className="min-h-[44px] w-full rounded-md border border-platform-border bg-platform-surface px-3 py-2.5 text-base text-platform-ink placeholder:text-platform-muted/75 focus:border-platform-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-platform-brand/25 sm:text-sm"
                />
              )}
            </div>

            <div className="sm:col-span-2">
              <select
                value={categoryType}
                onChange={(e) => setCategoryType(e.target.value)}
                aria-label="Soha"
                className="min-h-[44px] w-full rounded-md border border-platform-border bg-platform-surface px-3 py-2.5 text-base font-medium text-platform-ink focus:border-platform-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-platform-brand/25 sm:text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c === 'Barchasi' ? 'Barcha soha' : c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {hasActiveFilter && (
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setRegion('Barchasi');
                  setDistrict('');
                  setCategoryType('Barchasi');
                  setSearch('');
                }}
                className="text-xs font-semibold text-[#102542] underline underline-offset-4 hover:text-[#1A6B72]"
              >
                Filtrlarni tozalash
              </button>
            </div>
          )}
        </section>

        {loading && (
          <p className="mb-4 text-xs font-medium text-[#465A73]">Do'konlar ro'yxati yuklanmoqda...</p>
        )}

        {filtered.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#102542]/25 bg-white/70 p-10 text-center">
            <p className="font-display text-lg font-bold text-[#102542]">Mos do'kon topilmadi</p>
            <p className="mx-auto mt-1.5 max-w-sm text-sm text-[#465A73]">
              {isSeller
                ? "Qidiruv shartlarini o'zgartiring yoki hududingizdagi birinchi do'konni o'zingiz oching."
                : "Qidiruv shartlarini o'zgartiring yoki boshqa viloyat va tumanni tanlab ko'ring."}
            </p>
            {isSeller && (
              <Link
                to="/constructor?new=1"
                className="mt-5 inline-flex items-center gap-2 rounded-md bg-[#102542] px-4 py-2.5 text-xs font-semibold text-[#EEF2F5] transition hover:bg-[#1A6B72]"
              >
                Yangi do'kon yaratish
              </Link>
            )}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {filtered.map((shop) => {
              const accent = shop.theme_config?.theme?.primary_color || '#1A6B72';
              const logo = shop.theme_config?.branding?.logo_url;
              return (
                <Link
                  key={shop.slug}
                  to={`/shop/${shop.slug}`}
                  className="group relative flex flex-col justify-between overflow-hidden rounded-lg border border-[#102542]/12 bg-white p-5 transition hover:border-[#102542]/35"
                >
                  <span
                    className="absolute inset-y-0 left-0 w-1"
                    style={{ backgroundColor: accent }}
                    aria-hidden="true"
                  />

                  <div className="flex items-start gap-3.5 pl-1.5">
                    <div
                      className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-md border border-[#102542]/10 font-display text-lg font-bold"
                      style={{ backgroundColor: `${accent}18`, color: accent }}
                    >
                      {logo ? (
                        <img src={logo} alt={shop.name} className="h-full w-full object-cover" />
                      ) : (
                        shop.name.slice(0, 1).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate font-display text-base font-bold text-[#102542] group-hover:text-[#1A6B72]">
                        {shop.name}
                      </h2>
                      <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-[#465A73]">
                        <TagIcon className="text-xs text-[#1A6B72]" /> {shop.category_type}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#465A73]">
                        <MapPinIcon className="text-xs text-[#465A73]" /> {shop.region}, {shop.district}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[#102542]/10 pl-1.5 pt-3.5">
                    <span className="text-xs text-[#465A73]">
                      {shop.payment_card_enabled ? 'Karta va naqd' : "Naqd to'lov"}
                    </span>
                    <span className="rounded-md bg-[#EEF2F5] px-3 py-1.5 text-xs font-semibold text-[#102542] transition group-hover:bg-[#102542] group-hover:text-[#EEF2F5]">
                      Vitrinani ochish
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
