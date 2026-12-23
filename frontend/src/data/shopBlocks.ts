import { normalizeLink, normalizeVideo } from './shopLinks';
import type {
  BenefitIcon,
  BlockSectionId,
  BlockType,
  Product,
  SectionId,
  SectionKey,
  ShopBlock,
  ThemeConfig,
} from '@/types';

/**
 * Sotuvchi qo'shadigan bloklar. Tur yoki chegara o'zgarsa, backenddagi
 * `app/services/shop_blocks.py` ham yangilanishi shart.
 */
/** Hamma sahifalar uchun birga. */
export const MAX_BLOCKS = 60;
export const MAX_FEATURED = 12;
export const MAX_GALLERY = 9;
export const MAX_REVIEWS = 10;
export const MAX_BENEFITS = 6;

export interface BlockTypeDef {
  type: BlockType;
  name: string;
  hint: string;
  /** Joyi tanlanmagan yangi blok shu bo'limdan oldin qo'yiladi. */
  before: SectionKey;
  create: () => Omit<ShopBlock, 'id' | 'type'>;
}

export const blockTypes: BlockTypeDef[] = [
  {
    type: 'text',
    name: 'Matn',
    hint: 'Sarlavha va oddiy matn',
    before: 'info',
    create: () => ({}),
  },
  {
    type: 'button',
    name: 'Tugma',
    hint: 'Kategoriya, sayt yoki telefon',
    before: 'info',
    create: () => ({ button_label: 'Mahsulotlarni ko‘rish', align: 'center' }),
  },
  {
    type: 'video',
    name: 'Video',
    hint: 'YouTube video yoki Shorts',
    before: 'info',
    create: () => ({}),
  },
  {
    type: 'map',
    name: 'Xarita',
    hint: 'Do‘kon joylashuvi',
    before: 'info',
    create: () => ({ title: 'Bizni qanday topasiz' }),
  },
  {
    type: 'featured',
    name: 'Tanlangan mahsulotlar',
    hint: 'Xit yoki yangi mahsulotlar',
    before: 'categories',
    create: () => ({ title: 'Xit mahsulotlar', product_ids: [] }),
  },
  {
    type: 'countdown',
    name: 'Aksiya taymeri',
    hint: 'Aksiya tugashiga qancha qoldi',
    before: 'categories',
    create: () => ({ title: 'Aksiya tugashiga oz qoldi', button_label: 'Aksiyani ko‘rish' }),
  },
  {
    type: 'benefits',
    name: 'Afzalliklar',
    hint: 'Yetkazish, kafolat, to‘lov',
    before: 'categories',
    create: () => ({ title: 'Nega aynan biz?', benefits: [{ icon: 'truck', title: '' }] }),
  },
  {
    type: 'image_text',
    name: 'Rasm va matn',
    hint: 'Do‘kon yoki mahsulot hikoyasi',
    before: 'info',
    create: () => ({}),
  },
  {
    type: 'gallery',
    name: 'Galereya',
    hint: 'Ishlaringiz suratlari',
    before: 'info',
    create: () => ({ title: 'Galereya', images: [] }),
  },
  {
    type: 'reviews',
    name: 'Mijozlar fikri',
    hint: 'Haqiqiy xaridorlar sharhi',
    before: 'info',
    create: () => ({ title: 'Mijozlarimiz fikri', reviews: [{ name: '', text: '', rating: 5 }] }),
  },
];

export const benefitIcons: { value: BenefitIcon; label: string }[] = [
  { value: 'truck', label: 'Yetkazish' },
  { value: 'shield', label: 'Kafolat' },
  { value: 'clock', label: 'Vaqt' },
  { value: 'card', label: 'To‘lov' },
  { value: 'spark', label: 'Sifat' },
  { value: 'tag', label: 'Narx' },
  { value: 'package', label: 'Qadoq' },
  { value: 'phone', label: 'Aloqa' },
];

export const blockTypeByKey = new Map(blockTypes.map((b) => [b.type, b]));

export const sectionLabels: Record<SectionKey, string> = {
  hero: 'Sarlavha (Hero)',
  announcement: "E'lon",
  promos: 'Aksiyalar',
  categories: 'Kategoriyalar',
  products: 'Mahsulotlar',
  info: "Ma'lumotnoma",
  footer: 'Footer',
};

export function getSectionLabel(section: SectionId, block?: ShopBlock): string {
  if (!block) return sectionLabels[section as SectionKey] ?? 'Blok';
  return block.title?.trim() || blockTypeByKey.get(block.type)?.name || 'Blok';
}

const benefitIconSet = new Set<string>(benefitIcons.map((i) => i.value));

export const blockSectionId = (id: string): BlockSectionId => `block:${id}`;

export function findBlock(blocks: ShopBlock[] | undefined, section: SectionId): ShopBlock | undefined {
  return section.startsWith('block:')
    ? blocks?.find((b) => blockSectionId(b.id) === section)
    : undefined;
}

export function createBlock(type: BlockType, existing: ShopBlock[]): ShopBlock {
  let id: string;
  do {
    id = Math.random().toString(36).slice(2, 10);
  } while (!id || existing.some((b) => b.id === id));
  return { id, type, ...blockTypeByKey.get(type)?.create() };
}

/** Bloklarni tartib ro'yxatiga qo'shadi: `before` bo'limidan oldin, topilmasa oxiriga. */
export function insertBlock(order: SectionId[], block: ShopBlock): SectionId[] {
  const at = order.indexOf(blockTypeByKey.get(block.type)?.before ?? 'info');
  const next = [...order];
  next.splice(at === -1 ? next.length : at, 0, blockSectionId(block.id));
  return next;
}

/** `null` — bosh sahifa. */
export type PageId = string | null;

export interface PageLayout {
  order: SectionId[];
  hidden: SectionId[];
}

/** Sahifadagi bo'limlar tartibi. Bosh sahifa bilan qo'shimcha sahifalar farqi shu yerda yopiladi. */
export function getLayout(config: ThemeConfig, pageId: PageId): PageLayout {
  const source = pageId === null ? config : config.pages?.find((p) => p.id === pageId);
  return { order: source?.sections_order ?? [], hidden: source?.sections_hidden ?? [] };
}

function withLayout(
  config: ThemeConfig,
  pageId: PageId,
  change: (layout: PageLayout) => Partial<PageLayout>,
): ThemeConfig {
  const { order, hidden } = { ...getLayout(config, pageId), ...change(getLayout(config, pageId)) };
  const layout = { sections_order: order, sections_hidden: hidden };
  if (pageId === null) return { ...config, ...layout };
  return {
    ...config,
    pages: config.pages?.map((p) => (p.id === pageId ? { ...p, ...layout } : p)),
  };
}

/** Bosh sahifadagi bloklar: shablon va AI boshqa sahifalarga tegmaydi. */
export function getHomeBlocks(config: ThemeConfig): ShopBlock[] {
  const elsewhere = new Set(config.pages?.flatMap((p) => p.sections_order));
  return (config.blocks ?? []).filter((b) => !elsewhere.has(blockSectionId(b.id)));
}

/** Bosh sahifaga, har birini o'z turi uchun qulay joyga qo'shadi (jami MAX_BLOCKS gacha). */
export function addBlocks(config: ThemeConfig, added: ShopBlock[]): ThemeConfig {
  const blocks = [...(config.blocks ?? [])];
  let order = config.sections_order;
  for (const block of added) {
    if (blocks.length >= MAX_BLOCKS) break;
    blocks.push(block);
    order = insertBlock(order, block);
  }
  return { ...config, blocks, sections_order: order };
}

/** Tahrirlash amallari: hammasi yangi konfiguratsiya qaytaradi, eskisi o'zgarmaydi. */
export type UpdateBlock = (block: ShopBlock) => Partial<ShopBlock>;

/** Blokni `index` o'rniga qo'yadi (Tahrirxonada joyini sotuvchi tanlaydi). */
export function insertBlockAt(
  config: ThemeConfig,
  block: ShopBlock,
  index: number,
  pageId: PageId = null,
): ThemeConfig {
  return withLayout(
    { ...config, blocks: [...(config.blocks ?? []), block] },
    pageId,
    ({ order }) => ({
      order: [...order.slice(0, index), blockSectionId(block.id), ...order.slice(index)],
    }),
  );
}

export function patchBlock(config: ThemeConfig, id: string, update: UpdateBlock): ThemeConfig {
  return {
    ...config,
    blocks: config.blocks?.map((b) => (b.id === id ? { ...b, ...update(b) } : b)),
  };
}

export function removeBlock(config: ThemeConfig, id: string, pageId: PageId = null): ThemeConfig {
  const section = blockSectionId(id);
  return withLayout(
    { ...config, blocks: config.blocks?.filter((b) => b.id !== id) },
    pageId,
    ({ order, hidden }) => ({
      order: order.filter((k) => k !== section),
      hidden: hidden.filter((k) => k !== section),
    }),
  );
}

export function toggleSection(
  config: ThemeConfig,
  section: SectionId,
  pageId: PageId = null,
): ThemeConfig {
  return withLayout(config, pageId, ({ hidden }) => ({
    hidden: hidden.includes(section)
      ? hidden.filter((k) => k !== section)
      : [...hidden, section],
  }));
}

/** Ro'yxatdagi elementni ko'chiradi; o'rin noto'g'ri bo'lsa, ro'yxatning o'zi qaytadi. */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || !(from in items) || !(to in items)) return items;
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function moveSection(
  config: ThemeConfig,
  from: number,
  to: number,
  pageId: PageId = null,
): ThemeConfig {
  const { order } = getLayout(config, pageId);
  const next = moveItem(order, from, to);
  return next === order ? config : withLayout(config, pageId, () => ({ order: next }));
}

export function getFeaturedProducts(block: ShopBlock, products: Product[]): Product[] {
  return (block.product_ids ?? [])
    .map((id) => products.find((p) => p.id === id))
    .filter((p): p is Product => Boolean(p?.is_available));
}

/** Blok nega vitrinada chiqmasligini aytadi; hammasi joyida bo'lsa — null. */
export function getBlockIssue(block: ShopBlock, products: Product[]): string | null {
  switch (block.type) {
    case 'featured':
      if (!block.product_ids?.length) return 'Mahsulot tanlang';
      return getFeaturedProducts(block, products).length ? null : 'Tanlangan mahsulotlar tugagan';
    case 'image_text':
      return block.title?.trim() || block.text?.trim() || block.image_url
        ? null
        : 'Rasm yoki matn qo‘shing';
    case 'text':
      return block.title?.trim() || block.text?.trim() ? null : 'Matn yozing';
    case 'button':
      return block.button_label?.trim() ? null : 'Tugma matnini yozing';
    case 'video':
      return normalizeVideo(block.video_url) ? null : 'Video havolasini qo‘ying';
    case 'map':
      return block.lat !== undefined && block.lng !== undefined ? null : 'Joylashuvni belgilang';
    case 'gallery':
      return block.images?.length ? null : 'Rasm yuklang';
    case 'reviews':
      return block.reviews?.some((r) => r.text.trim()) ? null : 'Sharh matnini yozing';
    case 'benefits':
      return block.benefits?.some((b) => b.title.trim()) ? null : 'Afzallik nomini yozing';
    case 'countdown': {
      const end = Date.parse(block.ends_at ?? '');
      if (Number.isNaN(end)) return 'Tugash vaqtini tanlang';
      return end > Date.now() ? null : 'Muddati tugagan';
    }
  }
}

const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v !== '' ? v : undefined;
const num = (v: unknown, limit: number): number | undefined =>
  typeof v === 'number' && Math.abs(v) <= limit ? v : undefined;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object';

export function normalizeBlocks(raw: unknown): ShopBlock[] {
  const blocks: ShopBlock[] = [];
  for (const b of list(raw)) {
    if (!isObj(b) || typeof b.id !== 'string' || !/^[a-z0-9]{1,16}$/.test(b.id)) continue;
    if (!blockTypeByKey.has(b.type as BlockType) || blocks.some((x) => x.id === b.id)) continue;
    const type = b.type as BlockType;
    const block: ShopBlock = { id: b.id, type, title: str(b.title) };
    if (b.bg === 'card' || b.bg === 'soft') block.bg = b.bg;
    if (b.align === 'center') block.align = 'center';
    if (type === 'text' || type === 'image_text' || type === 'countdown' || type === 'map') {
      block.text = str(b.text);
    }
    if (type === 'video') block.video_url = normalizeVideo(str(b.video_url)) ?? undefined;
    if (type === 'map') {
      block.lat = num(b.lat, 90);
      block.lng = num(b.lng, 180);
    }
    if (type === 'image_text' || type === 'countdown' || type === 'button') {
      block.button_label = str(b.button_label);
      block.link_url = normalizeLink(str(b.link_url)) ?? undefined;
      block.link_page_id = str(b.link_page_id);
      block.link_category_id =
        typeof b.link_category_id === 'number' ? b.link_category_id : undefined;
    }
    if (type === 'image_text') block.image_url = str(b.image_url);
    if (type === 'countdown') block.ends_at = str(b.ends_at);
    if (type === 'featured') {
      block.product_ids = list(b.product_ids)
        .filter((id): id is number => typeof id === 'number')
        .slice(0, MAX_FEATURED);
    }
    if (type === 'gallery') {
      block.images = list(b.images)
        .filter((u): u is string => typeof u === 'string' && u !== '')
        .slice(0, MAX_GALLERY);
    }
    if (type === 'reviews') {
      block.reviews = list(b.reviews)
        .filter(isObj)
        .slice(0, MAX_REVIEWS)
        .map((r) => ({
          name: str(r.name) ?? '',
          text: str(r.text) ?? '',
          rating: Math.min(5, Math.max(1, Math.round(Number(r.rating)) || 5)),
        }));
    }
    if (type === 'benefits') {
      block.benefits = list(b.benefits)
        .filter(isObj)
        .slice(0, MAX_BENEFITS)
        .map((x) => ({
          icon: benefitIconSet.has(x.icon as string) ? (x.icon as BenefitIcon) : 'spark',
          title: str(x.title) ?? '',
          text: str(x.text),
        }));
    }
    blocks.push(block);
    if (blocks.length === MAX_BLOCKS) break;
  }
  return blocks;
}
