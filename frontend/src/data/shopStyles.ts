import type { ShopStyle, ThemeConfig } from '@/types';

/**
 * Vitrina uslublari. Uslub rangdan tashqari shrift, hero, kartochka va
 * kategoriya ko'rinishini ham belgilaydi (`theme.style`).
 * Yangi uslub qo'shilsa, backenddagi `_VALID_STYLES` ga ham yozilishi shart.
 */
export interface ShopStyleDef {
  id: ShopStyle;
  name: string;
  hint: string;
  /** Uslub tanlanganda qo'yiladigan boshlang'ich qiymatlar. */
  theme: Omit<ThemeConfig['theme'], 'style'>;
  /** Ko'rsatilmasa — platformaning asosiy shriftlari ishlatiladi. */
  fonts?: { display: string; body: string; url: string };
}

const FALLBACK = 'system-ui, -apple-system, sans-serif';
const gfont = (families: string) =>
  `https://fonts.googleapis.com/css2?${families}&display=swap`;

export const shopStyles: ShopStyleDef[] = [
  {
    id: 'classic',
    name: 'Klassik',
    hint: 'Hamma uchun',
    theme: {
      mode: 'light',
      primary_color: '#1A6B72',
      background_color: '#EEF2F5',
      card_color: '#FFFFFF',
      text_color: '#102542',
      border_radius: 'md',
      layout: 'grid_2',
    },
  },
  {
    id: 'minimal',
    name: 'Minimal',
    hint: 'Kiyim, aksessuar',
    theme: {
      mode: 'light',
      primary_color: '#18181B',
      background_color: '#FFFFFF',
      card_color: '#FFFFFF',
      text_color: '#18181B',
      border_radius: 'sm',
      layout: 'grid_2',
    },
    fonts: {
      display: `'Manrope', ${FALLBACK}`,
      body: `'Manrope', ${FALLBACK}`,
      url: gfont('family=Manrope:wght@400..800'),
    },
  },
  {
    id: 'sweet',
    name: 'Shirin',
    hint: 'Tort, pishiriq',
    theme: {
      mode: 'light',
      primary_color: '#B83268',
      background_color: '#FFF4F1',
      card_color: '#FFFFFF',
      text_color: '#4A2030',
      border_radius: 'xl',
      layout: 'grid_2',
    },
    fonts: {
      display: `'Nunito', ${FALLBACK}`,
      body: `'Nunito', ${FALLBACK}`,
      url: gfont('family=Nunito:wght@400..900'),
    },
  },
  {
    id: 'premium',
    name: 'Premium',
    hint: 'Zargarlik, atir, sovg‘a',
    theme: {
      mode: 'dark',
      primary_color: '#D4AF6A',
      background_color: '#12100E',
      card_color: '#1C1916',
      text_color: '#F5EFE6',
      border_radius: 'none',
      layout: 'grid_2',
    },
    fonts: {
      display: "'Playfair Display', Georgia, serif",
      body: `'Onest', ${FALLBACK}`,
      url: gfont('family=Playfair+Display:wght@500..800'),
    },
  },
  {
    id: 'bazaar',
    name: 'Bozor',
    hint: 'Oziq-ovqat, xo‘jalik',
    theme: {
      mode: 'light',
      primary_color: '#15803D',
      background_color: '#F3F4F1',
      card_color: '#FFFFFF',
      text_color: '#1B1F1C',
      border_radius: 'sm',
      layout: 'grid_2',
    },
    fonts: {
      display: `'Rubik', ${FALLBACK}`,
      body: `'Rubik', ${FALLBACK}`,
      url: gfont('family=Rubik:wght@400..900'),
    },
  },
];

const styleById = new Map(shopStyles.map((s) => [s.id, s]));

export function isShopStyle(value: unknown): value is ShopStyle {
  return styleById.has(value as ShopStyle);
}

export function getShopStyle(id: ShopStyle | undefined): ShopStyleDef {
  return styleById.get(id ?? 'classic') ?? shopStyles[0];
}

/** Shrift faqat shu uslub ishlatilganda yuklanadi — qolgan do'konlar og'irlashmaydi. */
export function ensureStyleFonts(style: ShopStyleDef): void {
  if (!style.fonts || typeof document === 'undefined') return;
  const id = `shop-font-${style.id}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = style.fonts.url;
  document.head.appendChild(link);
}
