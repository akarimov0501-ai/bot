import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ApiError,
  createProductApi,
  deleteProductApi,
  fetchCustomBotsApi,
  fetchStorefront,
  fetchWalletApi,
  registerCustomBotApi,
  saveShopThemeApi,
  updateProductApi,
  updateShopApi,
  upgradeShopToProApi,
  type CustomBotInfo,
} from '@/api/client';
import { ThemeProvider } from '@/context/ThemeContext';
import { StorefrontView } from '@/components/storefront/StorefrontView';
import { demoCategories, demoProducts, demoShop, formatPrice } from '@/data/mock';
import { loadOrders, loadShop, STORAGE_KEY } from '@/data/shopStore';
import {
  ColorField,
  Field,
  ImageUpload,
  SegmentedControl,
  TextAreaField,
  TextField,
  Toggle,
} from '@/components/constructor/controls';
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  EyeIcon,
  EyeOffIcon,
  PackageIcon,
  PlusIcon,
  RotateCcwIcon,
  StoreIcon,
  XIcon,
} from '@/components/ui/icons';
import type { Category, Product, PromoBanner, SectionKey, Shop, ThemeConfig, ThemeMode } from '@/types';

const sectionLabels: Record<SectionKey, string> = {
  hero: 'Sarlavha (Hero)',
  announcement: "E'lon",
  promos: 'Aksiyalar',
  categories: 'Kategoriyalar',
  products: 'Mahsulotlar',
  footer: 'Footer',
};

const themePresets: {
  name: string;
  mode: ThemeMode;
  primary_color: string;
  background_color: string;
  card_color: string;
  text_color: string;
}[] = [
  { name: 'Rose Patisserie', mode: 'dark', primary_color: '#E11D48', background_color: '#0B0F17', card_color: '#151B28', text_color: '#F8FAFC' },
  { name: 'Xurmo Fresh', mode: 'light', primary_color: '#228B3B', background_color: '#F7FAF5', card_color: '#FFFFFF', text_color: '#112217' },
  { name: 'Ocean Light', mode: 'light', primary_color: '#0284C7', background_color: '#F1F5F9', card_color: '#FFFFFF', text_color: '#0F172A' },
  { name: 'Amber Espresso', mode: 'dark', primary_color: '#F59E0B', background_color: '#14110F', card_color: '#211C18', text_color: '#FAFAF9' },
  { name: 'Mint Fresh', mode: 'light', primary_color: '#059669', background_color: '#ECFDF5', card_color: '#FFFFFF', text_color: '#064E3B' },
  { name: 'Violet Velvet', mode: 'dark', primary_color: '#8B5CF6', background_color: '#131129', card_color: '#1E1B42', text_color: '#EDE9FE' },
  { name: 'Noir Studio', mode: 'dark', primary_color: '#FAFAFA', background_color: '#09090B', card_color: '#141418', text_color: '#FAFAFA' },
];

const colorPresets = [
  '#E11D48',
  '#F97316',
  '#F59E0B',
  '#10B981',
  '#06B6D4',
  '#0EA5E9',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#FAFAFA',
];

type TabKey = 'theme' | 'branding' | 'texts' | 'sections' | 'shop' | 'products' | 'bot';

const tabs: { key: TabKey; label: string }[] = [
  { key: 'theme', label: 'Mavzu' },
  { key: 'branding', label: 'Branding' },
  { key: 'texts', label: 'Matnlar' },
  { key: 'sections', label: 'Bloklar' },
  { key: 'shop', label: "Do'kon" },
  { key: 'products', label: 'Mahsulotlar' },
  { key: 'bot', label: 'Tarif & Bot' },
];

const dayOptions = [
  { value: 1, label: 'Du' },
  { value: 2, label: 'Se' },
  { value: 3, label: 'Ch' },
  { value: 4, label: 'Pa' },
  { value: 5, label: 'Ju' },
  { value: 6, label: 'Sha' },
  { value: 7, label: 'Yak' },
];

export default function Constructor() {
  const [shop, setShop] = useState<Shop>(() => loadShop(demoShop.slug) as Shop);
  const [categories, setCategories] = useState<Category[]>(demoCategories);
  const [products, setProducts] = useState<Product[]>(demoProducts);
  const [effectivePlan, setEffectivePlan] = useState<string>('trial');
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [customBots, setCustomBots] = useState<CustomBotInfo[]>([]);
  const [botToken, setBotToken] = useState('');
  const [botMsg, setBotMsg] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodUnit, setProdUnit] = useState('1 dona');
  const [prodImg, setProdImg] = useState('');
  const [prodCatId, setProdCatId] = useState<number>(demoCategories[0].id);
  const [prodMsg, setProdMsg] = useState('');
  const [tab, setTab] = useState<TabKey>('theme');
  const [savedFlag, setSavedFlag] = useState(false);

  useEffect(() => {
    let active = true;
    fetchStorefront(demoShop.slug)
      .then((res) => {
        if (!active) return;
        setShop(res.shop);
        if (res.categories.length > 0) {
          setCategories(res.categories);
          setProdCatId(res.categories[0].id);
        }
        setProducts(res.products.map((p) => ({ ...p, price: Number(p.price) })));
        setEffectivePlan(res.effective_plan);
      })
      .catch(() => {
        /* localStorage dan foydalanishda davom etamiz */
      });
    fetchWalletApi()
      .then((w) => {
        if (active) setWalletBalance(Number(w.balance));
      })
      .catch(() => {});
    fetchCustomBotsApi()
      .then((bots) => {
        if (active) setCustomBots(bots);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const theme = shop.theme_config;

  const patch = {
    theme: (p: Partial<ThemeConfig['theme']>) =>
      setShop((s) => ({ ...s, theme_config: { ...s.theme_config, theme: { ...s.theme_config.theme, ...p } } })),
    texts: (p: Partial<ThemeConfig['texts']>) =>
      setShop((s) => ({ ...s, theme_config: { ...s.theme_config, texts: { ...s.theme_config.texts, ...p } } })),
    branding: (p: Partial<ThemeConfig['branding']>) =>
      setShop((s) => ({ ...s, theme_config: { ...s.theme_config, branding: { ...s.theme_config.branding, ...p } } })),
    shop: (p: Partial<Shop>) => setShop((s) => ({ ...s, ...p })),
  };

  const moveSection = (index: number, dir: -1 | 1) => {
    setShop((s) => {
      const order = [...s.theme_config.sections_order];
      const target = index + dir;
      if (target < 0 || target >= order.length) return s;
      [order[index], order[target]] = [order[target], order[index]];
      return { ...s, theme_config: { ...s.theme_config, sections_order: order } };
    });
  };

  const toggleSection = (key: SectionKey) => {
    setShop((s) => {
      const hidden = s.theme_config.sections_hidden ?? [];
      const next = hidden.includes(key)
        ? hidden.filter((k) => k !== key)
        : [...hidden, key];
      return { ...s, theme_config: { ...s.theme_config, sections_hidden: next } };
    });
  };

  const toggleDay = (day: number) => {
    const wh = shop.work_hours_json ?? { enabled: true, open: '09:00', close: '20:00', days: [] };
    patch.shop({
      work_hours_json: {
        ...wh,
        days: wh.days.includes(day)
          ? wh.days.filter((d) => d !== day)
          : [...wh.days, day].sort((a, b) => a - b),
      },
    });
  };

  const newOrdersCount = loadOrders().filter((o) => o.status === 'new').length;

  const patchPromo = (id: number, p: Partial<PromoBanner>) =>
    patch.branding({
      promo_banners: theme.branding.promo_banners.map((b) => (b.id === id ? { ...b, ...p } : b)),
    });

  const addPromo = () =>
    patch.branding({
      promo_banners: [
        ...theme.branding.promo_banners,
        { id: Date.now(), title: 'Yangi aksiya' },
      ],
    });

  const removePromo = (id: number) =>
    patch.branding({
      promo_banners: theme.branding.promo_banners.filter((b) => b.id !== id),
    });

  const handleSave = async () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(shop));
    } catch {
      /* ignore localStorage quota */
    }
    try {
      await saveShopThemeApi(shop.slug, shop.theme_config);
      await updateShopApi(shop.slug, {
        name: shop.name,
        is_public: shop.is_public,
        region: shop.region,
        district: shop.district,
        category_type: shop.category_type,
        channel_id: shop.channel_id,
        payment_cash_enabled: shop.payment_cash_enabled,
        payment_card_enabled: shop.payment_card_enabled,
        payment_card_number: shop.payment_card_number,
        payment_card_holder: shop.payment_card_holder,
        work_hours_json: shop.work_hours_json,
        min_prep_hours: shop.min_prep_hours,
      });
    } catch {
      /* Offline demo rejimda faqat localStorage ga saqlanadi */
    }
    setSavedFlag(true);
    setTimeout(() => setSavedFlag(false), 2000);
  };

  const handleReset = () => {
    localStorage.removeItem(STORAGE_KEY);
    setShop(structuredClone(demoShop));
  };

  const handleAddProduct = async () => {
    if (!prodName.trim() || !Number(prodPrice)) return;
    setProdMsg('');
    try {
      const created = await createProductApi(shop.slug, {
        category_id: prodCatId,
        name: prodName.trim(),
        price: Number(prodPrice),
        unit: prodUnit.trim() || undefined,
        image_url: prodImg || undefined,
        is_available: true,
      });
      setProducts((prev) => [...prev, { ...created, price: Number(created.price) }]);
      setProdName('');
      setProdPrice('');
      setProdImg('');
    } catch (e) {
      if (e instanceof ApiError) {
        setProdMsg(e.message);
      } else {
        const localProd: Product = {
          id: Date.now(),
          shop_id: shop.id,
          category_id: prodCatId,
          name: prodName.trim(),
          price: Number(prodPrice),
          unit: prodUnit.trim() || undefined,
          image_url: prodImg || undefined,
          emoji: '🛍️',
          is_available: true,
        };
        setProducts((prev) => [...prev, localProd]);
        setProdName('');
        setProdPrice('');
        setProdImg('');
      }
    }
  };

  const handleToggleProductAvail = async (p: Product) => {
    const next = !p.is_available;
    setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, is_available: next } : x)));
    try {
      await updateProductApi(shop.slug, p.id, { is_available: next });
    } catch {
      /* offline demo */
    }
  };

  const handleDeleteProduct = async (id: number) => {
    setProducts((prev) => prev.filter((x) => x.id !== id));
    try {
      await deleteProductApi(shop.slug, id);
    } catch {
      /* offline demo */
    }
  };

  const handleUpgradePro = async () => {
    setBotMsg('');
    try {
      const sub = await upgradeShopToProApi(shop.id);
      setEffectivePlan(sub.plan);
      const w = await fetchWalletApi();
      setWalletBalance(Number(w.balance));
      setBotMsg('✅ PRO tarif 30 kunga faollashtirildi!');
    } catch (e) {
      setBotMsg(e instanceof Error ? e.message : 'Tarifni yangilashda xatolik');
    }
  };

  const handleConnectBot = async () => {
    if (!botToken.trim()) return;
    setBotMsg('');
    try {
      const bot = await registerCustomBotApi({
        token: botToken.trim(),
        target_type: 'shop',
        target_id: shop.id,
      });
      setCustomBots((prev) => [bot, ...prev.filter((b) => b.bot_id !== bot.bot_id)]);
      setBotToken('');
      setBotMsg(`✅ @${bot.bot_username} shaxsiy boti webhookka ulandi!`);
    } catch (e) {
      setBotMsg(e instanceof Error ? e.message : 'Botni ulashda xatolik');
    }
  };

  const previewShop = useMemo(() => shop, [shop]);

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 lg:flex lg:h-screen lg:flex-col lg:overflow-hidden">
      <header className="sticky top-0 z-30 shrink-0 border-b border-white/10 bg-[#09090B]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to={`/shop/${demoShop.slug}`}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-zinc-900 text-zinc-300 transition hover:border-white/20 hover:text-white"
              aria-label="Do'konga qaytish"
            >
              <ArrowLeftIcon className="text-sm" />
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-extrabold tracking-tight sm:text-base">
                Do'kon konstruktori
              </h1>
              <p className="truncate text-[11px] text-zinc-500">{shop.name}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              to="/catalog"
              className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-white/20 hover:text-white md:inline-flex"
            >
              Katalog
            </Link>
            <Link
              to="/orders"
              className="relative inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-white/20 hover:text-white"
            >
              <PackageIcon className="text-sm text-indigo-400" />
              <span className="hidden sm:inline">Buyurtmalar</span>
              {newOrdersCount > 0 && (
                <span className="grid h-4 min-w-[1rem] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white tabular-nums">
                  {newOrdersCount}
                </span>
              )}
            </Link>
            <Link
              to={`/shop/${demoShop.slug}`}
              className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-white/20 hover:text-white sm:inline-flex"
            >
              <EyeIcon className="text-sm" /> Vitrini ochish
            </Link>
            <button
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-400 transition hover:border-white/20 hover:text-white"
              title="Asl holatiga qaytarish"
            >
              <RotateCcwIcon className="text-xs" />
              <span className="hidden md:inline">Tiklash</span>
            </button>
            <button
              onClick={handleSave}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white transition ${
                savedFlag
                  ? 'bg-emerald-500 shadow-[0_6px_20px_-4px_rgba(16,185,129,0.5)]'
                  : 'bg-indigo-500 shadow-[0_6px_20px_-4px_rgba(99,102,241,0.5)] hover:bg-indigo-400'
              }`}
            >
              {savedFlag && <CheckIcon className="text-xs" />}
              {savedFlag ? 'Saqlandi' : 'Saqlash'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-5 lg:min-h-0 lg:grid-cols-[1fr_390px]">
        {/* Boshqaruv paneli */}
        <div className="order-2 flex min-h-0 flex-col lg:order-1">
          <div className="no-scrollbar mb-4 flex shrink-0 gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-zinc-900/90 p-1">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`flex-1 shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  tab === t.key
                    ? 'bg-indigo-500 text-white shadow-sm'
                    : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="space-y-5 rounded-2xl border border-white/10 bg-zinc-900/70 p-5 lg:flex-1 lg:overflow-y-auto">
            {tab === 'theme' && (
              <>
                <Field label="Tayyor uslublar">
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {themePresets.map((p) => {
                      const isActive =
                        theme.theme.primary_color.toUpperCase() === p.primary_color.toUpperCase() &&
                        theme.theme.background_color.toUpperCase() === p.background_color.toUpperCase();
                      return (
                        <button
                          key={p.name}
                          onClick={() =>
                            patch.theme({
                              mode: p.mode,
                              primary_color: p.primary_color,
                              background_color: p.background_color,
                              card_color: p.card_color,
                              text_color: p.text_color,
                            })
                          }
                          className={`relative overflow-hidden rounded-xl border p-3 text-left transition ${
                            isActive
                              ? 'border-indigo-400 ring-2 ring-indigo-500/30'
                              : 'border-white/10 hover:border-white/25'
                          }`}
                          style={{ background: p.background_color }}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="h-3.5 w-3.5 rounded-full ring-1 ring-black/20"
                                style={{ background: p.primary_color }}
                              />
                              <span
                                className="h-3.5 w-3.5 rounded-full ring-1 ring-black/20"
                                style={{ background: p.card_color }}
                              />
                            </div>
                            {isActive && (
                              <span className="grid h-4 w-4 place-items-center rounded-full bg-indigo-500 text-[9px] text-white">
                                <CheckIcon />
                              </span>
                            )}
                          </div>
                          <div
                            className="mt-2 truncate text-xs font-bold"
                            style={{ color: p.text_color }}
                          >
                            {p.name}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <SegmentedControl
                    label="Rejim"
                    value={theme.theme.mode}
                    options={[
                      { value: 'light', label: "Yorug'" },
                      { value: 'dark', label: 'Tungi' },
                      { value: 'auto', label: 'Avto' },
                    ]}
                    onChange={(mode) => patch.theme({ mode })}
                  />

                  <SegmentedControl
                    label="Mahsulotlar ko'rinishi"
                    value={theme.theme.layout}
                    options={[
                      { value: 'grid_2', label: '2 ustun' },
                      { value: 'list_1', label: "Ro'yxat" },
                      { value: 'banner', label: 'Katta' },
                    ]}
                    onChange={(layout) => patch.theme({ layout })}
                  />
                </div>

                <ColorField
                  label="Asosiy urg'u rangi"
                  value={theme.theme.primary_color}
                  onChange={(primary_color) => patch.theme({ primary_color })}
                  presets={colorPresets}
                />

                <div className="grid gap-4 sm:grid-cols-3">
                  <ColorField
                    label="Fon"
                    value={theme.theme.background_color}
                    onChange={(background_color) => patch.theme({ background_color })}
                  />
                  <ColorField
                    label="Karta foni"
                    value={theme.theme.card_color}
                    onChange={(card_color) => patch.theme({ card_color })}
                  />
                  <ColorField
                    label="Matn"
                    value={theme.theme.text_color}
                    onChange={(text_color) => patch.theme({ text_color })}
                  />
                </div>

                <SegmentedControl
                  label="Burchak yumaloqligi"
                  value={theme.theme.border_radius}
                  options={[
                    { value: 'none', label: "Yo'q" },
                    { value: 'sm', label: 'Kichik' },
                    { value: 'md', label: "O'rta" },
                    { value: 'lg', label: 'Katta' },
                    { value: 'xl', label: 'XL' },
                  ]}
                  onChange={(border_radius) => patch.theme({ border_radius })}
                />
              </>
            )}

            {tab === 'branding' && (
              <>
                <div className="grid gap-5 sm:grid-cols-2">
                  <ImageUpload
                    label="Logo"
                    rounded
                    value={theme.branding.logo_url ?? ''}
                    onChange={(logo_url) => patch.branding({ logo_url })}
                    hint="Kvadrat rasm (512×512)"
                  />
                  <ImageUpload
                    label="Hero banner"
                    value={theme.branding.hero_banner_url ?? ''}
                    onChange={(hero_banner_url) => patch.branding({ hero_banner_url })}
                    hint="Keng muqova (1200×620). Bo'sh bo'lsa gradient ko'rinadi"
                  />
                </div>

                <div className="space-y-3 border-t border-white/10 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Aksiya bannerlari
                    </span>
                    <button
                      onClick={addPromo}
                      className="inline-flex items-center gap-1 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-indigo-400"
                    >
                      <PlusIcon className="text-xs" /> Qo'shish
                    </button>
                  </div>
                  {theme.branding.promo_banners.length === 0 && (
                    <p className="text-xs text-zinc-500">Hozircha aksiya bannerlari yo'q.</p>
                  )}
                  {theme.branding.promo_banners.map((b) => (
                    <div
                      key={b.id}
                      className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/60 p-3.5"
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex-1 space-y-3">
                          <TextField
                            label="Sarlavha"
                            value={b.title}
                            onChange={(title) => patchPromo(b.id, { title })}
                            placeholder="Masalan: 20% chegirma"
                          />
                          <Field label="Kategoriya havolasi">
                            <select
                              value={b.link_category_id ?? ''}
                              onChange={(e) =>
                                patchPromo(b.id, {
                                  link_category_id: e.target.value ? Number(e.target.value) : undefined,
                                })
                              }
                              className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                            >
                              <option value="">— Havolasiz —</option>
                              {demoCategories.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </Field>
                        </div>
                        <button
                          onClick={() => removePromo(b.id)}
                          className="mt-6 grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-white/10 text-zinc-400 transition hover:border-rose-500/50 hover:text-rose-400"
                          aria-label="O'chirish"
                        >
                          <XIcon className="text-xs" />
                        </button>
                      </div>
                      <ImageUpload
                        label="Banner rasmi (ixtiyoriy)"
                        value={b.image_url ?? ''}
                        onChange={(image_url) => patchPromo(b.id, { image_url })}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}

            {tab === 'texts' && (
              <>
                <TextField
                  label="Hero sarlavha"
                  value={theme.texts.hero_title ?? ''}
                  onChange={(hero_title) => patch.texts({ hero_title })}
                  placeholder="Do'kon nomi"
                />
                <TextAreaField
                  label="Hero tagmatn"
                  value={theme.texts.hero_subtitle ?? ''}
                  onChange={(hero_subtitle) => patch.texts({ hero_subtitle })}
                  placeholder="Masalan: Har kuni yangi pishiriqlar"
                />
                <TextAreaField
                  label="E'lon matni"
                  value={theme.texts.announcement ?? ''}
                  onChange={(announcement) => patch.texts({ announcement })}
                  placeholder="Bo'sh qoldirsangiz bo'lim ko'rinmaydi"
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    label="Savatga tugma matni"
                    value={theme.texts.add_to_cart_label ?? ''}
                    onChange={(add_to_cart_label) => patch.texts({ add_to_cart_label })}
                  />
                  <TextField
                    label="Buyurtma tugma matni"
                    value={theme.texts.checkout_label ?? ''}
                    onChange={(checkout_label) => patch.texts({ checkout_label })}
                  />
                </div>
                <TextField
                  label="Footer manzili"
                  value={theme.texts.footer_note ?? ''}
                  onChange={(footer_note) => patch.texts({ footer_note })}
                />
              </>
            )}

            {tab === 'sections' && (
              <>
                <p className="text-xs leading-relaxed text-zinc-400">
                  Vitrindagi bo'limlarni yoqib-o'chiring yoki joylashuv tartibini o'zgartiring.
                </p>
                <div className="space-y-2">
                  {theme.sections_order.map((key, i) => {
                    const isHidden = (theme.sections_hidden ?? []).includes(key);
                    return (
                      <div
                        key={key}
                        className={`flex items-center gap-3 rounded-xl border border-white/10 bg-zinc-950/60 px-3.5 py-2.5 transition ${
                          isHidden ? 'opacity-50' : ''
                        }`}
                      >
                        <span className="grid h-6 w-6 place-items-center rounded-lg bg-white/5 font-mono text-xs font-bold text-zinc-400">
                          {i + 1}
                        </span>
                        <span className="flex-1 text-sm font-semibold">{sectionLabels[key]}</span>
                        <div className="flex gap-1">
                          <button
                            onClick={() => toggleSection(key)}
                            className={`grid h-8 w-8 place-items-center rounded-lg border border-white/10 transition ${
                              isHidden
                                ? 'text-zinc-500 hover:text-zinc-300'
                                : 'text-emerald-400 hover:bg-emerald-500/10'
                            }`}
                            aria-label={isHidden ? 'Yoqish' : "O'chirish"}
                            title={isHidden ? 'Yoqish' : "O'chirish"}
                          >
                            {isHidden ? <EyeOffIcon className="text-sm" /> : <EyeIcon className="text-sm" />}
                          </button>
                          <button
                            onClick={() => moveSection(i, -1)}
                            disabled={i === 0}
                            className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-zinc-300 transition hover:bg-white/5 disabled:opacity-25"
                            aria-label="Yuqoriga"
                          >
                            <ChevronUpIcon className="text-sm" />
                          </button>
                          <button
                            onClick={() => moveSection(i, 1)}
                            disabled={i === theme.sections_order.length - 1}
                            className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-zinc-300 transition hover:bg-white/5 disabled:opacity-25"
                            aria-label="Pastga"
                          >
                            <ChevronDownIcon className="text-sm" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {tab === 'shop' && (
              <>
                <Toggle
                  label="Naqd pul"
                  checked={shop.payment_cash_enabled}
                  onChange={(payment_cash_enabled) => patch.shop({ payment_cash_enabled })}
                  hint="Buyurtmani qabul qilganda naqd to'lash"
                />
                <Toggle
                  label="Kartaga o'tkazma"
                  checked={Boolean(shop.payment_card_enabled)}
                  onChange={(payment_card_enabled) => patch.shop({ payment_card_enabled })}
                  hint="Mijoz karta raqamini ko'rib, o'zi o'tkazadi"
                />
                {shop.payment_card_enabled && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                      label="Karta raqami"
                      value={shop.payment_card_number ?? ''}
                      onChange={(payment_card_number) => patch.shop({ payment_card_number })}
                      placeholder="8600 0000 0000 0000"
                    />
                    <TextField
                      label="Karta egasi"
                      value={shop.payment_card_holder ?? ''}
                      onChange={(payment_card_holder) => patch.shop({ payment_card_holder })}
                      placeholder="ISM FAMILIYA"
                    />
                  </div>
                )}
                <Field label="Eng kam tayyorlanish vaqti (soat)" hint="0 — tezkor buyurtma">
                  <input
                    type="number"
                    min={0}
                    value={shop.min_prep_hours ?? 0}
                    onChange={(e) => patch.shop({ min_prep_hours: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full rounded-xl border border-white/10 bg-zinc-950/70 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                  />
                </Field>

                <div className="space-y-4 rounded-xl border border-white/10 bg-zinc-950/40 p-4">
                  <Toggle
                    label="Ish vaqtini vitrinda ko'rsatish"
                    checked={Boolean(shop.work_hours_json?.enabled)}
                    onChange={(enabled) =>
                      patch.shop({
                        work_hours_json: {
                          enabled,
                          open: shop.work_hours_json?.open ?? '09:00',
                          close: shop.work_hours_json?.close ?? '20:00',
                          days: shop.work_hours_json?.days ?? [1, 2, 3, 4, 5, 6, 7],
                        },
                      })
                    }
                    hint="Mijozlar Ochilish/Yopilish vaqtini ko'radi"
                  />
                  {shop.work_hours_json?.enabled && (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="Ochilish vaqti">
                          <input
                            type="time"
                            value={shop.work_hours_json.open}
                            onChange={(e) =>
                              patch.shop({
                                work_hours_json: { ...shop.work_hours_json!, open: e.target.value },
                              })
                            }
                            className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                          />
                        </Field>
                        <Field label="Yopilish vaqti">
                          <input
                            type="time"
                            value={shop.work_hours_json.close}
                            onChange={(e) =>
                              patch.shop({
                                work_hours_json: { ...shop.work_hours_json!, close: e.target.value },
                              })
                            }
                            className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                          />
                        </Field>
                      </div>
                      <Field label="Ish kunlari">
                        <div className="flex flex-wrap gap-1.5">
                          {dayOptions.map((d) => {
                            const active = shop.work_hours_json!.days.includes(d.value);
                            return (
                              <button
                                key={d.value}
                                type="button"
                                onClick={() => toggleDay(d.value)}
                                className={`h-9 w-11 rounded-xl text-xs font-bold transition ${
                                  active
                                    ? 'bg-indigo-500 text-white'
                                    : 'border border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
                                }`}
                              >
                                {d.label}
                              </button>
                            );
                          })}
                        </div>
                      </Field>
                    </>
                  )}
                </div>
              </>
            )}

            {tab === 'products' && (
              <>
                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-zinc-950/60 px-3.5 py-2.5 text-xs">
                  <span>
                    Tarif: <strong className="uppercase text-indigo-400">{effectivePlan}</strong>
                  </span>
                  <span className="text-zinc-400 tabular-nums">
                    Mahsulotlar: <strong className="text-white">{products.length}</strong>
                    {effectivePlan === 'free' ? ' / 10 (bepul)' : ' (cheksiz)'}
                  </span>
                </div>

                {prodMsg && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                    {prodMsg}
                  </div>
                )}

                <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/50 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Yangi mahsulot qo'shish
                  </p>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input
                      value={prodName}
                      onChange={(e) => setProdName(e.target.value)}
                      placeholder="Nomi (masalan, Medovik 1.5 kg)"
                      className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <input
                      type="number"
                      value={prodPrice}
                      onChange={(e) => setProdPrice(e.target.value)}
                      placeholder="Narxi (so'm)"
                      className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <input
                      value={prodUnit}
                      onChange={(e) => setProdUnit(e.target.value)}
                      placeholder="Birlik (1 kg, 1 dona)"
                      className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <select
                      value={prodCatId}
                      onChange={(e) => setProdCatId(Number(e.target.value))}
                      className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.emoji} {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <ImageUpload
                    label="Mahsulot rasmi (WebP ≤ 150 KB)"
                    value={prodImg}
                    onChange={setProdImg}
                  />
                  <button
                    type="button"
                    onClick={handleAddProduct}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-400"
                  >
                    <PlusIcon className="text-xs" /> Mahsulot qo'shish
                  </button>
                </div>

                <div className="space-y-2">
                  {products.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-zinc-950/60 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-white">{p.name}</p>
                        <p className="text-[11px] text-zinc-400 tabular-nums">
                          {formatPrice(p.price)} {p.unit ? `· ${p.unit}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleProductAvail(p)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                          p.is_available
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {p.is_available ? 'Mavjud' : 'Tugadi'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(p.id)}
                        className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300"
                        aria-label="O'chirish"
                      >
                        <XIcon className="text-xs" />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}

            {tab === 'bot' && (
              <>
                <Toggle
                  label="Umumiy Katalogda ko'rinish (Opt-in)"
                  checked={shop.is_public}
                  onChange={(is_public) => patch.shop({ is_public })}
                  hint="Yoqilsa, do'kon Viloyat → Shahar → Soha bo'yicha katalogga chiqadi"
                />
                <TextField
                  label="Buyurtmalar Telegram kanali (channel_id)"
                  value={shop.channel_id ?? ''}
                  onChange={(channel_id) => patch.shop({ channel_id })}
                  placeholder="-1001234567890 yoki @kanal_username"
                  hint="Yangi buyurtma cheklari shu kanalga inline tugmalar bilan boradi"
                />

                <div className="rounded-xl border border-white/10 bg-zinc-950/60 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">Hamyon balansi:</span>
                    <strong className="text-emerald-400 tabular-nums">{formatPrice(walletBalance)}</strong>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">Joriy tarif:</span>
                    <strong className="uppercase text-indigo-400">{effectivePlan}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={handleUpgradePro}
                    className="w-full rounded-xl bg-indigo-500 py-2.5 text-xs font-bold text-white hover:bg-indigo-400"
                  >
                    PRO tarifni hamyondan faollashtirish (49 000 so'm/oy)
                  </button>
                </div>

                <div className="rounded-xl border border-white/10 bg-zinc-950/60 p-4 space-y-3">
                  <p className="text-xs font-bold text-white">Shaxsiy Sub-Bot ulash (PRO)</p>
                  <p className="text-[11px] text-zinc-400">
                    @BotFather dan olingan tokenni kiriting — tizim avtomatik webhook ulab, mijozlarga faqat sizning do'koningizni ochadi.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={botToken}
                      onChange={(e) => setBotToken(e.target.value)}
                      placeholder="123456789:AAH..."
                      className="flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <button
                      type="button"
                      onClick={handleConnectBot}
                      className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-400"
                    >
                      Ulash
                    </button>
                  </div>
                  {customBots.length > 0 && (
                    <div className="space-y-1 pt-1">
                      {customBots.map((b) => (
                        <div key={b.id} className="text-[11px] text-emerald-300">
                          ✅ Ulangan bot: <strong>@{b.bot_username}</strong> (ID: {b.bot_id})
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {botMsg && (
                  <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/10 px-3.5 py-2.5 text-xs text-indigo-200">
                    {botMsg}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Jonli telefon ko'rinishi */}
        <div className="order-1 flex flex-col items-center justify-start lg:order-2 lg:min-h-0">
          <div className="w-full max-w-[375px]">
            <div className="overflow-hidden rounded-[2.4rem] border-[5px] border-zinc-800 bg-zinc-900 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.85)] ring-1 ring-white/10">
              <div className="flex items-center justify-center bg-zinc-950 py-2">
                <span className="h-1.5 w-14 rounded-full bg-zinc-800" />
              </div>
              <div className="no-scrollbar h-[520px] overflow-y-auto lg:h-[calc(100vh-148px)] lg:max-h-[650px]">
                <ThemeProvider theme={theme}>
                  <StorefrontView
                    shop={previewShop}
                    categories={categories}
                    products={products}
                    interactive={false}
                  />
                </ThemeProvider>
              </div>
            </div>
            <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-[11px] font-medium text-zinc-500">
              <StoreIcon className="text-indigo-400" /> Jonli ko‘rinish — o‘zgarishlar darhol aks etadi
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
