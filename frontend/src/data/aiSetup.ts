import type { FaqItem, LayoutMode, ShopStyle, ThemeMode } from '@/types';

/** AI javobining tozalangan ko'rinishi: `readAiSetup` turi mos kelmagan qiymatlarni o'tkazmaydi. */
export interface AiSetupPayload {
  shop?: {
    name?: string;
    description?: string;
    phone?: string;
    address?: string;
    delivery_fee?: number;
    /** `null` — bepul yetkazish chegarasi yo'q. */
    free_delivery_threshold?: number | null;
    work_hours?: { enabled: boolean; open?: string; close?: string };
  };
  theme?: {
    style?: ShopStyle;
    mode?: ThemeMode;
    primary_color?: string;
    layout?: LayoutMode;
  };
  texts?: {
    hero_title?: string;
    hero_subtitle?: string;
    announcement?: string;
    add_to_cart_label?: string;
    checkout_label?: string;
    about_text?: string;
    faqs?: FaqItem[];
  };
  products?: AiProduct[];
  blocks?: Array<{
    type?: string;
    title?: string;
    text?: string;
    button_label?: string;
    /** Tugma olib boradigan kategoriya nomi. */
    category?: string;
    /** "featured" uchun mahsulot nomlari. */
    products?: string[];
    benefits?: unknown[];
    ends_at?: string;
  }>;
}

export interface AiProduct {
  name: string;
  price: number;
  category?: string;
  unit?: string;
  description?: string;
}

export const MAX_FAQS = 12;

type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Matn ichidagi yuqori darajadagi `{...}` va `[...]` bo'laklari (``` belgilari shart emas). */
function jsonChunks(raw: string): string[] {
  const chunks: string[] = [];
  let depth = 0;
  let start = 0;
  let inString = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (inString) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inString = false;
    } else if (ch === '"') {
      inString = depth > 0;
    } else if (ch === '{' || ch === '[') {
      if (depth === 0) start = i;
      depth += 1;
    } else if ((ch === '}' || ch === ']') && depth > 0) {
      depth -= 1;
      if (depth === 0) chunks.push(raw.slice(start, i + 1));
    }
  }
  return chunks;
}

const dropTrailingCommas = (s: string) =>
  s.replace(/"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/g, (m) => (m === ',' ? '' : m));

function parseChunk(chunk: string): unknown {
  // Qiyshiq qo'shtirnoq matn ichida ham uchraydi, shuning uchun faqat oxirgi chora sifatida almashtiriladi
  const attempts = [
    chunk,
    dropTrailingCommas(chunk),
    dropTrailingCommas(chunk.replace(/[“”„‟]/g, '"')),
  ];
  for (const attempt of attempts) {
    try {
      return JSON.parse(attempt);
    } catch {
      /* keyingi urinish */
    }
  }
  return undefined;
}

/** AI javobidagi JSON'lardan `pick` qabul qilgan oxirgisi: yakuniy javob doim oxirida keladi. */
function readLastJson<T>(raw: string, pick: (value: unknown) => T | undefined, missing: string): T {
  if (!raw.trim()) throw new Error('AI bergan JSON matnini kiriting');
  const values = jsonChunks(raw).map(parseChunk);
  for (const value of [...values].reverse()) {
    const picked = pick(value);
    if (picked !== undefined) return picked;
  }
  if (values.some((v) => v !== undefined)) throw new Error(missing);
  throw new Error(
    "JSON'ni o'qib bo'lmadi: javob to'liq nusxalanmagan yoki buzilgan. AI'dan «JSON'ni qaytadan to'liq yoz» deb so'rang.",
  );
}

/** Matn: raqam ham qabul qilinadi, obyekt va massivlar esa yo'q. */
function toText(v: unknown, max: number): string | undefined {
  // \u0000 ni PostgreSQL saqlay olmaydi
  if (typeof v === 'string') return v.replace(/\0/g, '').trim().slice(0, max);
  return typeof v === 'number' ? String(v) : undefined;
}

const MAX_AMOUNT = 1e12;

/** "50 000 so'm", "50.000", "50 ming", "1,5 mln" → raqam. Ikki xil tushunish mumkin bo'lsa — undefined. */
export function toAmount(v: unknown): number | undefined {
  let amount: number | undefined;
  if (typeof v === 'number') amount = v;
  else if (typeof v === 'string') {
    const s = v
      .toLowerCase()
      .replace(/(so['ʻʼ‘’`]?m|sum|uzs|сум|сўм)\.?$/, '')
      .trim();
    const scaled = s.match(/^(\d+(?:[.,]\d{1,2})?)\s*(ming|mln|million)$/);
    if (scaled) {
      amount = Number(scaled[1].replace(',', '.')) * (scaled[2] === 'ming' ? 1e3 : 1e6);
    } else if (/^\d{1,3}(?:[\s.,'_]\d{3})+$/.test(s)) {
      amount = Number(s.replace(/\D/g, ''));
    } else if (/^\d+(?:[.,]\d{1,2})?$/.test(s)) {
      amount = Number(s.replace(',', '.'));
    }
  }
  return amount !== undefined && amount >= 0 && amount < MAX_AMOUNT ? amount : undefined;
}

/** "9:00", "9.00", "9" → "09:00"; "24:00" → "23:59". */
function toTime(v: unknown): string | undefined {
  const m = String(v).trim().match(/^(\d{1,2})(?:[:.](\d{2}))?$/);
  if (!m) return undefined;
  const hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  if (hour === 24 && minute === 0) return '23:59';
  if (hour > 23 || minute > 59) return undefined;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function toFaqs(raw: unknown): FaqItem[] {
  return (Array.isArray(raw) ? raw : [])
    .filter(isDict)
    .map((f) => ({
      q: toText(f.q ?? f.question ?? f.savol, 240) ?? '',
      a: toText(f.a ?? f.answer ?? f.javob, 1000) ?? '',
    }))
    .filter((f) => f.q && f.a)
    .slice(0, MAX_FAQS);
}

export function readAiFaqs(raw: string): FaqItem[] {
  return readLastJson(
    raw,
    (value) => {
      const texts = isDict(value) && isDict(value.texts) ? value.texts : undefined;
      const faqs = toFaqs(isDict(value) ? value.faqs ?? texts?.faqs : value);
      return faqs.length ? faqs : undefined;
    },
    'JSON ichida savol (q) va javob (a) topilmadi',
  );
}

const isMissing = (v: unknown) => v === undefined || v === null || v === '';

/** Bo'sh qiymatli kalitlarsiz obyekt; hech narsa qolmasa — undefined. */
function compact<T extends object>(obj: T): T | undefined {
  const entries = Object.entries(obj).filter(([, v]) => v !== undefined);
  return entries.length ? (Object.fromEntries(entries) as T) : undefined;
}

function cleanShop(raw: Dict, warnings: string[]): AiSetupPayload['shop'] {
  const name = toText(raw.name, 255);
  const fee = toAmount(raw.delivery_fee);
  if (fee === undefined && !isMissing(raw.delivery_fee)) {
    warnings.push(`Yetkazish narxi tushunarsiz: «${toText(raw.delivery_fee, 40) ?? '?'}»`);
  }
  const rawThreshold = raw.free_delivery_threshold;
  const threshold = rawThreshold === null ? null : toAmount(rawThreshold);
  if (threshold === undefined && !isMissing(rawThreshold)) {
    warnings.push(`Bepul yetkazish chegarasi tushunarsiz: «${toText(rawThreshold, 40) ?? '?'}»`);
  }

  let hours: NonNullable<AiSetupPayload['shop']>['work_hours'];
  if (isDict(raw.work_hours)) {
    const { enabled, open, close } = raw.work_hours;
    const from = toTime(open);
    const to = toTime(close);
    const off = enabled === false || enabled === 'false';
    if (off || (from && to)) {
      hours = { enabled: !off, open: from, close: to };
    } else if (!isMissing(open) || !isMissing(close)) {
      // Vaqt umuman aytilmagan bo'lsa jim o'tiladi: sotuvchi bermagan ish vaqti yoqilib qolmasin
      warnings.push(
        `Ish vaqti tushunarsiz: «${toText(open, 20) ?? '?'} – ${toText(close, 20) ?? '?'}»`,
      );
    }
  }

  return compact({
    name: name && name.length >= 2 ? name : undefined,
    description: toText(raw.description, 2000) || undefined,
    phone: toText(raw.phone, 64) || undefined,
    address: toText(raw.address, 255) || undefined,
    delivery_fee: fee,
    // 0 — "chegara yo'q" degani, aks holda hamma buyurtma bepul yetkazilardi
    free_delivery_threshold: threshold === 0 ? null : threshold,
    work_hours: hours,
  });
}

function cleanProducts(raw: unknown[], warnings: string[]): AiProduct[] {
  const products: AiProduct[] = [];
  const noPrice: string[] = [];
  let noName = 0;
  for (const item of raw) {
    const name = isDict(item) ? toText(item.name, 255) : undefined;
    if (!isDict(item) || !name) {
      noName += 1;
      continue;
    }
    const price = toAmount(item.price);
    if (!price) {
      noPrice.push(name);
      continue;
    }
    products.push({
      name,
      price,
      category: toText(item.category, 128) || undefined,
      unit: toText(item.unit, 64) || undefined,
      description: toText(item.description, 2000) || undefined,
    });
  }
  if (noPrice.length) warnings.push(`Narxi tushunarsiz, qo'shilmadi: ${noPrice.join(', ')}`);
  if (noName) warnings.push(`Nomi yozilmagan ${noName} ta mahsulot qo'shilmadi`);
  return products;
}

const SETUP_KEYS = ['shop', 'theme', 'texts', 'products', 'blocks'];

/** AI javobini o'qiydi. `warnings` — tashlab yuborilgan qiymatlar, sotuvchiga ko'rsatiladi. */
export function readAiSetup(raw: string): { payload: AiSetupPayload; warnings: string[] } {
  const missing =
    "JSON ichida do'kon ma'lumotlari topilmadi. Tayyor promptni AI'ga yuborib, bergan javobini qo'ying.";
  const data = readLastJson(
    raw,
    (value) => {
      const obj = Array.isArray(value) && value.length === 1 ? value[0] : value;
      return isDict(obj) && SETUP_KEYS.some((k) => isDict(obj[k]) || Array.isArray(obj[k]))
        ? obj
        : undefined;
    },
    missing,
  );

  const warnings: string[] = [];
  const texts = isDict(data.texts) ? data.texts : {};
  const faqs = toFaqs(texts.faqs);
  const products = Array.isArray(data.products) ? cleanProducts(data.products, warnings) : [];
  const payload = compact<AiSetupPayload>({
    shop: isDict(data.shop) ? cleanShop(data.shop, warnings) : undefined,
    // Qiymatlari `applyThemeFromAi` ichida tekshiriladi
    theme: isDict(data.theme) ? compact(data.theme as NonNullable<AiSetupPayload['theme']>) : undefined,
    texts: compact({
      hero_title: toText(texts.hero_title, 255),
      hero_subtitle: toText(texts.hero_subtitle, 500),
      announcement: toText(texts.announcement, 500),
      add_to_cart_label: toText(texts.add_to_cart_label, 64),
      checkout_label: toText(texts.checkout_label, 64),
      about_text: toText(texts.about_text, 4000),
      faqs: faqs.length ? faqs : undefined,
    }),
    products: products.length ? products : undefined,
    blocks:
      Array.isArray(data.blocks) && data.blocks.length
        ? (data.blocks as AiSetupPayload['blocks'])
        : undefined,
  });
  if (!payload) throw new Error(warnings.length ? warnings.join('. ') : missing);
  return { payload, warnings };
}

const nameKey = (v: string) => v.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Do'konda nomi bor mahsulotlarni ajratadi: AI qayta ishlatilganda katalog ikkilanmasin.
 * Bitta javob ichida bir xil nom faqat o'lchami boshqa bo'lsa qoladi.
 */
export function splitNewProducts(
  items: AiProduct[],
  existing: { name: string }[],
): { fresh: AiProduct[]; repeated: number } {
  const inShop = new Set(existing.map((p) => nameKey(p.name)));
  const seen = new Set<string>();
  const fresh = items.filter((item) => {
    const key = `${nameKey(item.name)}|${nameKey(item.unit ?? '')}`;
    if (inShop.has(nameKey(item.name)) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { fresh, repeated: items.length - fresh.length };
}
