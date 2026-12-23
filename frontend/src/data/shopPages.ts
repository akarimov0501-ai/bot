import {
  MAX_BLOCKS,
  blockSectionId,
  createBlock,
  findBlock,
  getBlockIssue,
  type PageId,
} from './shopBlocks';
import { normalizeLink } from './shopLinks';
import type { BlockType, Product, SectionId, ShopBlock, ShopPage, ThemeConfig } from '@/types';

/** Chegaralar backenddagi `app/services/shop_blocks.py` bilan bir xil bo'lishi shart. */
export const MAX_PAGES = 8;
export const MAX_PAGE_TITLE = 40;
const MAX_PAGE_ID = 40;

export const HOME_TITLE = 'Bosh sahifa';

export const shopPath = (slug: string, pageId: PageId = null): string =>
  `/shop/${slug}${pageId ? `/${pageId}` : ''}`;

export interface PagePreset {
  key: string;
  title: string;
  hint: string;
  /** Matnlar bo'sh qoladi: sotuvchi o'rniga va'da yozib bo'lmaydi. */
  blocks: { type: BlockType; title?: string }[];
}

export const pagePresets: PagePreset[] = [
  {
    key: 'about',
    title: 'Biz haqimizda',
    hint: 'Hikoya, rasm va galereya',
    blocks: [{ type: 'text' }, { type: 'image_text' }, { type: 'gallery', title: 'Ishlarimiz' }],
  },
  {
    key: 'delivery',
    title: 'Yetkazib berish',
    hint: 'Hudud, narx va to‘lov',
    blocks: [
      { type: 'text', title: 'Yetkazib berish hududi va narxi' },
      { type: 'text', title: 'To‘lov usullari' },
      { type: 'text', title: 'Qaytarish va almashtirish' },
    ],
  },
  {
    key: 'contact',
    title: 'Aloqa',
    hint: 'Xarita va qo‘ng‘iroq tugmasi',
    blocks: [{ type: 'text' }, { type: 'button' }, { type: 'map' }],
  },
];

const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', ғ: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y',
  к: 'k', қ: 'q', л: 'l', м: 'm', н: 'n', о: 'o', ў: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u',
  ф: 'f', х: 'x', ҳ: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu',
  я: 'ya',
};

/** Sahifa manzili: "Biz haqimizda" → "biz-haqimizda", band bo'lsa "biz-haqimizda-2". */
export function createPageId(title: string, pages: ShopPage[]): string {
  const latin = [...title.toLowerCase()].map((ch) => CYRILLIC[ch] ?? ch).join('');
  const base =
    latin
      .replace(/['‘’`ʻʼ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, MAX_PAGE_ID - 3)
      .replace(/^-+|-+$/g, '') || 'sahifa';
  let id = base;
  for (let n = 2; pages.some((p) => p.id === id); n += 1) id = `${base}-${n}`;
  return id;
}

export function findPage(config: ThemeConfig, pageId: PageId): ShopPage | undefined {
  return pageId === null ? undefined : config.pages?.find((p) => p.id === pageId);
}

/** Yangi sahifani bloklari bilan qo'shadi (`id` oldindan `createPageId` bilan olinadi). */
export function addPage(
  config: ThemeConfig,
  id: string,
  title: string,
  preset?: PagePreset,
): ThemeConfig {
  const blocks = [...(config.blocks ?? [])];
  const order: SectionId[] = [];
  const phone = normalizeLink(config.texts.contact_phone);
  for (const item of preset?.blocks ?? []) {
    if (blocks.length >= MAX_BLOCKS) break;
    const block = createBlock(item.type, blocks);
    if (item.title) block.title = item.title;
    if (item.type === 'button') {
      // Tayyor sahifadagi tugma faqat qo'ng'iroq uchun: raqam kiritilmagan bo'lsa, kerak emas
      if (!phone) continue;
      block.button_label = 'Qo‘ng‘iroq qilish';
      block.link_url = phone;
    }
    blocks.push(block);
    order.push(blockSectionId(block.id));
  }
  const page: ShopPage = { id, title, in_menu: true, sections_order: order, sections_hidden: [] };
  return { ...config, blocks, pages: [...(config.pages ?? []), page] };
}

export function patchPage(
  config: ThemeConfig,
  id: string,
  change: Partial<Pick<ShopPage, 'title' | 'in_menu'>>,
): ThemeConfig {
  return { ...config, pages: config.pages?.map((p) => (p.id === id ? { ...p, ...change } : p)) };
}

/** Sahifa nusxasi: bloklari ham alohida bo'ladi, biri o'zgarsa ikkinchisi o'zgarmaydi. */
export function duplicatePage(config: ThemeConfig, id: string, newId: string): ThemeConfig {
  const source = findPage(config, id);
  if (!source) return config;
  const blocks = [...(config.blocks ?? [])];
  const copyOf = new Map<SectionId, SectionId>();
  for (const section of source.sections_order) {
    const block = findBlock(config.blocks, section);
    if (!block) continue;
    const copy: ShopBlock = { ...structuredClone(block), id: createBlock(block.type, blocks).id };
    blocks.push(copy);
    copyOf.set(section, blockSectionId(copy.id));
  }
  const copied = (list: SectionId[]) => list.flatMap((s) => copyOf.get(s) ?? []);
  const page: ShopPage = {
    ...source,
    id: newId,
    title: `${source.title.slice(0, MAX_PAGE_TITLE - 6)} nusxa`,
    sections_order: copied(source.sections_order),
    sections_hidden: copied(source.sections_hidden),
  };
  const pages = [...(config.pages ?? [])];
  pages.splice(pages.indexOf(source) + 1, 0, page);
  return { ...config, blocks, pages };
}

/** Sahifani bloklari va unga olib boradigan tugma havolalari bilan birga o'chiradi. */
export function removePage(config: ThemeConfig, id: string): ThemeConfig {
  const sections = new Set(findPage(config, id)?.sections_order);
  return {
    ...config,
    pages: config.pages?.filter((p) => p.id !== id),
    blocks: config.blocks
      ?.filter((b) => !sections.has(blockSectionId(b.id)))
      .map((b) => (b.link_page_id === id ? { ...b, link_page_id: undefined } : b)),
  };
}

/** Xaridorga ko'rinadigan bloki bormi. Yo'q bo'lsa, sahifa menyuda ham chiqmaydi. */
export function hasVisibleBlocks(
  config: ThemeConfig,
  page: ShopPage,
  products: Product[],
): boolean {
  return page.sections_order.some((section) => {
    const block = findBlock(config.blocks, section);
    return block && !page.sections_hidden.includes(section) && !getBlockIssue(block, products);
  });
}

export function getMenuPages(config: ThemeConfig, products: Product[]): ShopPage[] {
  return (config.pages ?? []).filter((p) => p.in_menu && hasVisibleBlocks(config, p, products));
}

/** `freeSections` — bosh sahifada turmagan bloklar. Bitta blok faqat bitta sahifada bo'ladi. */
export function normalizePages(raw: unknown, freeSections: SectionId[]): ShopPage[] {
  const free = new Set<unknown>(freeSections);
  const pages: ShopPage[] = [];
  const pick = (list: unknown, allowed: Set<unknown>) =>
    Array.isArray(list) ? ([...new Set(list)].filter((s) => allowed.has(s)) as SectionId[]) : [];

  for (const p of Array.isArray(raw) ? raw.slice(0, MAX_PAGES) : []) {
    if (!p || typeof p !== 'object' || typeof p.id !== 'string') continue;
    if (p.id.length > MAX_PAGE_ID || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.id)) continue;
    if (pages.some((x) => x.id === p.id)) continue;
    const order = pick(p.sections_order, free);
    order.forEach((s) => free.delete(s));
    pages.push({
      id: p.id,
      title: (typeof p.title === 'string' && p.title.trim()) || 'Sahifa',
      in_menu: p.in_menu !== false,
      sections_order: order,
      sections_hidden: pick(p.sections_hidden, new Set(order)),
    });
  }
  return pages;
}
