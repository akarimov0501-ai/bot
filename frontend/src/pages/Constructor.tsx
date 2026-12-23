import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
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
  fetchPaymentProvidersApi,
  fetchShopOrdersApi,
  fetchStorefront,
  fetchWalletApi,
  notifyQrTopupApi,
  registerCustomBotApi,
  saveShopThemeApi,
  updateProductApi,
  updateShopApi,
  upgradeShopToProApi,
  type CustomBotInfo,
  type PaymentProvidersInfo,
} from '@/api/client';
import { isLightHex, ThemeProvider } from '@/context/ThemeContext';
import { StorefrontView } from '@/components/storefront/StorefrontView';
import { AiSetupModal, applyBlocksFromAi, applyThemeFromAi, type AiSetupPayload } from '@/components/constructor/AiSetupModal';
import { MarketingPanel } from '@/components/constructor/MarketingPanel';
import {
  EMPTY_DEAL,
  dealError,
  dealFromProduct,
  dealPayload,
  type DealDraft,
} from '@/components/constructor/DealEditor';
import { ThemeTab } from '@/components/constructor/tabs/ThemeTab';
import { BrandingTab } from '@/components/constructor/tabs/BrandingTab';
import { TextsTab } from '@/components/constructor/tabs/TextsTab';
import { SectionsTab } from '@/components/constructor/tabs/SectionsTab';
import { ShopSettingsTab } from '@/components/constructor/tabs/ShopSettingsTab';
import { ProductsTab } from '@/components/constructor/tabs/ProductsTab';
import { PlanBotTab } from '@/components/constructor/tabs/PlanBotTab';
import { useFeature } from '@/utils/features';
import { SHOP_CATEGORY_TYPES, UZ_REGIONS, getDistrictsForRegion } from '@/data/constants';
import { defaultTheme, demoShop, formatPrice } from '@/data/mock';
import { addBlocks, blockSectionId, createBlock } from '@/data/shopBlocks';
import { applyTemplate, getTemplateFor, type ShopTemplate } from '@/data/shopTemplates';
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
  BookIcon,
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
import { resolveAppRole } from '@/utils/role';
import type {
  BlockType,
  Category,
  Product,
  PromoBanner,
  SectionId,
  ShopBlock,
  Shop,
  ThemeConfig,
  ThemeMode,
} from '@/types';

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

type TabKey = 'theme' | 'branding' | 'texts' | 'sections' | 'shop' | 'products' | 'marketing' | 'bot';

const tabs: { key: TabKey; label: string }[] = [
  { key: 'theme', label: 'Mavzu' },
  { key: 'branding', label: 'Branding' },
  { key: 'texts', label: 'Matnlar' },
  { key: 'sections', label: 'Bloklar' },
  { key: 'shop', label: "Do'kon" },
  { key: 'products', label: 'Mahsulotlar' },
  { key: 'marketing', label: 'Marketing' },
  { key: 'bot', label: "To'lov & Bot" },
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
  const location = useLocation();
  const role = resolveAppRole(location.search, 'seller');
  if (role === 'buyer') {
    return <Navigate to="/catalog" replace />;
  }
  return <ConstructorContent />;
}

function ConstructorContent() {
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
  const debtLedgerEnabled = useFeature('debt_ledger');
  const [authWarning, setAuthWarning] = useState('');

  const [categories, setCategories] = useState<Category[]>(initialCatalog.categories);
  const [products, setProducts] = useState<Product[]>(initialCatalog.products);
  const [effectivePlan, setEffectivePlan] = useState<string>('trial');
  const [trialEndsAt, setTrialEndsAt] = useState<string | null>(null);
  const [joinedAt, setJoinedAt] = useState<string | null>(null);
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
  const [prodComparePrice, setProdComparePrice] = useState('');
  const dealsEnabled = useFeature('product_deals');
  const [prodDeal, setProdDeal] = useState<DealDraft>(EMPTY_DEAL);
  const [prodUnit, setProdUnit] = useState('1 dona');
  const [prodDesc, setProdDesc] = useState('');
  const [prodImgs, setProdImgs] = useState<string[]>([]);
  const [prodCatId, setProdCatId] = useState<number | null>(
    initialCatalog.categories[0]?.id ?? null,
  );
  const [prodMsg, setProdMsg] = useState('');
  const [prodSaving, setProdSaving] = useState(false);
  const [prodSearch, setProdSearch] = useState('');
  const [prodFilterCat, setProdFilterCat] = useState<'all' | 'none' | number>('all');

  const [tab, setTab] = useState<TabKey>(() =>
    searchParams.get('tab') === 'bot' ? 'bot' : 'theme',
  );
  const [mobilePane, setMobilePane] = useState<'edit' | 'preview'>('edit');
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState<'idle' | 'saved' | 'offline'>('idle');
  const [saveError, setSaveError] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmDeleteShop, setConfirmDeleteShop] = useState(false);
  const [deletingShop, setDeletingShop] = useState(false);

  const [topupProvider, setTopupProvider] = useState<'click' | 'payme'>('click');
  const [topupAmount, setTopupAmount] = useState('15000');
  const [topupLoading, setTopupLoading] = useState(false);
  const [topupCheckoutUrl, setTopupCheckoutUrl] = useState<string | null>(null);
  const [paymentProviders, setPaymentProviders] = useState<PaymentProvidersInfo | null>(null);
  const [qrNotifying, setQrNotifying] = useState(false);
  const [showAiSetup, setShowAiSetup] = useState(false);

  const [newShopOpen, setNewShopOpen] = useState(() => searchParams.get('new') === '1');
  const [newShopName, setNewShopName] = useState('');
  const [newShopRegion, setNewShopRegion] = useState(REGION_OPTIONS[0]);
  const [newShopDistrict, setNewShopDistrict] = useState(
    () => getDistrictsForRegion(REGION_OPTIONS[0])[0] ?? ''
  );
  const [newShopCatType, setNewShopCatType] = useState(CATEGORY_TYPE_OPTIONS[0]);
  const [newShopPublic, setNewShopPublic] = useState(true);
  const [newShopTemplate, setNewShopTemplate] = useState(true);
  const [templateRun, setTemplateRun] = useState<{
    base: ThemeConfig;
    result: ThemeConfig;
    categoryType: string;
  } | null>(null);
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
          } else if (e.status === 403) {
            authErrMsg = e.message;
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
        setProducts(
          res.products.map((p) => ({
            ...p,
            price: Number(p.price),
            compare_at_price: p.compare_at_price != null ? Number(p.compare_at_price) : null,
          })),
        );
        setProdCatId(res.categories[0]?.id ?? null);
        setEffectivePlan(res.effective_plan);
        setTrialEndsAt(res.trial_ends_at ?? null);
        setJoinedAt(res.joined_at ?? null);
        setProEndsAt(res.pro_ends_at ?? null);
        if (res.effective_plan === 'unpaid') {
          setTab('bot');
        }
        setOnlineLoaded(true);
        const owned = ownedList.some(
          (s) => s.slug === norm.slug && (!s.access_role || s.access_role === 'owner'),
        );
        const canViewOrders = ownedList.some((s) => s.slug === norm.slug);
        setIsOwner(owned);
        setSaveError('');
        setConfirmDeleteShop(false);
        if (canViewOrders) {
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
      fetchPaymentProvidersApi()
        .then((p) => {
          if (active) setPaymentProviders(p);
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

  const addBlock = (type: BlockType): string => {
    const block = createBlock(type, theme.blocks ?? []);
    setShop((s) => ({ ...s, theme_config: addBlocks(s.theme_config, [block]) }));
    return block.id;
  };

  // Shablon qo'llangach hech narsa tahrirlanmagan bo'lsa, keyingi shablon asl holat ustiga qo'yiladi
  const templateIsFresh = templateRun?.result === theme;

  const handleApplyTemplate = (template: ShopTemplate) => {
    const base = templateIsFresh ? templateRun.base : theme;
    const result = applyTemplate(base, template, products);
    setTemplateRun({ base, result, categoryType: template.categoryType });
    setShop((s) => ({ ...s, theme_config: result }));
  };

  const handleUndoTemplate = () => {
    if (!templateRun) return;
    setShop((s) => ({ ...s, theme_config: templateRun.base }));
    setTemplateRun(null);
  };

  const patchBlock = (id: string, update: (block: ShopBlock) => Partial<ShopBlock>) =>
    setShop((s) => ({
      ...s,
      theme_config: {
        ...s.theme_config,
        blocks: s.theme_config.blocks?.map((b) => (b.id === id ? { ...b, ...update(b) } : b)),
      },
    }));

  const removeBlock = (id: string) =>
    setShop((s) => {
      const section = blockSectionId(id);
      const { blocks, sections_order, sections_hidden } = s.theme_config;
      return {
        ...s,
        theme_config: {
          ...s.theme_config,
          blocks: blocks?.filter((b) => b.id !== id),
          sections_order: sections_order.filter((k) => k !== section),
          sections_hidden: sections_hidden?.filter((k) => k !== section),
        },
      };
    });

  const toggleSection = (key: SectionId) => {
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
        delivery_fee: Number(preparedShop.delivery_fee ?? 0),
        free_delivery_threshold:
          preparedShop.free_delivery_threshold != null && Number(preparedShop.free_delivery_threshold) > 0
            ? Number(preparedShop.free_delivery_threshold)
            : null,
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
    setProdComparePrice('');
    setProdDeal(EMPTY_DEAL);
    setProdUnit('1 dona');
    setProdDesc('');
    setProdImgs([]);
  };

  const startEditProduct = (p: Product) => {
    setProdMsg('');
    setEditingProductId(p.id);
    setProdName(p.name);
    setProdPrice(String(p.price));
    setProdComparePrice(p.compare_at_price != null ? String(p.compare_at_price) : '');
    setProdDeal(dealFromProduct(p));
    setProdUnit(p.unit ?? '');
    setProdDesc(p.description ?? '');
    const imgs =
      Array.isArray(p.image_urls) && p.image_urls.length > 0
        ? p.image_urls
        : p.image_url
        ? [p.image_url]
        : [];
    setProdImgs(imgs);
    setProdCatId(p.category_id ?? null);
  };

  const handleSaveProduct = async () => {
    const cleanName = prodName.trim();
    const numericPrice = Number(prodPrice);
    const numericCompare = prodComparePrice.trim() ? Number(prodComparePrice) : null;
    if (!cleanName) {
      setProdMsg('Mahsulot nomini kiriting');
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setProdMsg("Mahsulot narxi 0 dan katta bo'lishi kerak");
      return;
    }
    if (numericCompare !== null && (!Number.isFinite(numericCompare) || numericCompare <= numericPrice)) {
      setProdMsg("Eski narx (chegirmagacha) joriy narxdan katta bo'lishi kerak");
      return;
    }
    if (dealsEnabled && numericCompare !== null && dealError(prodDeal)) {
      setProdMsg(dealError(prodDeal));
      return;
    }
    if (prodSaving) return;
    const dealFields = dealsEnabled ? dealPayload(prodDeal, numericCompare !== null) : {};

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
        compare_at_price: numericCompare,
        ...dealFields,
        unit: prodUnit.trim() || null,
        image_url: prodImgs[0] ?? null,
        image_urls: prodImgs,
      };
      try {
        const updated = await updateProductApi(shop.slug, editingProductId, payload);
        const nextProds = products.map((p) =>
          p.id === editingProductId
            ? {
                ...updated,
                price: Number(updated.price),
                compare_at_price:
                  updated.compare_at_price != null ? Number(updated.compare_at_price) : null,
              }
            : p,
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
                  compare_at_price: numericCompare,
                  ...dealFields,
                  unit: prodUnit.trim() || undefined,
                  image_url: prodImgs[0] ?? undefined,
                  image_urls: prodImgs,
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
        compare_at_price: numericCompare,
        ...dealFields,
        unit: prodUnit.trim() || undefined,
        image_url: prodImgs[0] ?? undefined,
        image_urls: prodImgs,
        is_available: true,
      });
      const nextProds = [
        ...products,
        {
          ...created,
          price: Number(created.price),
          compare_at_price:
            created.compare_at_price != null ? Number(created.compare_at_price) : null,
        },
      ];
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
          image_url: prodImgs[0] ?? undefined,
          image_urls: prodImgs,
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
      if (sub.joined_at) setJoinedAt(sub.joined_at);
      if (sub.pro_ends_at) setProEndsAt(sub.pro_ends_at);
      const w = await fetchWalletApi();
      setWalletBalance(Number(w.balance));
      setBotMsg(
        sub.plan === 'free'
          ? "✅ Qo'shilish to'lovi to'landi — Abadiy Bepul tarif faollashtirildi!"
          : "✅ PRO tarif 30 kunga faollashtirildi!",
      );
    } catch (e) {
      setBotMsg(e instanceof Error ? e.message : "To'lov holatini yangilashda xatolik");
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

  const handleNotifyQrTopup = async (provider: 'click_qr' | 'paynet_qr' | 'card') => {
    if (qrNotifying) return;
    const amt = Number(topupAmount.replace(/\s+/g, ''));
    if (!Number.isFinite(amt) || amt < 1000) {
      setBotMsg("Minimal to'ldirish summasi 1 000 so'm");
      return;
    }
    setBotMsg('');
    setQrNotifying(true);
    try {
      const res = await notifyQrTopupApi({ provider, amount: amt });
      setBotMsg(`✅ ${res.message}`);
    } catch (e) {
      setBotMsg(e instanceof Error ? e.message : "Adminga xabar yuborishda xatolik");
    } finally {
      setQrNotifying(false);
    }
  };

  const handleApplyAiSetup = async (ai: AiSetupPayload): Promise<string> => {
    setShop((s) => {
      const nextTheme = applyThemeFromAi(s.theme_config, ai);
      if (ai.shop?.phone && !nextTheme.texts.contact_phone) {
        nextTheme.texts.contact_phone = ai.shop.phone;
      }
      if (ai.shop?.description && !nextTheme.texts.about_text) {
        nextTheme.texts.about_text = ai.shop.description;
      }
      if (ai.shop?.address && !nextTheme.texts.footer_note) {
        nextTheme.texts.footer_note = ai.shop.address;
      }
      return {
        ...s,
        ...(ai.shop?.name ? { name: ai.shop.name.trim() } : {}),
        ...(typeof ai.shop?.delivery_fee === 'number' && ai.shop.delivery_fee >= 0
          ? { delivery_fee: ai.shop.delivery_fee }
          : {}),
        ...(ai.shop?.free_delivery_threshold !== undefined
          ? { free_delivery_threshold: ai.shop.free_delivery_threshold }
          : {}),
        ...(ai.shop?.work_hours
          ? {
              work_hours_json: {
                enabled: Boolean(ai.shop.work_hours.enabled ?? true),
                open: ai.shop.work_hours.open || '09:00',
                close: ai.shop.work_hours.close || '22:00',
                days: s.work_hours_json?.days?.length
                  ? s.work_hours_json.days
                  : [1, 2, 3, 4, 5, 6, 7],
              },
            }
          : {}),
        theme_config: nextTheme,
      };
    });
    setSavedFlag('idle');

    let addedProducts = 0;
    let finalCats = categories;
    let finalProds = products;
    if (Array.isArray(ai.products) && ai.products.length > 0 && shop.id > 0) {
      const catMap = new Map<string, number>();
      for (const c of categories) {
        catMap.set(c.name.trim().toLowerCase(), c.id);
      }
      const nextCats = [...categories];
      const nextProds = [...products];

      for (const item of ai.products.slice(0, 15)) {
        if (!item?.name || typeof item.price !== 'number' || item.price <= 0) continue;
        let catId: number | undefined;
        const catName = item.category?.trim();
        if (catName) {
          const existingCatId = catMap.get(catName.toLowerCase());
          if (existingCatId) {
            catId = existingCatId;
          } else {
            try {
              const createdCat = await createCategoryApi(shop.slug, {
                name: catName,
                emoji: '📦',
                sort_order: nextCats.length + 1,
              });
              nextCats.push(createdCat);
              catMap.set(catName.toLowerCase(), createdCat.id);
              catId = createdCat.id;
            } catch {
              // Kategoriya yaratilmasa ham mahsulotni kategoriyasiz qo'shamiz
            }
          }
        }
        try {
          const createdProd = await createProductApi(shop.slug, {
            category_id: catId ?? null,
            name: item.name.trim(),
            price: item.price,
            unit: item.unit?.trim() || '1 dona',
            description: item.description?.trim() || '',
            emoji: '🛍',
            is_available: true,
          });
          nextProds.push(createdProd);
          addedProducts += 1;
        } catch {
          break;
        }
      }
      setCategories(nextCats);
      setProducts(nextProds);
      finalCats = nextCats;
      finalProds = nextProds;
    }

    // Bloklar mahsulotlardan keyin: "Tanlangan mahsulotlar" yangi yaratilganlariga ham bog'lanadi
    setShop((s) => ({
      ...s,
      theme_config: applyBlocksFromAi(s.theme_config, ai, finalCats, finalProds),
    }));

    return addedProducts > 0
      ? `Matnlar, dizayn va ${addedProducts} ta mahsulot qo'shildi! Endi «Saqlash» tugmasini bosing.`
      : `Do'kon matnlari va dizayni yangilandi! Endi «Saqlash» tugmasini bosing.`;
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
      if (newShopTemplate) {
        const themed = applyTemplate(
          normalizeThemeConfig(created.theme_config),
          getTemplateFor(newShopCatType),
          [],
        );
        // Do'kon allaqachon ochilgan: shablon saqlanmasa ham sotuvchini to'xtatmaymiz
        await saveShopThemeApi(created.slug, themed).catch(() => undefined);
      }
      setNewShopOpen(false);
      setNewShopName('');
      setNewShopDistrict(getDistrictsForRegion(newShopRegion)[0] ?? '');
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
            {debtLedgerEnabled && (
              <Link
                to={`/debts/${shop.slug}`}
                className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-white/20 hover:text-white sm:inline-flex"
                aria-label="Nasiya daftari"
                title="Nasiya daftari"
              >
                <BookIcon className="text-sm text-indigo-400" />
                <span className="hidden lg:inline">Nasiya</span>
              </Link>
            )}
            <Link
              to={`/shop/${shop.slug}`}
              className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-white/20 hover:text-white sm:inline-flex"
            >
              <EyeIcon className="text-sm" /> Vitrin
            </Link>
            <button
              type="button"
              onClick={() => setShowAiSetup(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-indigo-400/35 bg-indigo-500/15 px-3 py-2 text-xs font-bold text-indigo-200 transition hover:bg-indigo-500/25"
              title="ChatGPT / AI orqali do'konni avtomatik to'ldirish"
            >
              ✨ <span className="hidden sm:inline">AI to&apos;ldirish</span>
            </button>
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

          {effectivePlan === 'unpaid' && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
              <span>
                ⏳ 7 kunlik sinov muddati tugagan. Do&apos;kon qayta faollashishi va abadiy bepul ishlashi uchun bir martalik Qo&apos;shilish to&apos;lovini amalga oshiring.
              </span>
              {tab !== 'bot' && (
                <button
                  type="button"
                  onClick={() => setTab('bot')}
                  className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-400"
                >
                  To&apos;lov bo&apos;limi
                </button>
              )}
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
              <ThemeTab
                theme={theme}
                categoryType={shop.category_type}
                appliedTemplate={templateIsFresh ? templateRun.categoryType : null}
                onApplyTemplate={handleApplyTemplate}
                onUndoTemplate={handleUndoTemplate}
                patchTheme={patch.theme}
                onModeChange={handleModeChange}
                onBackgroundColorChange={handleBackgroundColorChange}
              />
            )}

            {tab === 'branding' && (
              <BrandingTab
                theme={theme}
                categories={categories}
                patchBranding={patch.branding}
                addPromo={addPromo}
                patchPromo={patchPromo}
                movePromo={movePromo}
                removePromo={removePromo}
              />
            )}

            {tab === 'texts' && (
              <TextsTab shop={shop} theme={theme} patchTexts={patch.texts} />
            )}

            {tab === 'sections' && (
              <SectionsTab
                theme={theme}
                categories={categories}
                products={products}
                toggleSection={toggleSection}
                moveSection={moveSection}
                addBlock={addBlock}
                patchBlock={patchBlock}
                removeBlock={removeBlock}
              />
            )}

            {tab === 'shop' && (
              <ShopSettingsTab
                shop={shop}
                patchShop={patch.shop}
                toggleDay={toggleDay}
                isOwner={isOwner}
                onlineLoaded={onlineLoaded}
                confirmDeleteShop={confirmDeleteShop}
                deletingShop={deletingShop}
                setConfirmDeleteShop={setConfirmDeleteShop}
                setSaveError={setSaveError}
                handleDeleteShop={handleDeleteShop}
              />
            )}

            {tab === 'products' && (
              <ProductsTab
                effectivePlan={effectivePlan}
                categories={categories}
                products={products}
                catName={catName}
                catEmoji={catEmoji}
                catSaving={catSaving}
                setCatName={setCatName}
                setCatEmoji={setCatEmoji}
                handleAddCategory={handleAddCategory}
                handleDeleteCategory={handleDeleteCategory}
                editingProductId={editingProductId}
                prodName={prodName}
                prodPrice={prodPrice}
                prodComparePrice={prodComparePrice}
                deal={dealsEnabled ? { value: prodDeal, onChange: setProdDeal } : undefined}
                prodUnit={prodUnit}
                prodDesc={prodDesc}
                prodImgs={prodImgs}
                prodCatId={prodCatId}
                prodSaving={prodSaving}
                prodMsg={prodMsg}
                prodSearch={prodSearch}
                prodFilterCat={prodFilterCat}
                setProdName={setProdName}
                setProdPrice={setProdPrice}
                setProdComparePrice={setProdComparePrice}
                setProdUnit={setProdUnit}
                setProdDesc={setProdDesc}
                setProdImgs={setProdImgs}
                setProdCatId={setProdCatId}
                setProdSearch={setProdSearch}
                setProdFilterCat={setProdFilterCat}
                resetProductForm={resetProductForm}
                startEditProduct={startEditProduct}
                handleSaveProduct={handleSaveProduct}
                handleToggleProductAvail={handleToggleProductAvail}
                handleDeleteProduct={handleDeleteProduct}
                onGoToPlanTab={() => setTab('bot')}
              />
            )}

            {tab === 'marketing' && (
              <MarketingPanel
                slug={shop.slug}
                effectivePlan={effectivePlan}
              />
            )}

            {tab === 'bot' && (
              <PlanBotTab
                shop={shop}
                patchShop={patch.shop}
                copiedLink={copiedLink}
                handleCopyShopLink={handleCopyShopLink}
                effectivePlan={effectivePlan}
                trialEndsAt={trialEndsAt}
                joinedAt={joinedAt}
                proEndsAt={proEndsAt}
                walletBalance={walletBalance}
                upgradingPlan={upgradingPlan}
                handleUpgradePro={handleUpgradePro}
                topupProvider={topupProvider}
                topupAmount={topupAmount}
                topupLoading={topupLoading}
                topupCheckoutUrl={topupCheckoutUrl}
                setTopupProvider={setTopupProvider}
                setTopupAmount={setTopupAmount}
                handleCreateTopup={handleCreateTopup}
                paymentProviders={paymentProviders}
                qrNotifying={qrNotifying}
                handleNotifyQrTopup={handleNotifyQrTopup}
                shopBots={shopBots}
                botToken={botToken}
                connectingBot={connectingBot}
                botMsg={botMsg}
                setBotToken={setBotToken}
                handleConnectBot={handleConnectBot}
                handleDisconnectBot={handleDisconnectBot}
              />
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
                onChange={(e) => {
                  const nextRegion = e.target.value;
                  setNewShopRegion(nextRegion);
                  const nextDistricts = getDistrictsForRegion(nextRegion);
                  setNewShopDistrict(nextDistricts[0] ?? '');
                }}
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
              >
                {REGION_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Shahar / Tuman">
              <select
                value={newShopDistrict}
                onChange={(e) => setNewShopDistrict(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
              >
                {getDistrictsForRegion(newShopRegion).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </Field>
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
              label="Tayyor shablon bilan boshlash"
              checked={newShopTemplate}
              onChange={setNewShopTemplate}
              hint={`"${getTemplateFor(newShopCatType).name}": sohangizga mos uslub va bloklar`}
            />
            <Toggle
              label="Umumiy katalogda ko'rinsin"
              checked={newShopPublic}
              onChange={setNewShopPublic}
              hint="7 kunlik PRO trial avtomatik yoqiladi"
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

      <AiSetupModal
        open={showAiSetup}
        onClose={() => setShowAiSetup(false)}
        onApply={handleApplyAiSetup}
      />
    </div>
  );
}
