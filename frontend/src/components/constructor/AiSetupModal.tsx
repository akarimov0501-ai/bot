import { useState } from 'react';
import { CheckIcon, CopyIcon } from '@/components/ui/icons';
import { addBlocks, createBlock, getHomeBlocks, normalizeBlocks } from '@/data/shopBlocks';
import { getShopStyle, isShopStyle } from '@/data/shopStyles';
import type {
  BlockType,
  Category,
  FaqItem,
  LayoutMode,
  Product,
  ShopBlock,
  ShopStyle,
  ThemeConfig,
  ThemeMode,
} from '@/types';

export interface AiSetupPayload {
  shop?: {
    name?: string;
    description?: string;
    phone?: string;
    address?: string;
    delivery_fee?: number;
    free_delivery_threshold?: number | null;
    work_hours?: {
      enabled?: boolean;
      open?: string;
      close?: string;
    };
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
    footer_note?: string;
    about_text?: string;
    faqs?: FaqItem[];
  };
  products?: Array<{
    category?: string;
    name: string;
    price: number;
    unit?: string;
    description?: string;
  }>;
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

/** `withBlocks`: uslub va bloklar Tahrirxona funksiyasi bilan birga ochiladi. */
export const buildSetupPrompt = (withBlocks: boolean) => `Sen Telegram do'kon konstruktori uchun yordamchisan. Men bilan oddiy o'zbek tilida gaplashib, do'konim ma'lumotlarini yig'ib ber.

QOIDALAR:
1. Avval mendan birma-bir yoki qisqa ro'yxatda quyidagilarni so'ra:
   - Do'koningiz nomi va nima sotasiz?
   - Qisqa shior/tavsif va aksiya/e'lon bormi?
   - Ish vaqti (ochilish/yopilish) va yetkazib berish narxi (necha so'mdan bepul)?
${withBlocks ? `   - Dizayn uslubi: "classic" (hammaga mos), "minimal" (kiyim, aksessuar), "sweet" (tort, pishiriq), "premium" (zargarlik, atir, sovg'a) yoki "bazaar" (oziq-ovqat, xo'jalik)? Asosiy rang bo'yicha istagi bormi?
   - Do'koningizning qanday afzalliklari bor va do'kon tarixi haqida nima yozamiz?
   - Hozir muddatli aksiya bormi (nima va qachon tugaydi)?
` : `   - Dizayn qanday bo'lsin (yorug' "light" yoki qorong'u "dark", asosiy rang)?
`}   - 3–8 ta asosiy mahsulotingiz (nomi, narxi so'mda, birligi/o'lchami).
   - Xaridorlar ko'p so'raydigan savollar (yetkazib berish, to'lov, kafolat — agar aytmasam, do'kon turiga mos 3–5 ta savol-javob o'zing tuz).
${withBlocks ? `2. Bloklar ("blocks") faqat men aytgan ma'lumotdan tuziladi:
   - "benefits": 2–6 ta afzallik. icon: truck, shield, clock, card, spark, tag, package yoki phone. Men aytmagan kafolat, chegirma yoki bepul xizmatni o'zingdan qo'shma.
   - "featured": "products" ro'yxatidagi 2–6 ta mahsulotning aynan o'sha nomi.
   - "image_text": do'kon haqida qisqa hikoya.
   - "countdown": faqat men aytgan aksiya va tugash vaqti bo'lsa (Toshkent vaqti).
   - Mijozlar fikrini o'ylab topma va qo'shma.
   - Ma'lumot yetmagan blokni tashlab ket.
3` : '2'}. Men javob bergach, BARCHA matnlarni chiroyli sotuvchi uslubida yozib, oxirida FAQAT bitta yaroqli JSON blok qaytar (boshqa izohsiz):

\`\`\`json
{
  "shop": {
    "name": "Do'kon nomi",
    "description": "Qisqa tavsif",
    "phone": "+998901234567",
    "address": "Shahar, ko'cha",
    "delivery_fee": 15000,
    "free_delivery_threshold": 150000,
    "work_hours": { "enabled": true, "open": "09:00", "close": "22:00" }
  },
  "theme": {
${withBlocks ? `    "style": "classic",
` : `    "mode": "light",
`}    "primary_color": "#1A6B72",
    "layout": "grid_2"
  },
  "texts": {
    "hero_title": "Asosiy sarlavha",
    "hero_subtitle": "Qisqa shior",
    "announcement": "Yuqoridagi e'lon matni",
    "add_to_cart_label": "Savatga",
    "checkout_label": "Buyurtma berish",
    "footer_note": "Pastki eslatma matni",
    "about_text": "Biz haqimizda qisqa matn",
    "faqs": [
      { "q": "Buyurtma qancha vaqtda yetkaziladi?", "a": "Shahar bo'ylab 1–2 soat ichida yetkazib beramiz." }
    ]
  },
  "products": [
    { "category": "Kategoriya", "name": "Mahsulot nomi", "price": 50000, "unit": "1 dona", "description": "Qisqa ta'rif" }
${withBlocks ? `  ],
  "blocks": [
    { "type": "featured", "title": "Tavsiya qilamiz", "products": ["Mahsulot nomi"] },
    { "type": "benefits", "title": "Nega aynan biz?", "benefits": [{ "icon": "truck", "title": "Afzallik nomi", "text": "Qisqa izoh" }] },
    { "type": "image_text", "title": "Biz haqimizda", "text": "Do'kon tarixi", "button_label": "Mahsulotlarni ko'rish", "category": "Kategoriya" },
    { "type": "countdown", "title": "Aksiya nomi", "text": "Aksiya sharti", "ends_at": "2030-01-31T23:59" }
` : ''}  ]
}
\`\`\``;

function extractJsonObject(raw: string): AiSetupPayload {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('JSON matnini kiriting');
  }
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Matn ichida yaroqli JSON ({ ... }) topilmadi");
  }
  const parsed = JSON.parse(candidate.slice(start, end + 1));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error("JSON obyekt ko'rinishida bo'lishi kerak");
  }
  return parsed as AiSetupPayload;
}

export function applyThemeFromAi(
  prev: ThemeConfig,
  ai: AiSetupPayload,
): ThemeConfig {
  const style = isShopStyle(ai.theme?.style) ? ai.theme.style : undefined;
  const look: ThemeConfig['theme'] = style
    ? { ...getShopStyle(style).theme, style }
    : prev.theme;
  const mode = ai.theme?.mode === 'light' || ai.theme?.mode === 'dark' || ai.theme?.mode === 'auto'
    ? ai.theme.mode
    : look.mode;
  const primary =
    ai.theme?.primary_color && /^#[0-9a-fA-F]{6}$/.test(ai.theme.primary_color)
      ? ai.theme.primary_color
      : look.primary_color;
  const layout =
    ai.theme?.layout === 'grid_2' || ai.theme?.layout === 'list_1' || ai.theme?.layout === 'banner'
      ? ai.theme.layout
      : look.layout;

  // Uslubning o'z fon ranglari bor; faqat AI boshqa rejim so'ragandagina almashtiriladi
  const surfacePatch =
    style && mode === look.mode
      ? {}
      : mode === 'light'
      ? { background_color: '#F8FAFC', card_color: '#FFFFFF', text_color: '#0F172A' }
      : mode === 'dark'
      ? { background_color: '#09090B', card_color: '#18181B', text_color: '#FAFAFA' }
      : {};

  return {
    ...prev,
    theme: {
      ...look,
      ...surfacePatch,
      mode,
      primary_color: primary,
      layout,
    },
    texts: {
      ...prev.texts,
      ...(ai.texts?.hero_title ? { hero_title: ai.texts.hero_title } : {}),
      ...(ai.texts?.hero_subtitle ? { hero_subtitle: ai.texts.hero_subtitle } : {}),
      ...(ai.texts?.announcement !== undefined ? { announcement: ai.texts.announcement } : {}),
      ...(ai.texts?.add_to_cart_label ? { add_to_cart_label: ai.texts.add_to_cart_label } : {}),
      ...(ai.texts?.checkout_label ? { checkout_label: ai.texts.checkout_label } : {}),
      ...(ai.texts?.footer_note !== undefined ? { footer_note: ai.texts.footer_note } : {}),
      ...(ai.texts?.about_text !== undefined ? { about_text: ai.texts.about_text } : {}),
      ...(Array.isArray(ai.texts?.faqs)
        ? {
            faqs: ai.texts.faqs
              .filter((f) => f && typeof f.q === 'string' && typeof f.a === 'string' && f.q.trim() && f.a.trim())
              .slice(0, 12)
              .map((f) => ({ q: f.q.trim().slice(0, 240), a: f.a.trim().slice(0, 1000) })),
          }
        : {}),
    },
  };
}

// "reviews" ataylab yo'q: mijozlar fikrini AI yozmasligi kerak
const AI_BLOCK_TYPES: BlockType[] = ['featured', 'benefits', 'image_text', 'countdown'];

/**
 * AI bergan bloklarni qo'shadi. Shu turdagi blok bor bo'lsa — yangisi qo'shilmaydi,
 * uning matni yangilanadi (AI qayta ishlatilganda bloklar ko'payib ketmasin).
 */
export function applyBlocksFromAi(
  prev: ThemeConfig,
  ai: AiSetupPayload,
  categories: Category[],
  products: Product[],
): ThemeConfig {
  if (!Array.isArray(ai.blocks)) return prev;
  const key = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
  let blocks = [...(prev.blocks ?? [])];
  const added: ShopBlock[] = [];
  const home = new Set(getHomeBlocks(prev).map((b) => b.id));

  for (const raw of ai.blocks) {
    const type = raw?.type as BlockType;
    if (!AI_BLOCK_TYPES.includes(type)) continue;
    const names = Array.isArray(raw.products) ? raw.products.map(key) : [];
    const deadline = typeof raw.ends_at === 'string' ? raw.ends_at.trim().slice(0, 16) : '';
    const id = createBlock(type, [...blocks, ...added]).id;
    const [clean] = normalizeBlocks([
      {
        id,
        type,
        title: raw.title,
        text: raw.text,
        button_label: raw.button_label,
        benefits: raw.benefits,
        link_category_id: categories.find((c) => key(c.name) === key(raw.category))?.id,
        product_ids: products.filter((p) => names.includes(key(p.name))).map((p) => p.id),
        ends_at: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(deadline) ? `${deadline}:00+05:00` : undefined,
      },
    ]);
    const same = [...blocks.filter((b) => home.has(b.id)), ...added].find((b) => b.type === type);
    if (!same) {
      added.push(clean);
      continue;
    }
    // Bo'sh maydonlar sotuvchi kiritgan ma'lumotni o'chirmaydi
    const filled = Object.fromEntries(
      Object.entries(clean).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)),
    );
    if (added.includes(same)) Object.assign(same, filled, { id: same.id });
    else blocks = blocks.map((b) => (b === same ? { ...b, ...filled, id: b.id } : b));
  }
  return addBlocks({ ...prev, blocks }, added);
}

interface AiSetupModalProps {
  open: boolean;
  onClose: () => void;
  onApply: (payload: AiSetupPayload) => Promise<string>;
  blocksEnabled: boolean;
}

export function AiSetupModal({ open, onClose, onApply, blocksEnabled }: AiSetupModalProps) {
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [rawJson, setRawJson] = useState('');
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  if (!open) return null;

  const handleCopyPrompt = () => {
    navigator.clipboard?.writeText(buildSetupPrompt(blocksEnabled)).catch(() => {});
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2000);
  };

  const handleApply = async () => {
    setError('');
    setSuccessMsg('');
    let parsed: AiSetupPayload;
    try {
      parsed = extractJsonObject(rawJson);
    } catch (e) {
      setError(e instanceof Error ? e.message : "JSON formati noto'g'ri");
      return;
    }

    setApplying(true);
    try {
      const msg = await onApply(parsed);
      setSuccessMsg(msg);
      setRawJson('');
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ma'lumotlarni qo'llashda xatolik");
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="AI bilan do'konni to'ldirish"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-zinc-900 p-5 text-zinc-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">✨ AI bilan do&apos;konni yig&apos;ish</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              ChatGPT, Gemini yoki Claude yordamida matnlar, dizayn va mahsulotlarni 30 soniyada to&apos;ldiring.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-zinc-400 hover:text-white"
          >
            ✕
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-indigo-200">1-qadam: Tayyor promptni nusxalang</p>
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-400"
              >
                {copiedPrompt ? <CheckIcon className="text-xs" /> : <CopyIcon className="text-xs" />}
                {copiedPrompt ? 'Nusxalandi!' : 'Promptni nusxalash'}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-300">
              Promptni ChatGPT yoki Gemini ga tashlang. AI sizga oddiy savollar beradi va oxirida tayyor JSON yaratib beradi.
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-zinc-200">
              2-qadam: AI bergan JSON natijasini shu yerga qo&apos;ying
            </label>
            <textarea
              rows={7}
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
              placeholder='{"shop": {"name": "..."}, "texts": {...}, "products": [...]}'
              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 font-mono text-xs text-zinc-100 outline-none focus:border-emerald-400"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              ⚠️ {error}
            </div>
          )}
          {successMsg && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              ✅ {successMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/5"
            >
              Yopish
            </button>
            <button
              type="button"
              disabled={applying || !rawJson.trim()}
              onClick={handleApply}
              className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-50"
            >
              {applying ? "Qo'llanmoqda..." : "✨ Do'konni avtomatik yig'ish"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
