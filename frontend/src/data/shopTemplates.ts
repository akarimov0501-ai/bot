import { addBlocks, createBlock, getHomeBlocks } from './shopBlocks';
import { getShopStyle } from './shopStyles';
import type {
  BenefitItem,
  BlockType,
  Product,
  ShopBlock,
  ShopStyle,
  ThemeConfig,
} from '@/types';

/**
 * Soha shablonlari: uslub, bloklar va boshlang'ich matnni birdan qo'yadi.
 *
 * Matnlar sotuvchi nomidan va'da bermasligi kerak (kafolat, bepul yetkazish,
 * "eng arzon"...) — faqat platformaning o'zi ta'minlaydigan narsalar yoziladi.
 * Galereya va mijozlar fikri bo'sh qo'shiladi: to'ldirilguncha xaridorga ko'rinmaydi.
 */
export interface ShopTemplate {
  /** SHOP_CATEGORY_TYPES dagi qiymat. */
  categoryType: string;
  name: string;
  style: ShopStyle;
  /** Uslubning standart rang va ko'rinishidan farqi. */
  theme?: Partial<Omit<ThemeConfig['theme'], 'style'>>;
  subtitle: string;
  blocks: { type: BlockType; title?: string }[];
}

const PLATFORM_BENEFITS: BenefitItem[] = [
  { icon: 'phone', title: 'Telegramda buyurtma', text: 'Qo‘ng‘iroq qilish shart emas' },
  { icon: 'truck', title: 'Yetkazish yoki olib ketish', text: 'O‘zingizga qulayini tanlaysiz' },
  { icon: 'tag', title: 'Narxlar ochiq', text: 'Yakuniy summa oldindan ko‘rinadi' },
  { icon: 'clock', title: 'Buyurtma holati', text: 'Har bosqichda xabar olasiz' },
];

export const shopTemplates: ShopTemplate[] = [
  {
    categoryType: 'Tort va pishiriqlar',
    name: 'Tortxona',
    style: 'sweet',
    subtitle: 'Bayram va har kun uchun shirinliklar',
    blocks: [
      { type: 'featured', title: 'Tavsiya qilamiz' },
      { type: 'benefits', title: 'Buyurtma berish qulay' },
      { type: 'gallery', title: 'Bizning ishlar' },
      { type: 'reviews' },
    ],
  },
  {
    categoryType: 'Kafe va taomlar',
    name: 'Kafe',
    style: 'classic',
    theme: {
      primary_color: '#B45309',
      background_color: '#FFF8F0',
      text_color: '#3B2314',
      border_radius: 'lg',
      layout: 'list_1',
    },
    subtitle: 'Taom tanlang, Telegramda buyurtma bering',
    blocks: [
      { type: 'featured', title: 'Bugun tavsiya qilamiz' },
      { type: 'benefits', title: 'Buyurtma berish qulay' },
      { type: 'reviews' },
    ],
  },
  {
    categoryType: 'Kiyim-kechak',
    name: 'Kiyim do‘koni',
    style: 'minimal',
    subtitle: 'Kiyim va aksessuarlar',
    blocks: [
      { type: 'featured', title: 'Tanlangan modellar' },
      { type: 'gallery', title: 'Obrazlar' },
      { type: 'image_text' },
      { type: 'reviews' },
    ],
  },
  {
    categoryType: 'Qurilish mollari',
    name: 'Qurilish mollari',
    style: 'bazaar',
    theme: { primary_color: '#C2410C', layout: 'list_1' },
    subtitle: 'Qurilish va ta’mirlash uchun mahsulotlar',
    blocks: [
      { type: 'featured', title: 'Ko‘p kerak bo‘ladigan mahsulotlar' },
      { type: 'benefits', title: 'Buyurtma berish qulay' },
      { type: 'gallery', title: 'Do‘konimizdan suratlar' },
    ],
  },
  {
    categoryType: 'Oziq-ovqat',
    name: 'Oziq-ovqat do‘koni',
    style: 'bazaar',
    subtitle: 'Kundalik xaridlar bir joyda',
    blocks: [
      { type: 'featured', title: 'Kundalik xaridlar' },
      { type: 'benefits', title: 'Buyurtma berish qulay' },
    ],
  },
  {
    categoryType: 'Elektronika',
    name: 'Elektronika',
    style: 'classic',
    theme: { primary_color: '#1D4ED8', background_color: '#F1F5F9', text_color: '#0F172A' },
    subtitle: 'Texnika va aksessuarlar',
    blocks: [
      { type: 'featured', title: 'Tavsiya qilamiz' },
      { type: 'benefits', title: 'Buyurtma berish qulay' },
      { type: 'image_text' },
      { type: 'reviews' },
    ],
  },
  {
    categoryType: "Gullar va sovg'alar",
    name: 'Gul va sovg‘alar',
    style: 'premium',
    subtitle: 'Yaqinlaringiz uchun gul va sovg‘alar',
    blocks: [
      { type: 'featured', title: 'Tanlangan to‘plamlar' },
      { type: 'gallery', title: 'Bizning ishlar' },
      { type: 'reviews' },
    ],
  },
  {
    categoryType: 'Boshqa',
    name: 'Universal',
    style: 'classic',
    subtitle: 'Mahsulot tanlang, Telegramda buyurtma bering',
    blocks: [
      { type: 'featured', title: 'Tavsiya qilamiz' },
      { type: 'benefits', title: 'Buyurtma berish qulay' },
      { type: 'image_text' },
    ],
  },
];

export function getTemplateFor(categoryType: string): ShopTemplate {
  return (
    shopTemplates.find((t) => t.categoryType === categoryType) ??
    shopTemplates[shopTemplates.length - 1]
  );
}

/**
 * Shablonni qo'llaydi. Sotuvchi yozgan matn va mavjud bloklar saqlanadi:
 * faqat bo'sh joylar to'ldiriladi va yetishmayotgan turdagi bloklar qo'shiladi.
 */
export function applyTemplate(
  config: ThemeConfig,
  template: ShopTemplate,
  products: Product[],
): ThemeConfig {
  const existing = getHomeBlocks(config);
  const fresh: ShopBlock[] = [];
  for (const { type, title } of template.blocks) {
    if (existing.some((b) => b.type === type)) continue;
    const block = createBlock(type, [...(config.blocks ?? []), ...fresh]);
    if (title) block.title = title;
    if (type === 'benefits') block.benefits = PLATFORM_BENEFITS.map((b) => ({ ...b }));
    if (type === 'reviews') block.reviews = [];
    if (type === 'featured') {
      block.product_ids = products
        .filter((p) => p.is_available)
        .slice(0, 6)
        .map((p) => p.id);
    }
    fresh.push(block);
  }

  return addBlocks(
    {
      ...config,
      theme: {
        ...getShopStyle(template.style).theme,
        ...template.theme,
        style: template.style,
      },
      texts: {
        ...config.texts,
        hero_subtitle: config.texts.hero_subtitle?.trim() || template.subtitle,
      },
    },
    fresh,
  );
}
