import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchPublicCatalog } from '@/api/client';
import { demoShop } from '@/data/mock';
import { MapPinIcon, SearchIcon, SlidersIcon, StoreIcon, TagIcon } from '@/components/ui/icons';
import type { Shop } from '@/types';

const REGIONS = [
  'Barchasi',
  "Farg'ona viloyati",
  'Namangan viloyati',
  'Andijon viloyati',
  'Toshkent shahri',
];

const CATEGORIES = [
  'Barchasi',
  'Tort va pishiriqlar',
  'Kafe va taomlar',
  'Kiyim-kechak',
  'Qurilish mollari',
];

export default function Catalog() {
  const [shops, setShops] = useState<Shop[]>([demoShop]);
  const [region, setRegion] = useState('Barchasi');
  const [district, setDistrict] = useState('');
  const [categoryType, setCategoryType] = useState('Barchasi');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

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
        setShops(data.length > 0 ? data : [demoShop]);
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

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 pb-20">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#09090B]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-rose-500/15 text-rose-400">
              <StoreIcon className="text-lg" />
            </div>
            <div>
              <h1 className="text-sm font-extrabold tracking-tight sm:text-base">
                Ochiq Do'konlar Katalogi
              </h1>
              <p className="text-[11px] text-zinc-500">Viloyat → Shahar → Soha bo'yicha</p>
            </div>
          </div>
          <Link
            to="/constructor"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-2 text-xs font-bold text-white transition hover:bg-indigo-400"
          >
            <SlidersIcon className="text-sm" /> Do'kon ochish
          </Link>
        </div>

        {/* Ekotizim modullari navigatsiyasi */}
        <nav className="no-scrollbar mx-auto flex max-w-3xl gap-2 overflow-x-auto px-4 pb-3">
          <Link
            to="/catalog"
            className="shrink-0 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-zinc-950"
          >
            🛍 Katalog
          </Link>
          <Link
            to="/constructor"
            className="shrink-0 rounded-full border border-white/10 bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white"
          >
            🎨 Konstruktor
          </Link>
          <Link
            to="/erp"
            className="shrink-0 rounded-full border border-white/10 bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white"
          >
            🏭 Sex ERP
          </Link>
          <Link
            to="/liga"
            className="shrink-0 rounded-full border border-white/10 bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white"
          >
            ⚽ Futbol Ligasi
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-4 py-5">
        {/* Qidiruv va filterlar */}
        <div className="space-y-3 rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Do'kon yoki kafe nomini qidiring..."
              className="w-full rounded-xl border border-white/10 bg-zinc-950 py-2.5 pl-10 pr-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-200 outline-none focus:border-indigo-500"
            >
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r === 'Barchasi' ? 'Viloyat: Barchasi' : r}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              placeholder="Shahar / tuman (masalan, Farg'ona)"
              className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-500 outline-none focus:border-indigo-500"
            />

            <select
              value={categoryType}
              onChange={(e) => setCategoryType(e.target.value)}
              className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-200 outline-none focus:border-indigo-500"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c === 'Barchasi' ? 'Soha: Barchasi' : c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Natijalar */}
        {loading && (
          <p className="text-center text-xs text-zinc-500">Katalog yuklanmoqda...</p>
        )}

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 bg-zinc-900/40 p-10 text-center">
            <p className="text-sm font-bold text-zinc-300">Mos do'konlar topilmadi</p>
            <p className="mt-1 text-xs text-zinc-500">
              Filterlarni o'zgartiring yoki birinchi bo'lib o'z do'koningizni oching.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {filtered.map((shop) => {
              const primary = shop.theme_config?.theme?.primary_color || '#E11D48';
              const logo = shop.theme_config?.branding?.logo_url;
              return (
                <Link
                  key={shop.slug}
                  to={`/shop/${shop.slug}`}
                  className="group flex flex-col justify-between rounded-2xl border border-white/10 bg-zinc-900/80 p-4 transition hover:border-white/25 hover:bg-zinc-900"
                >
                  <div className="flex items-start gap-3">
                    <div
                      className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/10 text-white font-extrabold"
                      style={{ backgroundColor: `${primary}25`, color: primary }}
                    >
                      {logo ? (
                        <img src={logo} alt={shop.name} className="h-full w-full object-cover" />
                      ) : (
                        shop.name.slice(0, 1).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-sm font-extrabold text-white group-hover:text-indigo-300">
                        {shop.name}
                      </h2>
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-zinc-400">
                        <TagIcon className="text-[11px]" /> {shop.category_type}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-zinc-500">
                        <MapPinIcon className="text-[11px]" /> {shop.region}, {shop.district}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-white/5 pt-3">
                    <span className="text-[11px] text-zinc-400">
                      {shop.payment_card_enabled ? '💳 Karta / 💵 Naqd' : '💵 Naqd to‘lov'}
                    </span>
                    <span
                      className="rounded-lg px-2.5 py-1 text-[11px] font-bold text-white"
                      style={{ backgroundColor: primary }}
                    >
                      Vitrinaga o'tish →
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
