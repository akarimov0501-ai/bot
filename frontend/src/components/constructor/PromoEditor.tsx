import { Field, ImageUpload, TextField } from '@/components/constructor/controls';
import { ChevronDownIcon, ChevronUpIcon, PlusIcon, XIcon } from '@/components/ui/icons';
import type { Category, PromoBanner } from '@/types';

const MAX_PROMOS = 5;

/** Rasm yuklash tugaguncha ro'yxat o'zgarishi mumkin, shuning uchun yangilash funksiya orqali. */
export type UpdatePromos = (update: (banners: PromoBanner[]) => PromoBanner[]) => void;

export function PromoEditor({
  banners,
  categories,
  onChange,
}: {
  banners: PromoBanner[];
  categories: Category[];
  onChange: UpdatePromos;
}) {
  const add = () =>
    onChange((list) =>
      list.length >= MAX_PROMOS ? list : [...list, { id: Date.now(), title: 'Yangi aksiya' }],
    );
  const patch = (id: number, change: Partial<PromoBanner>) =>
    onChange((list) => list.map((b) => (b.id === id ? { ...b, ...change } : b)));
  const move = (index: number, dir: -1 | 1) =>
    onChange((list) => {
      const next = [...list];
      next.splice(index + dir, 0, ...next.splice(index, 1));
      return next;
    });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
          Aksiya bannerlari ({banners.length}/{MAX_PROMOS})
        </span>
        <button
          type="button"
          disabled={banners.length >= MAX_PROMOS}
          onClick={add}
          className="inline-flex items-center gap-1 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-indigo-400 disabled:opacity-40"
        >
          <PlusIcon className="text-xs" /> Qo'shish
        </button>
      </div>
      {banners.length === 0 && (
        <p className="text-xs text-zinc-500">Hozircha aksiya bannerlari yo'q.</p>
      )}
      {banners.map((b, idx) => (
        <div
          key={b.id}
          className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/60 p-3.5"
        >
          <div className="flex items-start gap-3">
            <div className="flex-1 space-y-3">
              <TextField
                label="Sarlavha"
                value={b.title}
                onChange={(title) => patch(b.id, { title })}
                placeholder="Masalan: 20% chegirma"
              />
              <Field label="Kategoriya havolasi">
                <select
                  value={b.link_category_id ?? ''}
                  onChange={(e) =>
                    patch(b.id, {
                      link_category_id: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                >
                  <option value="">— Havolasiz —</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.emoji ? `${c.emoji} ` : ''}
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="mt-6 flex flex-col gap-1">
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => move(idx, -1)}
                className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-zinc-400 transition hover:text-white disabled:opacity-25"
                aria-label="Yuqoriga"
              >
                <ChevronUpIcon className="text-xs" />
              </button>
              <button
                type="button"
                disabled={idx === banners.length - 1}
                onClick={() => move(idx, 1)}
                className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-zinc-400 transition hover:text-white disabled:opacity-25"
                aria-label="Pastga"
              >
                <ChevronDownIcon className="text-xs" />
              </button>
              <button
                type="button"
                onClick={() => onChange((list) => list.filter((x) => x.id !== b.id))}
                className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-zinc-400 transition hover:border-rose-500/50 hover:text-rose-400"
                aria-label="O'chirish"
              >
                <XIcon className="text-xs" />
              </button>
            </div>
          </div>
          <ImageUpload
            label="Banner rasmi (ixtiyoriy)"
            value={b.image_url ?? ''}
            onChange={(image_url) =>
              patch(b.id, { image_url: image_url || undefined })
            }
          />
        </div>
      ))}
    </div>
  );
}
