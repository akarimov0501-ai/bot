export type ThemeMode = 'light' | 'dark' | 'auto';
export type BorderRadius = 'none' | 'sm' | 'md' | 'lg' | 'xl';
export type LayoutMode = 'grid_2' | 'list_1' | 'banner';

export type ShopStyle = 'classic' | 'minimal' | 'sweet' | 'premium' | 'bazaar';

export type SectionKey =
  | 'hero'
  | 'announcement'
  | 'promos'
  | 'categories'
  | 'products'
  | 'info'
  | 'footer';

export type BlockSectionId = `block:${string}`;
/** Doimiy bo'lim yoki sotuvchi qo'shgan blok (`block:<id>`). */
export type SectionId = SectionKey | BlockSectionId;

export type BlockType =
  | 'text'
  | 'image_text'
  | 'button'
  | 'featured'
  | 'countdown'
  | 'benefits'
  | 'gallery'
  | 'video'
  | 'reviews'
  | 'map';

export type BlockBackground = 'card' | 'soft';

export type BenefitIcon =
  | 'truck'
  | 'shield'
  | 'clock'
  | 'card'
  | 'spark'
  | 'tag'
  | 'package'
  | 'phone';

export interface ReviewItem {
  name: string;
  text: string;
  rating: number;
}

export interface BenefitItem {
  icon: BenefitIcon;
  title: string;
  text?: string;
}

/** Qaysi maydonlar ishlatilishi `type` ga bog'liq (data/shopBlocks.ts). */
export interface ShopBlock {
  id: string;
  type: BlockType;
  /** Blok ostidagi fon; bo'lmasa sahifa foni ko'rinadi. */
  bg?: BlockBackground;
  align?: 'center';
  title?: string;
  text?: string;
  image_url?: string;
  button_label?: string;
  /** Tugma manzili: tashqi havola (yoki tel:), do'kon sahifasi yoki kategoriya. Faqat bittasi bo'ladi. */
  link_url?: string;
  link_page_id?: string;
  link_category_id?: number;
  /** YouTube havolasi (data/shopLinks.ts). */
  video_url?: string;
  lat?: number;
  lng?: number;
  product_ids?: number[];
  images?: string[];
  reviews?: ReviewItem[];
  benefits?: BenefitItem[];
  /** Toshkent vaqti bilan: 2026-12-31T23:59:00+05:00 */
  ends_at?: string;
}

/** Qo'shimcha sahifa. Bosh sahifa bu ro'yxatda yo'q: u `ThemeConfig`ning o'zida. */
export interface ShopPage {
  /** Manzili ham shu: /shop/<do'kon>/<id>. Sahifa nomi o'zgarsa ham o'zgarmaydi. */
  id: string;
  title: string;
  in_menu: boolean;
  sections_order: SectionId[];
  sections_hidden: SectionId[];
}

export interface PromoBanner {
  id: number;
  image_url?: string;
  title: string;
  link_category_id?: number;
}

export interface FaqItem {
  q: string;
  a: string;
}

export interface ThemeConfig {
  theme: {
    /** Vitrina uslubi: shrift, hero va kartochka ko'rinishi. */
    style: ShopStyle;
    mode: ThemeMode;
    primary_color: string;
    background_color: string;
    card_color: string;
    text_color: string;
    border_radius: BorderRadius;
    layout: LayoutMode;
  };
  branding: {
    logo_url?: string;
    hero_banner_url?: string;
    promo_banners: PromoBanner[];
  };
  texts: {
    hero_title?: string;
    hero_subtitle?: string;
    announcement?: string;
    add_to_cart_label?: string;
    checkout_label?: string;
    footer_note?: string;
    about_text?: string;
    contact_phone?: string;
    telegram_url?: string;
    instagram_url?: string;
    faqs?: FaqItem[];
  };
  blocks?: ShopBlock[];
  sections_order: SectionId[];
  /** Ko'rsatilmaydigan bloklar (reja 4.1.4 — blokni yoqib/o'chirish). */
  sections_hidden?: SectionId[];
  /** Bloklar hamma sahifalar uchun bitta `blocks` ro'yxatida, joyi esa sahifa tartibida turadi. */
  pages?: ShopPage[];
}

export interface Category {
  id: number;
  shop_id: number;
  name: string;
  emoji?: string;
  sort_order: number;
}

export type DiscountReason =
  | 'expiring'
  | 'season_end'
  | 'last_items'
  | 'defect'
  | 'packaging'
  | 'display'
  | 'other';

export interface Product {
  id: number;
  shop_id: number;
  category_id?: number | null;
  name: string;
  description?: string | null;
  price: number;
  compare_at_price?: number | null;
  discount_reason?: DiscountReason | null;
  discount_note?: string | null;
  /** Chegirmaning oxirgi kuni (YYYY-MM-DD). */
  discount_ends_on?: string | null;
  /** Yaroqlilikning oxirgi kuni (YYYY-MM-DD). */
  expires_on?: string | null;
  unit?: string | null;
  image_url?: string | null;
  image_urls?: string[] | null;
  emoji?: string | null;
  is_available: boolean;
}

export interface Shop {
  id: number;
  owner_id?: number;
  slug: string;
  name: string;
  is_public: boolean;
  region: string;
  district: string;
  category_type: string;
  channel_id?: string | null;
  payment_cash_enabled: boolean;
  payment_card_enabled?: boolean;
  payment_card_number?: string | null;
  payment_card_holder?: string | null;
  work_hours_json?: {
    enabled: boolean;
    open: string;
    close: string;
    days: number[];
  };
  min_prep_hours?: number;
  delivery_fee?: number;
  free_delivery_threshold?: number | null;
  access_role?: string | null;
  theme_config: ThemeConfig;
}

/** Umumiy bozordagi mahsulot: do'koni bilan birga keladi. */
export interface MarketProduct extends Product {
  shop: { slug: string; name: string; region: string; district: string };
}

export interface CartItem {
  product: Product;
  quantity: number;
  /** Buyurtma paytida yozilgan arzonlashtirish sababi (faqat buyurtmalarda). */
  discount_info?: string | null;
}

export type PickupType = 'pickup' | 'delivery';
export type PaymentMethod = 'cash' | 'card';
export type OrderStatus =
  | 'new'
  | 'accepted'
  | 'preparing'
  | 'on_the_way'
  | 'completed'
  | 'cancelled';

export interface Order {
  id: number;
  number: number;
  shop_id: number;
  items: CartItem[];
  subtotal_amount?: number;
  delivery_fee?: number;
  discount_amount?: number;
  promocode_code?: string | null;
  total: number;
  pickup_type: PickupType;
  address?: string;
  latitude?: number;
  longitude?: number;
  delivery_time?: string;
  payment_method: PaymentMethod;
  customer_name: string;
  customer_phone: string;
  note?: string;
  /** Mijoz ilova qilgan to'lov cheki rasmi (data URL yoki S3 havolasi). */
  payment_receipt_url?: string;
  status: OrderStatus;
  created_at: string;
}

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  language_code?: string;
}