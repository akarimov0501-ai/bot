import { useId, useState, type ReactNode } from 'react';
import { Field, ImageUpload, TextAreaField, TextField } from '@/components/constructor/controls';
import { CheckIcon, PlusIcon, StarIcon, TrashIcon } from '@/components/ui/icons';
import { formatPrice } from '@/data/mock';
import {
  MAX_BENEFITS,
  MAX_FEATURED,
  MAX_GALLERY,
  MAX_REVIEWS,
  benefitIcons,
} from '@/data/shopBlocks';
import type { BenefitIcon, Category, Product, ShopBlock } from '@/types';

/** Rasm yuklash tugaguncha blok o'zgarishi mumkin, shuning uchun yangilash funksiya orqali. */
export type PatchBlock = (update: (block: ShopBlock) => Partial<ShopBlock>) => void;

interface EditorProps {
  block: ShopBlock;
  patch: PatchBlock;
  categories: Category[];
  products: Product[];
}

const inputClass =
  'min-h-[44px] w-full rounded-xl border border-white/12 bg-zinc-950/75 px-3.5 py-2.5 text-base text-zinc-100 focus:border-[#2AA3AD] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A6B72]/35 sm:text-sm';

function replaceAt<T>(list: T[] | undefined, index: number, change: Partial<T>): T[] {
  return (list ?? []).map((item, i) => (i === index ? { ...item, ...change } : item));
}

function removeAt<T>(list: T[] | undefined, index: number): T[] {
  return (list ?? []).filter((_, i) => i !== index);
}

export function BlockEditor(props: EditorProps) {
  const { block, patch } = props;
  return (
    <div className="space-y-4">
      <TextField
        label="Sarlavha"
        value={block.title ?? ''}
        onChange={(title) => patch(() => ({ title }))}
      />
      {block.type === 'featured' && <FeaturedFields {...props} />}
      {block.type === 'countdown' && <CountdownFields {...props} />}
      {block.type === 'image_text' && <ImageTextFields {...props} />}
      {block.type === 'gallery' && <GalleryFields {...props} />}
      {block.type === 'reviews' && <ReviewFields {...props} />}
      {block.type === 'benefits' && <BenefitFields {...props} />}
    </div>
  );
}

function FeaturedFields({ block, patch, products }: EditorProps) {
  const [query, setQuery] = useState('');
  const selected = (block.product_ids ?? []).filter((id) => products.some((p) => p.id === id));
  const q = query.trim().toLowerCase();
  const shown = products.filter((p) => !q || p.name.toLowerCase().includes(q));

  if (!products.length) {
    return (
      <p className="text-xs text-zinc-400">
        Avval &quot;Mahsulotlar&quot; bo&apos;limida mahsulot qo&apos;shing.
      </p>
    );
  }
  return (
    <Field label={`Mahsulotlar (${selected.length}/${MAX_FEATURED})`}>
      {products.length > 6 && (
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Mahsulot qidirish..."
          aria-label="Blok uchun mahsulot qidirish"
          className={`${inputClass} mb-2`}
        />
      )}
      <div className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-white/10 p-1.5">
        {shown.map((p) => {
          const checked = selected.includes(p.id);
          return (
            <button
              key={p.id}
              type="button"
              role="checkbox"
              aria-checked={checked}
              disabled={!checked && selected.length >= MAX_FEATURED}
              onClick={() =>
                patch(() => ({
                  product_ids: checked
                    ? selected.filter((id) => id !== p.id)
                    : [...selected, p.id],
                }))
              }
              className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition disabled:opacity-40 ${
                checked ? 'bg-[#1A6B72]/35 text-white' : 'text-zinc-300 hover:bg-white/5'
              }`}
            >
              <span
                className={`grid h-5 w-5 shrink-0 place-items-center rounded border text-[10px] ${
                  checked ? 'border-[#2AA3AD] bg-[#1A6B72]' : 'border-white/25'
                }`}
              >
                {checked && <CheckIcon />}
              </span>
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              <span className="shrink-0 text-xs tabular-nums text-zinc-400">
                {p.is_available ? formatPrice(p.price) : 'Tugagan'}
              </span>
            </button>
          );
        })}
        {!shown.length && <p className="p-2.5 text-xs text-zinc-400">Mahsulot topilmadi</p>}
      </div>
    </Field>
  );
}

function ButtonFields({ block, patch, categories }: EditorProps) {
  const selectId = useId();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField
        label="Tugma matni (ixtiyoriy)"
        value={block.button_label ?? ''}
        onChange={(button_label) => patch(() => ({ button_label }))}
        placeholder="Masalan: Mahsulotlarni ko'rish"
      />
      <Field label="Tugma qayerga olib boradi" htmlFor={selectId}>
        <select
          id={selectId}
          value={block.link_category_id ?? ''}
          onChange={(e) => {
            const id = e.target.value ? Number(e.target.value) : undefined;
            patch(() => ({ link_category_id: id }));
          }}
          className={inputClass}
        >
          <option value="">Hamma mahsulotlar</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.emoji ? `${c.emoji} ` : ''}
              {c.name}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

function CountdownFields(props: EditorProps) {
  const { block, patch } = props;
  const inputId = useId();
  return (
    <>
      <Field
        label="Aksiya tugash vaqti"
        htmlFor={inputId}
        hint="Toshkent vaqti bilan. Muddat tugagach blok vitrinadan o'zi yo'qoladi."
      >
        <input
          id={inputId}
          type="datetime-local"
          value={block.ends_at?.slice(0, 16) ?? ''}
          onChange={(e) => {
            const value = e.target.value;
            patch(() => ({ ends_at: value ? `${value}:00+05:00` : undefined }));
          }}
          className={`${inputClass} dark-picker`}
        />
      </Field>
      <TextAreaField
        label="Izoh (ixtiyoriy)"
        value={block.text ?? ''}
        onChange={(text) => patch(() => ({ text }))}
        placeholder="Masalan: Barcha tortlarga 20% chegirma"
      />
      <ButtonFields {...props} />
    </>
  );
}

function ImageTextFields(props: EditorProps) {
  const { block, patch } = props;
  return (
    <>
      <ImageUpload
        label="Rasm"
        value={block.image_url ?? ''}
        onChange={(url) => patch(() => ({ image_url: url || undefined }))}
      />
      <TextAreaField
        label="Matn"
        rows={4}
        value={block.text ?? ''}
        onChange={(text) => patch(() => ({ text }))}
        placeholder="Do'koningiz yoki mahsulotingiz haqida qisqacha yozing"
      />
      <ButtonFields {...props} />
    </>
  );
}

function GalleryFields({ block, patch }: EditorProps) {
  const images = block.images ?? [];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {images.map((url, i) => (
        <ImageUpload
          key={`${i}-${url.slice(-24)}`}
          label={`${i + 1}-rasm`}
          value={url}
          onChange={() => patch((b) => ({ images: removeAt(b.images, i) }))}
        />
      ))}
      {images.length < MAX_GALLERY && (
        <ImageUpload
          key="new"
          label="Rasm qo'shish"
          value=""
          onChange={(url) => {
            if (url) patch((b) => ({ images: [...(b.images ?? []), url].slice(0, MAX_GALLERY) }));
          }}
        />
      )}
    </div>
  );
}

function ItemCard({
  title,
  onRemove,
  children,
}: {
  title: string;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/60 p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-zinc-300">{title}</span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`${title}ni o'chirish`}
          className="grid h-9 w-9 place-items-center rounded-lg text-rose-300 transition hover:bg-rose-500/15"
        >
          <TrashIcon className="text-sm" />
        </button>
      </div>
      {children}
    </div>
  );
}

function AddItemButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/20 text-xs font-semibold text-zinc-200 transition hover:border-[#2AA3AD]"
    >
      <PlusIcon /> {label}
    </button>
  );
}

function ReviewFields({ block, patch }: EditorProps) {
  const reviews = block.reviews ?? [];
  return (
    <div className="space-y-3">
      <p className="text-xs leading-relaxed text-zinc-400">
        Faqat haqiqiy xaridorlar yozgan fikrlarni kiriting va ismini chiqarishga ruxsat oling.
      </p>
      {reviews.map((r, i) => {
        const set = (change: Partial<typeof r>) =>
          patch((b) => ({ reviews: replaceAt(b.reviews, i, change) }));
        return (
          <ItemCard
            key={i}
            title={`${i + 1}-fikr`}
            onRemove={() => patch((b) => ({ reviews: removeAt(b.reviews, i) }))}
          >
            <TextField label="Ism" value={r.name} onChange={(name) => set({ name })} />
            <TextAreaField label="Fikr" rows={3} value={r.text} onChange={(text) => set({ text })} />
            <div role="group" aria-label="Baho" className="flex">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-label={`${n} baho`}
                  aria-pressed={r.rating === n}
                  onClick={() => set({ rating: n })}
                  className="grid h-11 w-11 place-items-center text-xl text-amber-300"
                >
                  <StarIcon fill={n <= r.rating ? 'currentColor' : 'none'} />
                </button>
              ))}
            </div>
          </ItemCard>
        );
      })}
      {reviews.length < MAX_REVIEWS && (
        <AddItemButton
          label="Fikr qo'shish"
          onClick={() =>
            patch((b) => ({ reviews: [...(b.reviews ?? []), { name: '', text: '', rating: 5 }] }))
          }
        />
      )}
    </div>
  );
}

function BenefitFields({ block, patch }: EditorProps) {
  const benefits = block.benefits ?? [];
  return (
    <div className="space-y-3">
      {benefits.map((item, i) => {
        const set = (change: Partial<typeof item>) =>
          patch((b) => ({ benefits: replaceAt(b.benefits, i, change) }));
        return (
          <ItemCard
            key={i}
            title={`${i + 1}-afzallik`}
            onRemove={() => patch((b) => ({ benefits: removeAt(b.benefits, i) }))}
          >
            <TextField
              label="Nomi"
              value={item.title}
              onChange={(title) => set({ title })}
              placeholder="Masalan: Bepul yetkazish"
            />
            <TextField
              label="Izoh (ixtiyoriy)"
              value={item.text ?? ''}
              onChange={(text) => set({ text })}
              placeholder="Masalan: 150 000 so'mdan yuqori"
            />
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300">
              Belgi
              <select
                value={item.icon}
                onChange={(e) => set({ icon: e.target.value as BenefitIcon })}
                className={`${inputClass} mt-1.5 font-normal normal-case tracking-normal`}
              >
                {benefitIcons.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </ItemCard>
        );
      })}
      {benefits.length < MAX_BENEFITS && (
        <AddItemButton
          label="Afzallik qo'shish"
          onClick={() =>
            patch((b) => ({ benefits: [...(b.benefits ?? []), { icon: 'spark', title: '' }] }))
          }
        />
      )}
    </div>
  );
}
