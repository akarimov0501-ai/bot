import { useMemo, useState } from 'react';
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CopyIcon,
  HelpCircleIcon,
  PlusIcon,
  SparkIcon,
  TrashIcon,
} from '@/components/ui/icons';
import type { FaqItem, Shop } from '@/types';

const MAX_FAQS = 12;

interface FaqEditorProps {
  shop: Shop;
  faqs: FaqItem[];
  onChange: (faqs: FaqItem[]) => void;
}

function parseFaqJson(raw: string): FaqItem[] {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('AI qaytargan JSON matnini kiriting');
  }
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  const arrStart = candidate.indexOf('[');
  const objStart = candidate.indexOf('{');
  let jsonSlice = candidate;

  if (arrStart !== -1 && (objStart === -1 || arrStart < objStart)) {
    const arrEnd = candidate.lastIndexOf(']');
    if (arrEnd <= arrStart) throw new Error('JSON massiv ([ ... ]) yopilmagan');
    jsonSlice = candidate.slice(arrStart, arrEnd + 1);
  } else if (objStart !== -1) {
    const objEnd = candidate.lastIndexOf('}');
    if (objEnd <= objStart) throw new Error('JSON obyekt ({ ... }) yopilmagan');
    jsonSlice = candidate.slice(objStart, objEnd + 1);
  } else {
    throw new Error('Matn ichida yaroqli JSON topilmadi');
  }

  const parsed: unknown = JSON.parse(jsonSlice);
  let list: unknown[] | undefined;

  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.faqs)) {
      list = obj.faqs;
    } else if (obj.texts && typeof obj.texts === 'object' && Array.isArray((obj.texts as Record<string, unknown>).faqs)) {
      list = (obj.texts as Record<string, unknown>).faqs as unknown[];
    }
  }

  if (!list) {
    throw new Error('JSON ichida savol-javoblar ro‘yxati (faqs) topilmadi');
  }

  const cleaned = list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      q: String(item.q ?? item.question ?? item.savol ?? '').trim().slice(0, 240),
      a: String(item.a ?? item.answer ?? item.javob ?? '').trim().slice(0, 1000),
    }))
    .filter((item) => item.q && item.a)
    .slice(0, MAX_FAQS);

  if (cleaned.length === 0) {
    throw new Error('Kamida bitta savol (q) va javob (a) bo‘lishi kerak');
  }
  return cleaned;
}

export function FaqEditor({ shop, faqs, onChange }: FaqEditorProps) {
  const [aiOpen, setAiOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rawJson, setRawJson] = useState('');
  const [aiErr, setAiErr] = useState('');
  const [aiOk, setAiOk] = useState('');

  const aiPrompt = useMemo(
    () =>
      `Sen "${shop.name}" (${shop.category_type}, ${shop.region}, ${shop.district}) onlayn do'koni uchun xaridorlarga mo'ljallangan "Ko'p so'raladigan savollar" (FAQ) tuzuvchisisiz.\n\n` +
      `Men bilan o'zbek tilida qisqa gaplashib (yetkazib berish, to'lov, kafolat, tayyorlash vaqti haqida so'ra yoki o'zing do'kon sohasiga moslab yoz), oxirida FAQAT bitta yaroqli JSON massiv qaytar (boshqa izohsiz):\n\n` +
      `\`\`\`json\n[\n  { "q": "Savol matni?", "a": "Qisqa va aniq javob." },\n  { "q": "Ikkinchi savol?", "a": "Ikkinchi javob." }\n]\n\`\`\``,
    [shop.name, shop.category_type, shop.region, shop.district],
  );

  const loadStarterTemplates = () => {
    onChange([
      {
        q: 'Buyurtmani qanday rasmiylashtiraman?',
        a: "Kerakli mahsulotlarni savatga qo'shing, pastdagi savat tugmasini bosing va aloqa ma'lumotlaringizni kiriting.",
      },
      {
        q: "To'lovni qanday amalga oshirish mumkin?",
        a: "Naqd pul yoki plastik karta orqali to'lov qilishingiz mumkin.",
      },
      {
        q: 'Yetkazib berish qancha vaqt oladi?',
        a: `${shop.district} bo'ylab kuryer orqali tezkor yetkazib berish yoki do'kondan olib ketish mavjud.`,
      },
    ]);
  };

  const addItem = () => {
    if (faqs.length >= MAX_FAQS) return;
    onChange([...faqs, { q: '', a: '' }]);
  };

  const updateItem = (idx: number, patch: Partial<FaqItem>) => {
    onChange(faqs.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const removeItem = (idx: number) => {
    onChange(faqs.filter((_, i) => i !== idx));
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= faqs.length) return;
    const next = [...faqs];
    const [picked] = next.splice(idx, 1);
    next.splice(target, 0, picked);
    onChange(next);
  };

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(aiPrompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setAiErr("Nusxalab bo'lmadi, matnni qo'lda belgilab oling.");
    }
  };

  const applyAiFaqs = () => {
    setAiErr('');
    setAiOk('');
    try {
      const parsed = parseFaqJson(rawJson);
      onChange(parsed);
      setAiOk(`${parsed.length} ta savol-javob qo'llandi!`);
      setRawJson('');
    } catch (err) {
      setAiErr(err instanceof Error ? err.message : 'JSON ni o‘qib bo‘lmadi');
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-900/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <HelpCircleIcon className="text-base text-indigo-400" />
          <div>
            <h3 className="text-sm font-bold text-zinc-100">Ko'p so'raladigan savollar (Savol-javob)</h3>
            <p className="text-[11px] text-zinc-400">
              {faqs.length > 0
                ? `${faqs.length} ta maxsus savol-javob kiritilgan`
                : "Bo'sh qoldirilsa, vitrinada avtomatik standart savollar chiqadi"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setAiOpen((v) => !v);
              setAiErr('');
              setAiOk('');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              aiOpen
                ? 'border-indigo-400 bg-indigo-500/20 text-indigo-200'
                : 'border-indigo-400/35 bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20'
            }`}
          >
            <SparkIcon className="text-xs" /> AI orqali to'ldirish
          </button>

          {faqs.length === 0 ? (
            <button
              type="button"
              onClick={loadStarterTemplates}
              className="rounded-lg border border-white/10 bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-white/25"
            >
              Andoza yuklash
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onChange([])}
              className="rounded-lg border border-white/10 bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-zinc-400 transition hover:text-zinc-200"
              title="Maxsus savollarni tozalab, avtomatik standart savollarga qaytish"
            >
              Avtomatik
            </button>
          )}
        </div>
      </div>

      {aiOpen && (
        <div className="space-y-3 rounded-xl border border-indigo-500/30 bg-zinc-950/70 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-indigo-200">
              1. Promptni ChatGPT / Gemini ga yuboring
            </span>
            <button
              type="button"
              onClick={copyPrompt}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-indigo-500"
            >
              {copied ? <CheckIcon className="text-xs" /> : <CopyIcon className="text-xs" />}
              {copied ? 'Nusxalandi' : 'Promptni nusxalash'}
            </button>
          </div>
          <pre className="max-h-28 overflow-auto whitespace-pre-wrap rounded-lg border border-white/10 bg-zinc-900 p-2.5 text-[11px] text-zinc-300">
            {aiPrompt}
          </pre>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-indigo-200">
              2. AI bergan JSON javobini shu yerga qo'ying
            </label>
            <textarea
              rows={3}
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
              placeholder='[{"q": "Savol?", "a": "Javob"}]'
              className="w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-indigo-400 focus:outline-none"
            />
          </div>

          {aiErr && <p className="text-xs font-medium text-rose-400">{aiErr}</p>}
          {aiOk && <p className="text-xs font-medium text-emerald-400">{aiOk}</p>}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={applyAiFaqs}
              className="rounded-lg bg-indigo-500 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-indigo-400"
            >
              Savol-javoblarni qo'llash
            </button>
          </div>
        </div>
      )}

      {faqs.length > 0 && (
        <div className="space-y-2.5">
          {faqs.map((item, idx) => (
            <div
              key={idx}
              className="space-y-2 rounded-xl border border-white/10 bg-zinc-950/60 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Savol #{idx + 1}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveItem(idx, -1)}
                    aria-label="Yuqoriga"
                    className="rounded-md border border-white/10 bg-zinc-900 p-1 text-zinc-400 transition hover:text-white disabled:opacity-30"
                  >
                    <ChevronUpIcon className="text-xs" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === faqs.length - 1}
                    onClick={() => moveItem(idx, 1)}
                    aria-label="Pastga"
                    className="rounded-md border border-white/10 bg-zinc-900 p-1 text-zinc-400 transition hover:text-white disabled:opacity-30"
                  >
                    <ChevronDownIcon className="text-xs" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(idx)}
                    aria-label="O'chirish"
                    className="rounded-md border border-rose-500/20 bg-rose-500/10 p-1 text-rose-400 transition hover:bg-rose-500/20"
                  >
                    <TrashIcon className="text-xs" />
                  </button>
                </div>
              </div>

              <input
                type="text"
                value={item.q}
                onChange={(e) => updateItem(idx, { q: e.target.value })}
                placeholder="Savol (masalan: Yetkazib berish qancha vaqt oladi?)"
                className="w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-400 focus:outline-none"
              />
              <textarea
                rows={2}
                value={item.a}
                onChange={(e) => updateItem(idx, { a: e.target.value })}
                placeholder="Javob matni..."
                className="w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-indigo-400 focus:outline-none"
              />
            </div>
          ))}
        </div>
      )}

      {faqs.length < MAX_FAQS && (
        <button
          type="button"
          onClick={addItem}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/15 bg-zinc-950/40 px-3 py-2.5 text-xs font-semibold text-zinc-300 transition hover:border-indigo-400/50 hover:text-white"
        >
          <PlusIcon className="text-xs text-indigo-400" /> Savol qo'shish
        </button>
      )}
    </div>
  );
}
