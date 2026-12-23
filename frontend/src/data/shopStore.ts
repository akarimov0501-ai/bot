import { blockSectionId, insertBlock, normalizeBlocks } from './shopBlocks';
import { normalizePages } from './shopPages';
import { isShopStyle } from './shopStyles';
import { defaultTheme, demoCategories, demoProducts, demoShop } from './mock';
import type {
  BorderRadius,
  Category,
  LayoutMode,
  Order,
  OrderStatus,
  Product,
  SectionId,
  SectionKey,
  Shop,
  ThemeConfig,
  ThemeMode,
} from '@/types';

export const STORAGE_KEY = `shop-config-${demoShop.slug}`;
const ACTIVE_SHOP_KEY = 'ecotizim-active-shop-slug';
const ALL_SECTIONS: SectionKey[] = [
  'hero',
  'announcement',
  'promos',
  'categories',
  'products',
  'info',
  'footer',
];
const VALID_MODES = new Set<ThemeMode>(['light', 'dark', 'auto']);
const VALID_LAYOUTS = new Set<LayoutMode>(['grid_2', 'list_1', 'banner']);
const VALID_RADII = new Set<BorderRadius>(['none', 'sm', 'md', 'lg', 'xl']);

export function getShopConfigKey(slug: string): string {
  return `shop-config-${slug}`;
}

export function getShopOrdersKey(slug: string): string {
  return `shop-orders-${slug}`;
}

export function getShopCatalogKey(slug: string): string {
  return `shop-catalog-${slug}`;
}

export function getActiveShopSlug(): string {
  try {
    return localStorage.getItem(ACTIVE_SHOP_KEY) || demoShop.slug;
  } catch {
    return demoShop.slug;
  }
}

export function setActiveShopSlug(slug: string): void {
  try {
    localStorage.setItem(ACTIVE_SHOP_KEY, slug);
  } catch {
    /* ignore */
  }
}

export function normalizeThemeConfig(raw?: Partial<ThemeConfig> | null): ThemeConfig {
  const base = structuredClone(defaultTheme);
  if (!raw || typeof raw !== 'object') {
    return { ...base, sections_hidden: [], pages: [] };
  }

  const rawTheme = raw.theme;
  if (rawTheme && typeof rawTheme === 'object') {
    if (isShopStyle(rawTheme.style)) base.theme.style = rawTheme.style;
    if (VALID_MODES.has(rawTheme.mode)) base.theme.mode = rawTheme.mode;
    if (VALID_LAYOUTS.has(rawTheme.layout)) base.theme.layout = rawTheme.layout;
    if (VALID_RADII.has(rawTheme.border_radius)) base.theme.border_radius = rawTheme.border_radius;
    if (typeof rawTheme.primary_color === 'string' && rawTheme.primary_color.trim()) {
      base.theme.primary_color = rawTheme.primary_color.trim();
    }
    if (typeof rawTheme.background_color === 'string' && rawTheme.background_color.trim()) {
      base.theme.background_color = rawTheme.background_color.trim();
    }
    if (typeof rawTheme.card_color === 'string' && rawTheme.card_color.trim()) {
      base.theme.card_color = rawTheme.card_color.trim();
    }
    if (typeof rawTheme.text_color === 'string' && rawTheme.text_color.trim()) {
      base.theme.text_color = rawTheme.text_color.trim();
    }
  }

  const rawBranding = raw.branding;
  if (rawBranding && typeof rawBranding === 'object') {
    base.branding.logo_url = rawBranding.logo_url || undefined;
    base.branding.hero_banner_url = rawBranding.hero_banner_url || undefined;
    if (Array.isArray(rawBranding.promo_banners)) {
      base.branding.promo_banners = rawBranding.promo_banners
        .filter((b) => b && typeof b === 'object')
        .slice(0, 5)
        .map((b, i) => ({
          id: typeof b.id === 'number' ? b.id : i + 1,
          title: typeof b.title === 'string' ? b.title : '',
          image_url: b.image_url || undefined,
          link_category_id: typeof b.link_category_id === 'number' ? b.link_category_id : undefined,
        }));
    }
  }

  const rawTexts = raw.texts;
  if (rawTexts && typeof rawTexts === 'object') {
    // Bo'sh matnlar bo'shligicha qoladi: `base` — demo do'kon, uning matni boshqa do'konga chiqmasin
    base.texts = {
      hero_title: rawTexts.hero_title ?? undefined,
      hero_subtitle: rawTexts.hero_subtitle ?? undefined,
      announcement: rawTexts.announcement ?? undefined,
      add_to_cart_label: rawTexts.add_to_cart_label ?? base.texts.add_to_cart_label,
      checkout_label: rawTexts.checkout_label ?? base.texts.checkout_label,
      footer_note: rawTexts.footer_note ?? undefined,
      about_text: rawTexts.about_text ?? undefined,
      contact_phone: rawTexts.contact_phone ?? undefined,
      telegram_url: rawTexts.telegram_url ?? undefined,
      instagram_url: rawTexts.instagram_url ?? undefined,
      faqs: Array.isArray(rawTexts.faqs)
        ? rawTexts.faqs
            .filter((f) => f && typeof f.q === 'string' && typeof f.a === 'string')
            .slice(0, 12)
            .map((f) => ({ q: f.q, a: f.a }))
        : undefined,
    };
  }

  const blocks = normalizeBlocks(raw.blocks);
  base.blocks = blocks;
  const validSections = new Set<SectionId>([
    ...ALL_SECTIONS,
    ...blocks.map((b) => blockSectionId(b.id)),
  ]);

  let order: SectionId[] = [];
  if (Array.isArray(raw.sections_order)) {
    for (const s of raw.sections_order) {
      if (validSections.has(s) && !order.includes(s)) {
        order.push(s);
      }
    }
  }
  for (const s of ALL_SECTIONS) {
    if (!order.includes(s)) {
      if (s === 'info' && order.includes('footer')) {
        order.splice(order.indexOf('footer'), 0, s);
      } else {
        order.push(s);
      }
    }
  }
  base.pages = normalizePages(
    raw.pages,
    blocks.map((b) => blockSectionId(b.id)).filter((s) => !order.includes(s)),
  );
  const onPages = new Set(base.pages.flatMap((p) => p.sections_order));
  for (const b of blocks) {
    const section = blockSectionId(b.id);
    if (!order.includes(section) && !onPages.has(section)) order = insertBlock(order, b);
  }
  base.sections_order = order;

  const hidden: SectionId[] = [];
  if (Array.isArray(raw.sections_hidden)) {
    for (const s of raw.sections_hidden) {
      if (order.includes(s) && !hidden.includes(s)) {
        hidden.push(s);
      }
    }
  }
  base.sections_hidden = hidden;

  return base;
}

export function normalizeShop(shop: Shop): Shop {
  return {
    ...shop,
    delivery_fee: shop.delivery_fee != null ? Number(shop.delivery_fee) : 0,
    free_delivery_threshold:
      shop.free_delivery_threshold != null ? Number(shop.free_delivery_threshold) : null,
    theme_config: normalizeThemeConfig(shop.theme_config),
  };
}

export function loadShop(slug: string): Shop | null {
  const isDemo = slug === demoShop.slug;
  const base: Shop | null = isDemo ? structuredClone(demoShop) : null;
  try {
    const raw = localStorage.getItem(getShopConfigKey(slug));
    if (raw) {
      const saved = JSON.parse(raw) as Partial<Shop>;
      if (base) {
        return {
          ...base,
          ...saved,
          theme_config: normalizeThemeConfig(saved.theme_config ?? base.theme_config),
        };
      }
      if (saved && saved.slug && saved.name) {
        return {
          ...(saved as Shop),
          theme_config: normalizeThemeConfig(saved.theme_config),
        };
      }
    }
  } catch {
    /* buzilgan ma'lumot — asosiy shablon bilan davom etamiz */
  }
  return base ? normalizeShop(base) : null;
}

export function saveShopConfig(shop: Shop): void {
  try {
    localStorage.setItem(getShopConfigKey(shop.slug), JSON.stringify(shop));
  } catch {
    /* ignore localStorage quota */
  }
}

export function clearShopConfig(slug: string): void {
  try {
    localStorage.removeItem(getShopConfigKey(slug));
  } catch {
    /* ignore */
  }
}

export function loadLocalCatalog(slug: string): { categories: Category[]; products: Product[] } {
  try {
    const raw = localStorage.getItem(getShopCatalogKey(slug));
    if (raw) {
      const parsed = JSON.parse(raw) as { categories?: Category[]; products?: Product[] };
      if (Array.isArray(parsed.categories) && Array.isArray(parsed.products)) {
        return { categories: parsed.categories, products: parsed.products };
      }
    }
  } catch {
    /* ignore */
  }
  if (slug === demoShop.slug) {
    return {
      categories: structuredClone(demoCategories),
      products: structuredClone(demoProducts),
    };
  }
  return { categories: [], products: [] };
}

export function saveLocalCatalog(
  slug: string,
  categories: Category[],
  products: Product[],
): void {
  try {
    localStorage.setItem(getShopCatalogKey(slug), JSON.stringify({ categories, products }));
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* Buyurtmalar (mock backend o'rnini bosadi — reja 3.4)               */
/* ------------------------------------------------------------------ */

export function loadOrders(slug: string = demoShop.slug): Order[] {
  try {
    const raw = localStorage.getItem(getShopOrdersKey(slug));
    return raw ? (JSON.parse(raw) as Order[]) : [];
  } catch {
    return [];
  }
}

function persistOrders(orders: Order[], slug: string = demoShop.slug): Order[] {
  const key = getShopOrdersKey(slug);
  try {
    localStorage.setItem(key, JSON.stringify(orders));
  } catch {
    /* sig'im to'lgan bo'lsa — chek rasmlarini o'chirib, matnni saqlaymiz */
    try {
      localStorage.setItem(
        key,
        JSON.stringify(orders.map((o) => ({ ...o, payment_receipt_url: undefined }))),
      );
    } catch {
      /* jim o'tkazib yuboramiz */
    }
  }
  return orders;
}

export function saveOrder(order: Order, slug: string = demoShop.slug): Order[] {
  return persistOrders([order, ...loadOrders(slug)], slug);
}

export function updateOrderStatus(
  id: number,
  status: OrderStatus,
  slug: string = demoShop.slug,
): Order[] {
  return persistOrders(
    loadOrders(slug).map((o) => (o.id === id ? { ...o, status } : o)),
    slug,
  );
}
