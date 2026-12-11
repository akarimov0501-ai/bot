import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ApiError,
  createCategoryApi,
  createPaymentInvoiceApi,
  createProductApi,
  createShopApi,
  deleteCategoryApi,
  deleteCustomBotApi,
  deleteProductApi,
  deleteShopApi,
  fetchCustomBotsApi,
  fetchMyShopsApi,
  fetchShopOrdersApi,
  fetchStorefront,
  fetchWalletApi,
  registerCustomBotApi,
  saveShopThemeApi,
  updateProductApi,
  updateShopApi,
  upgradeShopToProApi,
  type CustomBotInfo,
} from '@/api/client';
import { isLightHex, ThemeProvider } from '@/context/ThemeContext';
import { StorefrontView } from '@/components/storefront/StorefrontView';
import { SHOP_CATEGORY_TYPES, UZ_REGIONS } from '@/data/constants';
import { defaultTheme, demoShop, formatPrice } from '@/data/mock';
import {
  clearShopConfig,
  getActiveShopSlug,
  loadLocalCatalog,
  loadOrders,
  loadShop,
  normalizeShop,
  normalizeThemeConfig,
  saveLocalCatalog,
  saveShopConfig,
  setActiveShopSlug,
} from '@/data/shopStore';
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
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  PackageIcon,
  PlusIcon,
  RotateCcwIcon,
  SearchIcon,
  StoreIcon,
  TrashIcon,
  XIcon,
} from '@/components/ui/icons';
import type {
  Category,
  Product,
  PromoBanner,
  SectionKey,
  Shop,
  ThemeConfig,
  ThemeMode,
} from '@/types';

const sectionLabels: Record<SectionKey, string> = {
  hero: 'Sarlavha (Hero)',
  announcement: "E'lon",
  promos: 'Aksiyalar',
  categories: 'Kategoriyalar',
  products: 'Mahsulotlar',
  info: "Ma'lumotnoma",
  footer: 'Footer',
};

const REGION_OPTIONS = UZ_REGIONS;

const CATEGORY_TYPE_OPTIONS = SHOP_CATEGORY_TYPES;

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

const MAX_PROMOS = 5;

export default function Constructor() {
  const { slug: routeSlug } = useParams<{ slug?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialSlug = routeSlug || searchParams.get('shop') || getActiveShopSlug();
  const initialShop = normalizeShop(loadShop(initialSlug) ?? structuredClone(demoShop));
  const initialCatalog = loadLocalCatalog(initialShop.slug);

  const [shop, setShop] = useState<Shop>(initialShop);
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() => JSON.stringify(initialShop));
  const [myShops, setMyShops] = useState<Shop[]>([]);
  const [onlineLoaded, setOnlineLoaded] = useState(false);
  const [isOwner, setIsOwner] = useState(true);
  const [authWarning, setAuthWarning] = useState('');

  const [categories, setCategories] = useState<Category[]>(initialCatalog.categories);
  const [products, setProducts] = useState<Product[]>(initialCatalog.products);
  const [effectivePlan, setEffectivePlan] = useState<string>('trial');
  const [trialEndsAt, setTrialEndsAt] = useState<string | null>(null);
  const [proEndsAt, setProEndsAt] = useState<string | null>(null);
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [customBots, setCustomBots] = useState<CustomBotInfo[]>([]);
  const [newOrdersCount, setNewOrdersCount] = useState<number>(() =>
    loadOrders(initialShop.slug).filter((o) => o.status === 'new').length,
  );

  const [botToken, setBotToken] = useState('');
  const [botMsg, setBotMsg] = useState('');
  const [upgradingPlan, setUpgradingPlan] = useState(false);
  const [connectingBot, setConnectingBot] = useState(false);

  const [catName, setCatName] = useState('');
  const [catEmoji, setCatEmoji] = useState('🛍️');
  const [catSaving, setCatSaving] = useState(false);

  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodUnit, setProdUnit] = useState('1 dona');
  const [prodDesc, setProdDesc] = useState('');
  const [prodImg, setProdImg] = useState('');
  const [prodCatId, setProdCatId] = useState<number | null>(
    initialCatalog.categories[0]?.id ?? null,
  );
  const [prodMsg, setProdMsg] = useState('');
  const [prodSaving, setProdSaving] = useState(false);
  const [prodSearch, setProdSearch] = useState('');
  const [prodFilterCat, setProdFilterCat] = useState<'all' | 'none' | number>('all');

  const [tab, setTab] = useState<TabKey>('theme');
  const [mobilePane, setMobilePane] = useState<'edit' | 'preview'>('edit');
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState<'idle' | 'saved' | 'offline'>('idle');
  const [saveError, setSaveError] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmDeleteShop, setConfirmDeleteShop] = useState(false);
  const [deletingShop, setDeletingShop] = useState(false);

  const [topupProvider, setTopupProvider] = useState<'click' | 'payme'>('click');
  const [topupAmount, setTopupAmount] = useState('49000');
  const [topupLoading, setTopupLoading] = useState(false);
  const [topupCheckoutUrl, setTopupCheckoutUrl] = useState<string | null>(null);

  const [newShopOpen, setNewShopOpen] = useState(() => searchParams.get('new') === '1');
  const [newShopName, setNewShopName] = useState('');
  const [newShopRegion, setNewShopRegion] = useState(REGION_OPTIONS[0]);
  const [newShopDistrict, setNewShopDistrict] = useState('');
  const [newShopCatType, setNewShopCatType] = useState(CATEGORY_TYPE_OPTIONS[0]);
  const [newShopPublic, setNewShopPublic] = useState(true);
  const [newShopErr, setNewShopErr] = useState('');
  const [creatingShop, setCreatingShop] = useState(false);

  useEffect(() => {
    let active = true;
    const requestedSlug = routeSlug || searchParams.get('shop') || '';

    async function loadData() {
      let ownedList: Shop[] = [];
      let apiReachable = false;
      let authErrMsg = '';

      try {
        ownedList = await fetchMyShopsApi();
        apiReachable = true;
        if (active) setMyShops(ownedList.map(normalizeShop));
      } catch (e) {
        if (e instanceof ApiError) {
          apiReachable = true;
          if (e.status === 401) {
            authErrMsg =
              "Avtorizatsiya topilmadi: o'zgarishlar serverga saqlanishi uchun konstruktorni Telegram bot ichidan oching.";
          }
        }
      }
      if (active) setAuthWarning(authErrMsg);

      const targetSlug =
        requestedSlug ||
        (ownedList.length > 0
          ? ownedList.find((s) => s.slug === getActiveShopSlug())?.slug ?? ownedList[0].slug
          : getActiveShopSlug() || demoShop.slug);

      try {
        const res = await fetchStorefront(targetSlug);
        if (!active) return;
        const norm = normalizeShop(res.shop);
        setShop(norm);
        setSavedSnapshot(JSON.stringify(norm));
        setActiveShopSlug(norm.slug);
        setCategories(res.categories);
        setProducts(res.products.map((p) => ({ ...p, price: Number(p.price) })));
        setProdCatId(res.categories[0]?.id ?? null);
        setEffectivePlan(res.effective_plan);
        setTrialEndsAt(res.trial_ends_at ?? null);
        setProEndsAt(res.pro_ends_at ?? null);
        setOnlineLoaded(true);
        const owned = ownedList.some((s) => s.slug === norm.slug);
        setIsOwner(owned);
        setSaveError('');
        setConfirmDeleteShop(false);
        if (owned) {
          fetchShopOrdersApi(norm.slug)
            .then((ordersList) => {
              if (active) setNewOrdersCount(ordersList.filter((o) => o.status === 'new').length);
            })
            .catch(() => {
              if (active) setNewOrdersCount(loadOrders(norm.slug).filter((o) => o.status === 'new').length);
            });
        } else {
          setNewOrdersCount(loadOrders(norm.slug).filter((o) => o.status === 'new').length);
        }
      } catch {
        if (!active) return;
        const local = loadShop(targetSlug) ?? loadShop(demoShop.slug) ?? structuredClone(demoShop);
        const norm = normalizeShop(local);
        const cat = loadLocalCatalog(norm.slug);
        setShop(norm);
        setSavedSnapshot(JSON.stringify(norm));
        setCategories(cat.categories);
        setProducts(cat.products);
        setProdCatId(cat.categories[0]?.id ?? null);
        setOnlineLoaded(apiReachable);
        setIsOwner(!apiReachable || ownedList.some((s) => s.slug === norm.slug));
        setNewOrdersCount(loadOrders(norm.slug).filter((o) => o.status === 'new').length);
      }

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
    }

    loadData();
    return () => {
      active = false;
    };
  }, [routeSlug, searchParams]);

  const theme = shop.theme_config;
  const isDirty = useMemo(() => JSON.stringify(shop) !== savedSnapshot, [shop, savedSnapshot]);
  const shopBots = useMemo(
    () => customBots.filter((b) => b.target_type === 'shop' && b.target_id === shop.id),
    [customBots, shop.id],
  );
  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (prodFilterCat === 'none' && p.category_id != null) return false;
      if (typeof prodFilterCat === 'number' && p.category_id !== prodFilterCat) return false;
      if (q) {
        const hay = `${p.name} ${p.description ?? ''} ${p.unit ?? ''}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [products, prodSearch, prodFilterCat]);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const patch = {
    theme: (p: Partial<ThemeConfig['theme']>) =>
      setShop((s) => ({
        ...s,
        theme_config: { ...s.theme_config, theme: { ...s.theme_config.theme, ...p } },
      })),
    texts: (p: Partial<ThemeConfig['texts']>) =>
      setShop((s) => ({
        ...s,
        theme_config: { ...s.theme_config, texts: { ...s.theme_config.texts, ...p } },
      })),
    branding: (p: Partial<ThemeConfig['branding']>) =>
      setShop((s) => ({
        ...s,
        theme_config: { ...s.theme_config, branding: { ...s.theme_config.branding, ...p } },
      })),
    shop: (p: Partial<Shop>) => setShop((s) => ({ ...s, ...p })),
  };

  const handleModeChange = (mode: ThemeMode) => {
    const bgIsLight = isLightHex(theme.theme.background_color);
    if (mode === 'light' && !bgIsLight) {
      patch.theme({
        mode: 'light',
        background_color: '#F8FAFC',
        card_color: '#FFFFFF',
        text_color: '#0F172A',
      });
    } else if (mode === 'dark' && bgIsLight) {
      patch.theme({
        mode: 'dark',
        background_color: '#0B0F17',
        card_color: '#151B28',
        text_color: '#F8FAFC',
      });
    } else {
      patch.theme({ mode });
    }
  };

  const handleBackgroundColorChange = (background_color: string) => {
    if (theme.theme.mode !== 'auto' && /^#[0-9A-Fa-f]{6}$/.test(background_color)) {
      patch.theme({
        background_color,
        mode: isLightHex(background_color) ? 'light' : 'dark',
      });
    } else {
      patch.theme({ background_color });
    }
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

  const patchPromo = (id: number, p: Partial<PromoBanner>) =>
    patch.branding({
      promo_banners: theme.branding.promo_banners.map((b) => (b.id === id ? { ...b, ...p } : b)),
    });

  const movePromo = (index: number, dir: -1 | 1) => {
    const list = [...theme.branding.promo_banners];
    const target = index + dir;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    patch.branding({ promo_banners: list });
  };

  const addPromo = () => {
    if (theme.branding.promo_banners.length >= MAX_PROMOS) return;
    patch.branding({
      promo_banners: [
        ...theme.branding.promo_banners,
        { id: Date.now(), title: 'Yangi aksiya' },
      ],
    });
  };

  const removePromo = (id: number) =>
    patch.branding({
      promo_banners: theme.branding.promo_banners.filter((b) => b.id !== id),
    });

  const validateShopBeforeSave = (): string | null => {
    if (shop.name.trim().length < 2) return "Do'kon nomi kamida 2 ta belgidan iborat bo'lishi kerak";
    if (shop.region.trim().length < 2) return 'Viloyatni tanlang';
    if (shop.district.trim().length < 2) return 'Shahar yoki tumanni kiriting';
    if (shop.category_type.trim().length < 2) return 'Sohani tanlang';
    if (!shop.payment_cash_enabled && !shop.payment_card_enabled) {
      return "Kamida bitta to'lov usuli (Naqd yoki Karta) yoqilgan bo'lishi kerak";
    }
    if (shop.payment_card_enabled) {
      const digits = (shop.payment_card_number ?? '').replace(/\s+/g, '');
      if (digits.length < 12) {
        return "Kartaga o'tkazma yoqilganda to'liq karta raqamini kiriting";
      }
    }
    if (shop.work_hours_json?.enabled) {
      if (!shop.work_hours_json.open || !shop.work_hours_json.close) {
        return 'Ochilish va yopilish vaqtini kiriting';
      }
      if (!shop.work_hours_json.days || shop.work_hours_json.days.length === 0) {
        return 'Ish kunlaridan kamida bittasini tanlang';
      }
    }
    return null;
  };

  const handleSave = async () => {
    setSaveError('');
    if (authWarning) {
      setSaveError(authWarning);
      return;
    }
    if (onlineLoaded && !isOwner) {
      setSaveError("Siz bu do'konning egasi emassiz. O'z do'koningizni ochib tahrirlang.");
      return;
    }
    const validationErr = validateShopBeforeSave();
    if (validationErr) {
      setSaveError(validationErr);
      return;
    }

    const normalizedTheme = normalizeThemeConfig(shop.theme_config);
    const preparedShop: Shop = {
      ...shop,
      name: shop.name.trim(),
      region: shop.region.trim(),
      district: shop.district.trim(),
      category_type: shop.category_type.trim(),
      channel_id: shop.channel_id?.trim() || null,
      payment_card_number: shop.payment_card_number?.trim() || null,
      payment_card_holder: shop.payment_card_holder?.trim() || null,
      theme_config: normalizedTheme,
    };

    setSaving(true);
    try {
      await saveShopThemeApi(preparedShop.slug, normalizedTheme);
      const updated = await updateShopApi(preparedShop.slug, {
        name: preparedShop.name,
        is_public: preparedShop.is_public,
        region: preparedShop.region,
        district: preparedShop.district,
        category_type: preparedShop.category_type,
        channel_id: preparedShop.channel_id,
        payment_cash_enabled: preparedShop.payment_cash_enabled,
        payment_card_enabled: Boolean(preparedShop.payment_card_enabled),
        payment_card_number: preparedShop.payment_card_number,
        payment_card_holder: preparedShop.payment_card_holder,
        work_hours_json: preparedShop.work_hours_json,
        min_prep_hours: preparedShop.min_prep_hours ?? 0,
      });
      const normUpdated = normalizeShop(updated);
      setShop(normUpdated);
      setSavedSnapshot(JSON.stringify(normUpdated));
      saveShopConfig(normUpdated);
      setActiveShopSlug(normUpdated.slug);
      setMyShops((prev) => prev.map((s) => (s.slug === normUpdated.slug ? normUpdated : s)));
      setSavedFlag('saved');
      setTimeout(() => setSavedFlag('idle'), 2200);
    } catch (err) {
      if (err instanceof ApiError) {
        setSaveError(err.message);
      } else {
        saveShopConfig(preparedShop);
        setActiveShopSlug(preparedShop.slug);
        setShop(preparedShop);
        setSavedSnapshot(JSON.stringify(preparedShop));
        setSavedFlag('offline');
        setTimeout(() => setSavedFlag('idle'), 2400);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    clearShopConfig(shop.slug);
    const resetTheme = normalizeThemeConfig({
      ...structuredClone(defaultTheme),
      texts: {
        ...structuredClone(defaultTheme.texts),
        hero_title: shop.name,
      },
    });
    setShop((s) => ({ ...s, theme_config: resetTheme }));
    setSaveError('');
  };

  const handleAddCategory = async () => {
    const cleanName = catName.trim();
    if (!cleanName || catSaving) return;
    setProdMsg('');
    setCatSaving(true);
    try {
      const created = await createCategoryApi(shop.slug, {
        name: cleanName,
        emoji: catEmoji.trim() || undefined,
        sort_order: categories.length + 1,
      });
      const nextCats = [...categories, created];
      setCategories(nextCats);
      saveLocalCatalog(shop.slug, nextCats, products);
      setProdCatId((prev) => prev ?? created.id);
      setCatName('');
    } catch (e) {
      if (e instanceof ApiError) {
        setProdMsg(e.message);
      } else {
        const localCat: Category = {
          id: Date.now(),
          shop_id: shop.id,
          name: cleanName,
          emoji: catEmoji.trim() || undefined,
          sort_order: categories.length + 1,
        };
        const nextCats = [...categories, localCat];
        setCategories(nextCats);
        saveLocalCatalog(shop.slug, nextCats, products);
        setProdCatId((prev) => prev ?? localCat.id);
        setCatName('');
      }
    } finally {
      setCatSaving(false);
    }
  };

  const handleDeleteCategory = async (categoryId: number) => {
    setProdMsg('');
    const prevCats = categories;
    const prevProds = products;
    const nextCats = categories.filter((c) => c.id !== categoryId);
    const nextProds = products.map((p) =>
      p.category_id === categoryId ? { ...p, category_id: null } : p,
    );
    setCategories(nextCats);
    setProducts(nextProds);
    if (prodCatId === categoryId) {
      setProdCatId(nextCats[0]?.id ?? null);
    }
    patch.branding({
      promo_banners: theme.branding.promo_banners.map((b) =>
        b.link_category_id === categoryId ? { ...b, link_category_id: undefined } : b,
      ),
    });

    try {
      await deleteCategoryApi(shop.slug, categoryId);
      saveLocalCatalog(shop.slug, nextCats, nextProds);
    } catch (e) {
      if (e instanceof ApiError) {
        setCategories(prevCats);
        setProducts(prevProds);
        setProdMsg(e.message);
      } else {
        saveLocalCatalog(shop.slug, nextCats, nextProds);
      }
    }
  };

  const resetProductForm = () => {
    setEditingProductId(null);
    setProdName('');
    setProdPrice('');
    setProdUnit('1 dona');
    setProdDesc('');
    setProdImg('');
  };

  const startEditProduct = (p: Product) => {
    setProdMsg('');
    setEditingProductId(p.id);
    setProdName(p.name);
    setProdPrice(String(p.price));
    setProdUnit(p.unit ?? '');
    setProdDesc(p.description ?? '');
    setProdImg(p.image_url ?? '');
    setProdCatId(p.category_id ?? null);
  };

  const handleSaveProduct = async () => {
    const cleanName = prodName.trim();
    const numericPrice = Number(prodPrice);
    if (!cleanName) {
      setProdMsg('Mahsulot nomini kiriting');
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setProdMsg("Mahsulot narxi 0 dan katta bo'lishi kerak");
      return;
    }
    if (prodSaving) return;

    setProdMsg('');
    setProdSaving(true);
    const validCatId =
      prodCatId !== null && categories.some((c) => c.id === prodCatId) ? prodCatId : null;

    if (editingProductId !== null) {
      const payload = {
        category_id: validCatId,
        name: cleanName,
        description: prodDesc.trim() || null,
        price: numericPrice,
        unit: prodUnit.trim() || null,
        image_url: prodImg || null,
      };
      try {
        const updated = await updateProductApi(shop.slug, editingProductId, payload);
        const nextProds = products.map((p) =>
          p.id === editingProductId ? { ...updated, price: Number(updated.price) } : p,
        );
        setProducts(nextProds);
        saveLocalCatalog(shop.slug, categories, nextProds);
        resetProductForm();
      } catch (e) {
        if (e instanceof ApiError) {
          setProdMsg(e.message);
        } else {
          const nextProds = products.map((p) =>
            p.id === editingProductId
              ? {
                  ...p,
                  category_id: validCatId,
                  name: cleanName,
                  description: prodDesc.trim() || undefined,
                  price: numericPrice,
                  unit: prodUnit.trim() || undefined,
                  image_url: prodImg || undefined,
                }
              : p,
          );
          setProducts(nextProds);
          saveLocalCatalog(shop.slug, categories, nextProds);
          resetProductForm();
        }
      } finally {
        setProdSaving(false);
      }
      return;
    }

    try {
      const created = await createProductApi(shop.slug, {
        category_id: validCatId,
        name: cleanName,
        description: prodDesc.trim() || undefined,
        price: numericPrice,
        unit: prodUnit.trim() || undefined,
        image_url: prodImg || undefined,
        is_available: true,
      });
      const nextProds = [...products, { ...created, price: Number(created.price) }];
      setProducts(nextProds);
      saveLocalCatalog(shop.slug, categories, nextProds);
      resetProductForm();
    } catch (e) {
      if (e instanceof ApiError) {
        setProdMsg(e.message);
      } else {
        const localProd: Product = {
          id: Date.now(),
          shop_id: shop.id,
          category_id: validCatId,
          name: cleanName,
          description: prodDesc.trim() || undefined,
          price: numericPrice,
          unit: prodUnit.trim() || undefined,
          image_url: prodImg || undefined,
          emoji: '🛍️',
          is_available: true,
        };
        const nextProds = [...products, localProd];
        setProducts(nextProds);
        saveLocalCatalog(shop.slug, categories, nextProds);
        resetProductForm();
      }
    } finally {
      setProdSaving(false);
    }
  };

  const handleToggleProductAvail = async (p: Product) => {
    setProdMsg('');
    const next = !p.is_available;
    const prevProds = products;
    const nextProds = products.map((x) => (x.id === p.id ? { ...x, is_available: next } : x));
    setProducts(nextProds);
    try {
      await updateProductApi(shop.slug, p.id, { is_available: next });
      saveLocalCatalog(shop.slug, categories, nextProds);
    } catch (e) {
      if (e instanceof ApiError) {
        setProducts(prevProds);
        setProdMsg(e.message);
      } else {
        saveLocalCatalog(shop.slug, categories, nextProds);
      }
    }
  };

  const handleDeleteProduct = async (id: number) => {
    setProdMsg('');
    const prevProds = products;
    const nextProds = products.filter((x) => x.id !== id);
    setProducts(nextProds);
    if (editingProductId === id) resetProductForm();
    try {
      await deleteProductApi(shop.slug, id);
      saveLocalCatalog(shop.slug, categories, nextProds);
    } catch (e) {
      if (e instanceof ApiError) {
        setProducts(prevProds);
        setProdMsg(e.message);
      } else {
        saveLocalCatalog(shop.slug, categories, nextProds);
      }
    }
  };

  const handleUpgradePro = async () => {
    if (upgradingPlan) return;
    setBotMsg('');
    setUpgradingPlan(true);
    try {
      const sub = await upgradeShopToProApi(shop.id);
      setEffectivePlan(sub.plan);
      if (sub.pro_ends_at) setProEndsAt(sub.pro_ends_at);
      const w = await fetchWalletApi();
      setWalletBalance(Number(w.balance));
      setBotMsg('✅ PRO tarif 30 kunga faollashtirildi!');
    } catch (e) {
      setBotMsg(e instanceof Error ? e.message : 'Tarifni yangilashda xatolik');
    } finally {
      setUpgradingPlan(false);
    }
  };

  const handleCreateTopup = async () => {
    if (topupLoading) return;
    const amt = Number(topupAmount.replace(/\s+/g, ''));
    if (!Number.isFinite(amt) || amt < 1000) {
      setBotMsg("Minimal to'ldirish summasi 1 000 so'm");
      return;
    }
    setBotMsg('');
    setTopupCheckoutUrl(null);
    setTopupLoading(true);
    try {
      const inv = await createPaymentInvoiceApi({ provider: topupProvider, amount: amt });
      if (inv.checkout_url) {
        setTopupCheckoutUrl(inv.checkout_url);
        window.open(inv.checkout_url, '_blank', 'noopener,noreferrer');
        setBotMsg(
          `🧾 Hisob-faktura #${inv.id} yaratildi (${inv.provider.toUpperCase()}). To'lov oynasida yakunlang.`,
        );
      } else {
        setBotMsg(
          `🧾 Hisob-faktura #${inv.id} yaratildi, lekin ${inv.provider.toUpperCase()} kalitlari serverda hali sozlanmagan.`,
        );
      }
    } catch (e) {
      setBotMsg(e instanceof Error ? e.message : "Hisob-faktura yaratishda xatolik");
    } finally {
      setTopupLoading(false);
    }
  };

  const handleDeleteShop = async () => {
    if (deletingShop) return;
    setDeletingShop(true);
    setSaveError('');
    try {
      await deleteShopApi(shop.slug);
      clearShopConfig(shop.slug);
      const remaining = myShops.filter((s) => s.slug !== shop.slug);
      setMyShops(remaining);
      setConfirmDeleteShop(false);
      if (remaining.length > 0) {
        setActiveShopSlug(remaining[0].slug);
        navigate(`/constructor/${remaining[0].slug}`);
      } else {
        setActiveShopSlug(demoShop.slug);
        navigate('/constructor');
      }
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Do'konni o'chirishda xatolik");
    } finally {
      setDeletingShop(false);
    }
  };

  const handleConnectBot = async () => {
    if (!botToken.trim() || connectingBot) return;
    setBotMsg('');
    setConnectingBot(true);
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
    } finally {
      setConnectingBot(false);
    }
  };

  const handleDisconnectBot = async (customBotId: number, username: string) => {
    setBotMsg('');
    try {
      await deleteCustomBotApi(customBotId);
      setCustomBots((prev) => prev.filter((b) => b.id !== customBotId));
      setBotMsg(`🔌 @${username} shaxsiy boti uzildi.`);
    } catch (e) {
      setBotMsg(e instanceof Error ? e.message : 'Botni uzishda xatolik');
    }
  };

  const handleCreateShop = async () => {
    setNewShopErr('');
    if (newShopName.trim().length < 2) {
      setNewShopErr("Do'kon nomi kamida 2 ta belgidan iborat bo'lsin");
      return;
    }
    if (newShopDistrict.trim().length < 2) {
      setNewShopErr('Shahar yoki tumanni kiriting');
      return;
    }
    setCreatingShop(true);
    try {
      const created = await createShopApi({
        name: newShopName.trim(),
        region: newShopRegion,
        district: newShopDistrict.trim(),
        category_type: newShopCatType,
        is_public: newShopPublic,
      });
      setNewShopOpen(false);
      setNewShopName('');
      setNewShopDistrict('');
      setActiveShopSlug(created.slug);
      navigate(`/constructor/${created.slug}`);
    } catch (e) {
      setNewShopErr(e instanceof Error ? e.message : "Do'kon yaratishda xatolik");
    } finally {
      setCreatingShop(false);
    }
  };

  const handleCopyShopLink = async () => {
    const url = `${window.location.origin}/shop/${shop.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      /* ignore */
    }
  };

  const previewShop = useMemo(() => shop, [shop]);

  return (
    <div className="min-h-[100dvh] bg-[#09090B] text-zinc-100 pb-[env(safe-area-inset-bottom)] lg:flex lg:h-[100dvh] lg:flex-col lg:overflow-hidden lg:pb-0">
      <header className="sticky top-0 z-30 shrink-0 border-b border-white/10 bg-[#09090B]/90 backdrop-blur-xl">
        <div className="mx-auto flex min-h-[56px] max-w-6xl items-center justify-between gap-3 px-4 py-1.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              to={`/shop/${shop.slug}`}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/10 bg-zinc-900 text-zinc-300 transition hover:border-white/20 hover:text-white"
              aria-label="Do'konga qaytish"
            >
              <ArrowLeftIcon className="text-sm" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-extrabold tracking-tight sm:text-base">
                  Do'kon konstruktori
                </h1>
                {myShops.length > 1 && (
                  <select
                    value={shop.slug}
                    onChange={(e) => {
                      setActiveShopSlug(e.target.value);
                      navigate(`/constructor/${e.target.value}`);
                    }}
                    className="hidden rounded-lg border border-white/10 bg-zinc-900 px-2 py-1 text-xs font-semibold text-zinc-200 outline-none focus:border-indigo-400 sm:block"
                    aria-label="Do'konni tanlash"
                  >
                    {myShops.map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <p className="truncate text-[11px] text-zinc-500">
                {shop.name} · /{shop.slug}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setNewShopErr('');
                setNewShopOpen(true);
              }}
              className="hidden items-center gap-1 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-indigo-400/50 hover:text-white md:inline-flex"
            >
              <PlusIcon className="text-xs text-indigo-400" /> Yangi do'kon
            </button>
            <Link
              to="/catalog"
              className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-white/20 hover:text-white lg:inline-flex"
            >
              Katalog
            </Link>
            <Link
              to={`/orders/${shop.slug}`}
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
              to={`/shop/${shop.slug}`}
              className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-white/20 hover:text-white sm:inline-flex"
            >
              <EyeIcon className="text-sm" /> Vitrin
            </Link>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-400 transition hover:border-white/20 hover:text-white"
              title="Dizaynni asl holatiga qaytarish"
            >
              <RotateCcwIcon className="text-xs" />
              <span className="hidden md:inline">Tiklash</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className={`relative inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white transition disabled:opacity-60 ${
                savedFlag === 'saved'
                  ? 'bg-emerald-600 shadow-[0_6px_20px_-4px_rgba(16,185,129,0.5)]'
                  : savedFlag === 'offline'
                  ? 'bg-amber-600 shadow-[0_6px_20px_-4px_rgba(245,158,11,0.5)]'
                  : 'bg-[#1A6B72] shadow-[0_6px_20px_-4px_rgba(26,107,114,0.5)] hover:bg-[#22838B]'
              }`}
            >
              {savedFlag !== 'idle' && <CheckIcon className="text-xs" />}
              {saving
                ? 'Saqlanmoqda...'
                : savedFlag === 'saved'
                ? 'Saqlandi'
                : savedFlag === 'offline'
                ? 'Offline saqlandi'
                : 'Saqlash'}
              {isDirty && savedFlag === 'idle' && !saving && (
                <span className="h-1.5 w-1.5 rounded-full bg-amber-300" title="Saqlanmagan o'zgarishlar" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobil Tahrirlash / Ko'rish almashtirgichi */}
      <div className="mx-auto w-full max-w-6xl px-4 pt-3 lg:hidden">
        <div
          role="tablist"
          aria-label="Konstruktor ko'rinishi"
          className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-zinc-900/90 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === 'edit'}
            onClick={() => setMobilePane('edit')}
            className={`min-h-[40px] rounded-lg text-xs font-semibold transition ${
              mobilePane === 'edit'
                ? 'bg-[#1A6B72] text-white shadow-sm'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            Tahrirlash
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === 'preview'}
            onClick={() => setMobilePane('preview')}
            className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition ${
              mobilePane === 'preview'
                ? 'bg-[#1A6B72] text-white shadow-sm'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            <EyeIcon className="text-sm" /> Jonli ko&apos;rish
          </button>
        </div>
      </div>

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-6 px-4 py-4 sm:py-5 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_390px]">
        {/* Boshqaruv paneli */}
        <div
          className={`${
            mobilePane === 'edit' ? 'flex' : 'hidden'
          } min-h-0 min-w-0 w-full flex-col lg:order-1 lg:flex`}
        >
          {myShops.length > 0 && (
            <div className="mb-3 flex min-w-0 items-center gap-2 md:hidden">
              <select
                value={shop.slug}
                onChange={(e) => {
                  setActiveShopSlug(e.target.value);
                  navigate(`/constructor/${e.target.value}`);
                }}
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/12 bg-zinc-900 px-3 py-2 text-base font-semibold text-zinc-100 outline-none focus:border-[#2AA3AD] sm:text-sm"
                aria-label="Do'konni tanlash"
              >
                {myShops.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setNewShopErr('');
                  setNewShopOpen(true);
                }}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-white/12 bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-100 hover:border-[#2AA3AD]/60"
              >
                <PlusIcon className="text-xs text-[#2AA3AD]" /> Yangi
              </button>
            </div>
          )}

          {authWarning && (
            <div className="mb-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
              {authWarning}
            </div>
          )}

          {onlineLoaded && !isOwner && !authWarning && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
              <span>
                Siz hozir namuna do'konni ko'ryapsiz (egasi emassiz). O'z do'koningizni ochib tahrirlashingiz mumkin.
              </span>
              <button
                type="button"
                onClick={() => {
                  setNewShopErr('');
                  setNewShopOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-400"
              >
                <PlusIcon className="text-xs" /> O'z do'konimni ochish
              </button>
            </div>
          )}

          {saveError && (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              <span>{saveError}</span>
              <button
                type="button"
                onClick={() => setSaveError('')}
                className="text-rose-300 hover:text-white"
                aria-label="Yopish"
              >
                <XIcon className="text-xs" />
              </button>
            </div>
          )}

          <div className="no-scrollbar scroll-x-strip mb-4 flex w-full max-w-full shrink-0 gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-zinc-900/90 p-1">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`min-h-[40px] flex-1 shrink-0 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  tab === t.key
                    ? 'bg-[#1A6B72] text-white shadow-sm'
                    : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="min-w-0 w-full space-y-5 rounded-2xl border border-white/10 bg-zinc-900/70 p-4 sm:p-5 lg:flex-1 lg:overflow-y-auto">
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
                          type="button"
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
                    onChange={handleModeChange}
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
                    onChange={handleBackgroundColorChange}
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
                    onChange={(logo_url) => patch.branding({ logo_url: logo_url || undefined })}
                    hint="Kvadrat rasm (512×512)"
                  />
                  <ImageUpload
                    label="Hero banner"
                    value={theme.branding.hero_banner_url ?? ''}
                    onChange={(hero_banner_url) =>
                      patch.branding({ hero_banner_url: hero_banner_url || undefined })
                    }
                    hint="Keng muqova (1200×620). Bo'sh bo'lsa gradient ko'rinadi"
                  />
                </div>

                <div className="space-y-3 border-t border-white/10 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Aksiya bannerlari ({theme.branding.promo_banners.length}/{MAX_PROMOS})
                    </span>
                    <button
                      type="button"
                      disabled={theme.branding.promo_banners.length >= MAX_PROMOS}
                      onClick={addPromo}
                      className="inline-flex items-center gap-1 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-indigo-400 disabled:opacity-40"
                    >
                      <PlusIcon className="text-xs" /> Qo'shish
                    </button>
                  </div>
                  {theme.branding.promo_banners.length === 0 && (
                    <p className="text-xs text-zinc-500">Hozircha aksiya bannerlari yo'q.</p>
                  )}
                  {theme.branding.promo_banners.map((b, idx) => (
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
                              {categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.emoji ? `${c.emoji} ` : ''}
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </Field>
                        </div>
                        <div className="mt-6 flex flex-col gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => movePromo(idx, -1)}
                            className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-zinc-400 transition hover:text-white disabled:opacity-25"
                            aria-label="Yuqoriga"
                          >
                            <ChevronUpIcon className="text-xs" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === theme.branding.promo_banners.length - 1}
                            onClick={() => movePromo(idx, 1)}
                            className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-zinc-400 transition hover:text-white disabled:opacity-25"
                            aria-label="Pastga"
                          >
                            <ChevronDownIcon className="text-xs" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removePromo(b.id)}
                            className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-zinc-400 transition hover:border-rose-500/50 hover:text-rose-400"
                            aria-label="O'chirish"
                          >
                            <XIcon className="text-xs" />
                          </button>
                        </div>
                      </div>
                      <ImageUpload
                        label="Banner rasmi (ixtiyoriy)"
                        value={b.image_url ?? ''}
                        onChange={(image_url) =>
                          patchPromo(b.id, { image_url: image_url || undefined })
                        }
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
                  placeholder={shop.name}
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
                <TextAreaField
                  label="Do'kon haqida (Ma'lumotnoma)"
                  value={theme.texts.about_text ?? ''}
                  onChange={(about_text) => patch.texts({ about_text })}
                  placeholder="Do'koningiz, kafolat va yetkazib berish haqida qisqacha yozing"
                />
                <TextField
                  label="Footer manzili"
                  value={theme.texts.footer_note ?? ''}
                  onChange={(footer_note) => patch.texts({ footer_note })}
                />
                <div className="grid gap-4 sm:grid-cols-3">
                  <TextField
                    label="Aloqa telefoni"
                    value={theme.texts.contact_phone ?? ''}
                    onChange={(contact_phone) => patch.texts({ contact_phone })}
                    placeholder="+998 90 123-45-67"
                  />
                  <TextField
                    label="Telegram"
                    value={theme.texts.telegram_url ?? ''}
                    onChange={(telegram_url) => patch.texts({ telegram_url })}
                    placeholder="@username"
                  />
                  <TextField
                    label="Instagram"
                    value={theme.texts.instagram_url ?? ''}
                    onChange={(instagram_url) => patch.texts({ instagram_url })}
                    placeholder="@instagram"
                  />
                </div>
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
                            type="button"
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
                            type="button"
                            onClick={() => moveSection(i, -1)}
                            disabled={i === 0}
                            className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-zinc-300 transition hover:bg-white/5 disabled:opacity-25"
                            aria-label="Yuqoriga"
                          >
                            <ChevronUpIcon className="text-sm" />
                          </button>
                          <button
                            type="button"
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
                <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/40 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Asosiy ma'lumotlar
                  </p>
                  <TextField
                    label="Do'kon nomi"
                    value={shop.name}
                    onChange={(name) => patch.shop({ name })}
                    placeholder="Masalan: Madina Tortlari"
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Viloyat">
                      <select
                        value={shop.region}
                        onChange={(e) => patch.shop({ region: e.target.value })}
                        className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                      >
                        {!REGION_OPTIONS.includes(shop.region) && (
                          <option value={shop.region}>{shop.region}</option>
                        )}
                        {REGION_OPTIONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <TextField
                      label="Shahar / Tuman"
                      value={shop.district}
                      onChange={(district) => patch.shop({ district })}
                      placeholder="Masalan: Farg'ona shahri"
                    />
                  </div>
                  <Field label="Soha">
                    <select
                      value={shop.category_type}
                      onChange={(e) => patch.shop({ category_type: e.target.value })}
                      className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                    >
                      {!CATEGORY_TYPE_OPTIONS.includes(shop.category_type) && (
                        <option value={shop.category_type}>{shop.category_type}</option>
                      )}
                      {CATEGORY_TYPE_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>

                <Toggle
                  label="Naqd pul"
                  checked={shop.payment_cash_enabled}
                  onChange={(nextCash) => {
                    if (!nextCash && !shop.payment_card_enabled) {
                      setSaveError("Kamida bitta to'lov usuli yoqilgan bo'lishi kerak");
                      return;
                    }
                    setSaveError('');
                    patch.shop({ payment_cash_enabled: nextCash });
                  }}
                  hint="Buyurtmani qabul qilganda naqd to'lash"
                />
                <Toggle
                  label="Kartaga o'tkazma"
                  checked={Boolean(shop.payment_card_enabled)}
                  onChange={(nextCard) => {
                    if (!nextCard && !shop.payment_cash_enabled) {
                      setSaveError("Kamida bitta to'lov usuli yoqilgan bo'lishi kerak");
                      return;
                    }
                    setSaveError('');
                    patch.shop({ payment_card_enabled: nextCard });
                  }}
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
                    max={720}
                    value={shop.min_prep_hours ?? 0}
                    onChange={(e) =>
                      patch.shop({ min_prep_hours: Math.min(720, Math.max(0, Number(e.target.value) || 0)) })
                    }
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
                          days:
                            shop.work_hours_json?.days && shop.work_hours_json.days.length > 0
                              ? shop.work_hours_json.days
                              : [1, 2, 3, 4, 5, 6, 7],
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

                {onlineLoaded && isOwner && (
                  <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-rose-300">Do'konni o'chirish</p>
                        <p className="mt-0.5 text-[11px] text-zinc-400">
                          Barcha mahsulotlar, kategoriyalar va buyurtmalar tarixi o'chiriladi.
                        </p>
                      </div>
                      {!confirmDeleteShop ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteShop(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                        >
                          <TrashIcon className="text-xs" /> O'chirish
                        </button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteShop(false)}
                            className="rounded-xl border border-white/10 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white"
                          >
                            Bekor
                          </button>
                          <button
                            type="button"
                            disabled={deletingShop}
                            onClick={handleDeleteShop}
                            className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                          >
                            {deletingShop ? "O'chirilmoqda..." : "Ha, o'chirish"}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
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
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                    <span>{prodMsg}</span>
                    {prodMsg.toLowerCase().includes('pro') && (
                      <button
                        type="button"
                        onClick={() => setTab('bot')}
                        className="rounded-lg bg-indigo-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-400"
                      >
                        PRO ga o'tish
                      </button>
                    )}
                  </div>
                )}

                {/* Kategoriyalar boshqaruvi */}
                <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/50 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Kategoriyalar ({categories.length})
                  </p>
                  {categories.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {categories.map((c) => (
                        <span
                          key={c.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-zinc-900 px-3 py-1 text-xs font-semibold text-zinc-200"
                        >
                          <span>
                            {c.emoji ? `${c.emoji} ` : ''}
                            {c.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(c.id)}
                            className="text-zinc-400 transition hover:text-rose-400"
                            aria-label={`${c.name} kategoriyasini o'chirish`}
                          >
                            <XIcon className="text-[11px]" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      value={catEmoji}
                      onChange={(e) => setCatEmoji(e.target.value)}
                      placeholder="🎂"
                      maxLength={4}
                      className="w-12 rounded-xl border border-white/10 bg-zinc-900 px-2 py-2 text-center text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <input
                      value={catName}
                      onChange={(e) => setCatName(e.target.value)}
                      placeholder="Yangi kategoriya nomi"
                      className="flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <button
                      type="button"
                      disabled={!catName.trim() || catSaving}
                      onClick={handleAddCategory}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-zinc-800 px-3 py-2 text-xs font-bold text-white transition hover:bg-zinc-700 disabled:opacity-40"
                    >
                      <PlusIcon className="text-xs" /> Qo'shish
                    </button>
                  </div>
                </div>

                {/* Mahsulot qo'shish / tahrirlash */}
                <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/50 p-3.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      {editingProductId !== null ? 'Mahsulotni tahrirlash' : "Yangi mahsulot qo'shish"}
                    </p>
                    {editingProductId !== null && (
                      <button
                        type="button"
                        onClick={resetProductForm}
                        className="text-xs font-semibold text-zinc-400 hover:text-white"
                      >
                        Bekor qilish
                      </button>
                    )}
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input
                      value={prodName}
                      onChange={(e) => setProdName(e.target.value)}
                      placeholder="Nomi (masalan, Medovik 1.5 kg)"
                      className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <input
                      type="number"
                      min={1}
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
                      value={prodCatId ?? ''}
                      onChange={(e) =>
                        setProdCatId(e.target.value ? Number(e.target.value) : null)
                      }
                      className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    >
                      <option value="">— Kategoriyasiz —</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.emoji ? `${c.emoji} ` : ''}
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    value={prodDesc}
                    onChange={(e) => setProdDesc(e.target.value)}
                    rows={2}
                    placeholder="Qisqa tavsif (ixtiyoriy)"
                    className="w-full resize-none rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                  />
                  <ImageUpload
                    label="Mahsulot rasmi (WebP ≤ 150 KB)"
                    value={prodImg}
                    onChange={setProdImg}
                  />
                  <button
                    type="button"
                    disabled={prodSaving}
                    onClick={handleSaveProduct}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-400 disabled:opacity-50"
                  >
                    {editingProductId !== null ? (
                      <>
                        <CheckIcon className="text-xs" /> O'zgarishni saqlash
                      </>
                    ) : (
                      <>
                        <PlusIcon className="text-xs" /> Mahsulot qo'shish
                      </>
                    )}
                  </button>
                </div>

                <div className="space-y-2.5">
                  {products.length > 0 && (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <div className="relative flex-1">
                        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-zinc-500" />
                        <input
                          type="search"
                          value={prodSearch}
                          onChange={(e) => setProdSearch(e.target.value)}
                          placeholder="Mahsulotlardan qidirish..."
                          className="w-full rounded-xl border border-white/10 bg-zinc-950/70 py-2 pl-8 pr-3 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-indigo-400"
                        />
                      </div>
                      <select
                        value={String(prodFilterCat)}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === 'all' || v === 'none') setProdFilterCat(v);
                          else setProdFilterCat(Number(v));
                        }}
                        className="rounded-xl border border-white/10 bg-zinc-950/70 px-3 py-2 text-xs text-zinc-200 outline-none focus:border-indigo-400"
                      >
                        <option value="all">Barcha kategoriyalar ({products.length})</option>
                        <option value="none">Kategoriyasiz</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.emoji ? `${c.emoji} ` : ''}
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {filteredProducts.length === 0 && (
                    <p className="rounded-xl border border-dashed border-white/10 py-6 text-center text-xs text-zinc-500">
                      {products.length === 0
                        ? "Hozircha mahsulot qo'shilmagan."
                        : "Qidiruv bo'yicha mahsulot topilmadi."}
                    </p>
                  )}

                  {filteredProducts.map((p) => {
                    const cat = categories.find((c) => c.id === p.category_id);
                    return (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between gap-2.5 rounded-xl border bg-zinc-950/60 px-3 py-2.5 ${
                          editingProductId === p.id ? 'border-indigo-500' : 'border-white/10'
                        }`}
                      >
                        <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/10 bg-zinc-900">
                          {p.image_url ? (
                            <img src={p.image_url} alt={p.name} className="h-full w-full object-cover" />
                          ) : (
                            <span className="text-sm">{p.emoji || '🛍️'}</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-xs font-bold text-white">{p.name}</p>
                            {cat && (
                              <span className="shrink-0 rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] text-zinc-400">
                                {cat.name}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400 tabular-nums">
                            {formatPrice(p.price)} {p.unit ? `· ${p.unit}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => startEditProduct(p)}
                          className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] font-semibold text-zinc-300 transition hover:border-indigo-400 hover:text-white"
                        >
                          Tahrir
                        </button>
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
                    );
                  })}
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

                <div className="rounded-xl border border-white/10 bg-zinc-950/60 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        Do'kon vitrinasi havolasi
                      </p>
                      <p className="mt-1 truncate font-mono text-xs text-zinc-200">
                        /shop/{shop.slug}
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-500">
                        Telegram deep-link: <span className="font-mono">startapp=shop_{shop.slug}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyShopLink}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 hover:border-indigo-400"
                    >
                      {copiedLink ? <CheckIcon className="text-emerald-400" /> : <CopyIcon />}
                      {copiedLink ? 'Nusxalandi' : 'Nusxalash'}
                    </button>
                  </div>
                </div>

                <TextField
                  label="Buyurtmalar Telegram kanali (channel_id)"
                  value={shop.channel_id ?? ''}
                  onChange={(channel_id) => patch.shop({ channel_id })}
                  placeholder="-1001234567890 yoki @kanal_username"
                  hint="Yangi buyurtma cheklari shu kanalga inline tugmalar bilan boradi"
                />

                <div className="space-y-2.5 rounded-xl border border-white/10 bg-zinc-950/60 p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">Hamyon balansi:</span>
                    <strong className="text-emerald-400 tabular-nums">{formatPrice(walletBalance)}</strong>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">Joriy tarif:</span>
                    <strong className="uppercase text-indigo-400">{effectivePlan}</strong>
                  </div>
                  {effectivePlan === 'trial' && trialEndsAt && (
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-400">Trial tugash sanasi:</span>
                      <span className="text-zinc-200 tabular-nums">
                        {new Date(trialEndsAt).toLocaleDateString('uz-UZ')}
                      </span>
                    </div>
                  )}
                  {effectivePlan === 'pro' && proEndsAt && (
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-400">PRO tugash sanasi:</span>
                      <span className="text-emerald-300 tabular-nums">
                        {new Date(proEndsAt).toLocaleDateString('uz-UZ')}
                      </span>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={upgradingPlan}
                    onClick={handleUpgradePro}
                    className="w-full rounded-xl bg-indigo-500 py-2.5 text-xs font-bold text-white hover:bg-indigo-400 disabled:opacity-50"
                  >
                    {upgradingPlan
                      ? 'Faollashtirilmoqda...'
                      : effectivePlan === 'pro'
                      ? "PRO tarifni 30 kunga uzaytirish (49 000 so'm)"
                      : "PRO tarifni hamyondan faollashtirish (49 000 so'm/oy)"}
                  </button>
                </div>

                <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/60 p-4">
                  <p className="text-xs font-bold text-white">💳 Hisobni to'ldirish (Click / Payme)</p>
                  <div className="grid grid-cols-2 gap-2">
                    {(['click', 'payme'] as const).map((prov) => (
                      <button
                        key={prov}
                        type="button"
                        onClick={() => setTopupProvider(prov)}
                        className={`rounded-lg border py-2 text-xs font-bold uppercase transition ${
                          topupProvider === prov
                            ? 'border-indigo-400 bg-indigo-500/20 text-white'
                            : 'border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {prov}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[49000, 98000, 147000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTopupAmount(String(preset))}
                        className="rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-zinc-300 hover:border-indigo-400"
                      >
                        {formatPrice(preset)}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={1000}
                      step={1000}
                      value={topupAmount}
                      onChange={(e) => setTopupAmount(e.target.value)}
                      placeholder="49000"
                      className="flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <button
                      type="button"
                      disabled={topupLoading}
                      onClick={handleCreateTopup}
                      className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {topupLoading ? 'Yaratilmoqda...' : "To'ldirish"}
                    </button>
                  </div>
                  {topupCheckoutUrl && (
                    <a
                      href={topupCheckoutUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="block rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-center text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                    >
                      🔗 To'lov sahifasini ochish ({topupProvider.toUpperCase()})
                    </a>
                  )}
                </div>

                <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/60 p-4">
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
                      disabled={!botToken.trim() || connectingBot}
                      onClick={handleConnectBot}
                      className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {connectingBot ? 'Ulanmoqda...' : 'Ulash'}
                    </button>
                  </div>
                  {shopBots.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {shopBots.map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200"
                        >
                          <div className="min-w-0 truncate">
                            ✅ Ulangan bot:{' '}
                            <a
                              href={`https://t.me/${b.bot_username}`}
                              target="_blank"
                              rel="noreferrer"
                              className="font-bold underline hover:text-white"
                            >
                              @{b.bot_username}
                            </a>{' '}
                            <span className="text-emerald-300/70">(ID: {b.bot_id})</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDisconnectBot(b.id, b.bot_username)}
                            className="shrink-0 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2 py-1 text-[10px] font-bold text-rose-300 hover:bg-rose-500/20"
                          >
                            Uzish
                          </button>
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
        <div
          className={`${
            mobilePane === 'preview' ? 'flex' : 'hidden'
          } min-w-0 w-full flex-col items-center justify-start lg:order-2 lg:flex lg:min-h-0`}
        >
          <div className="w-full max-w-[375px]">
            <div className="overflow-hidden rounded-[2.4rem] border-[5px] border-zinc-800 bg-zinc-900 shadow-[0_24px_64px_-16px_rgba(0,0,0,0.85)] ring-1 ring-white/10">
              <div className="flex items-center justify-center bg-zinc-950 py-2">
                <span className="h-1.5 w-14 rounded-full bg-zinc-800" />
              </div>
              <div className="no-scrollbar h-[min(560px,calc(100dvh-210px))] overflow-y-auto lg:h-[calc(100dvh-148px)] lg:max-h-[650px]">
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
            <p className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-xs font-medium text-zinc-400">
              <StoreIcon className="text-[#2AA3AD]" /> Jonli ko‘rinish — o‘zgarishlar darhol aks etadi
            </p>
          </div>
        </div>
      </main>

      {/* Yangi do'kon yaratish modali */}
      {newShopOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Yangi do'kon yaratish"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setNewShopOpen(false)}
          />
          <div className="relative w-full max-w-md space-y-4 rounded-2xl border border-white/10 bg-zinc-900 p-5 text-zinc-100 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold">Yangi do'kon ochish</h2>
              <button
                type="button"
                onClick={() => setNewShopOpen(false)}
                className="grid h-8 w-8 place-items-center rounded-xl border border-white/10 text-zinc-400 hover:text-white"
                aria-label="Yopish"
              >
                <XIcon className="text-xs" />
              </button>
            </div>
            <TextField
              label="Do'kon nomi"
              value={newShopName}
              onChange={setNewShopName}
              placeholder="Masalan: Vodiy Shirinliklari"
            />
            <Field label="Viloyat">
              <select
                value={newShopRegion}
                onChange={(e) => setNewShopRegion(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
              >
                {REGION_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </Field>
            <TextField
              label="Shahar / Tuman"
              value={newShopDistrict}
              onChange={setNewShopDistrict}
              placeholder="Masalan: Marg'ilon shahri"
            />
            <Field label="Soha">
              <select
                value={newShopCatType}
                onChange={(e) => setNewShopCatType(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
              >
                {CATEGORY_TYPE_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Toggle
              label="Umumiy katalogda ko'rinsin"
              checked={newShopPublic}
              onChange={setNewShopPublic}
              hint="14 kunlik PRO trial avtomatik yoqiladi"
            />
            {newShopErr && (
              <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {newShopErr}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setNewShopOpen(false)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-zinc-300 hover:text-white"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={creatingShop}
                onClick={handleCreateShop}
                className="rounded-xl bg-indigo-500 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-400 disabled:opacity-50"
              >
                {creatingShop ? 'Yaratilmoqda...' : "Do'konni ochish"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
