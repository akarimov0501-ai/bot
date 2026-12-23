import { useEffect, useId, useState, type ReactNode } from 'react';
import {
  Field,
  ImageUpload,
  SegmentedControl,
  TextAreaField,
  TextField,
} from '@/components/constructor/controls';
import { CheckIcon, MapPinIcon, PlusIcon, StarIcon, TrashIcon } from '@/components/ui/icons';
import { formatPrice } from '@/data/mock';
import {
  MAX_BENEFITS,
  MAX_FEATURED,
  MAX_GALLERY,
  MAX_REVIEWS,
  benefitIcons,
  type UpdateBlock,
} from '@/data/shopBlocks';
import { normalizeLink, normalizeVideo, parseMapPoint } from '@/data/shopLinks';
import type { BenefitIcon, Category, Product, ShopBlock, ShopPage } from '@/types';

/** Rasm yuklash tugaguncha blok o'zgarishi mumkin, shuning uchun yangilash funksiya orqali. */
export type PatchBlock = (update: UpdateBlock) => void;

interface EditorProps {
  block: ShopBlock;
  patch: PatchBlock;
  categories: Category[];
  products: Product[];
  pages: ShopPage[];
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
      {block.type !== 'button' && (
        <TextField
          label="Sarlavha"
          value={block.title ?? ''}
          onChange={(title) => patch(() => ({ title }))}
        />
      )}
      {block.type === 'text' && (
        <TextAreaField
          label="Matn"
          rows={6}
          value={block.text ?? ''}
          onChange={(text) => patch(() => ({ text }))}
          placeholder="Xaridorga aytmoqchi bo'lgan gapingiz"
        />
      )}
      {block.type === 'button' && <ButtonFields {...props} />}
      {block.type === 'video' && <VideoFields {...props} />}
      {block.type === 'map' && <MapFields {...props} />}
      {block.type === 'featured' && <FeaturedFields {...props} />}
      {block.type === 'countdown' && <CountdownFields {...props} />}
      {block.type === 'image_text' && <ImageTextFields {...props} />}
      {block.type === 'gallery' && <GalleryFields {...props} />}
      {block.type === 'reviews' && <ReviewFields {...props} />}
      {block.type === 'benefits' && <BenefitFields {...props} />}
      <LookFields {...props} />
    </div>
  );
}

function LookFields({ block, patch }: EditorProps) {
  return (
    <div className="flex flex-wrap gap-4 border-t border-white/10 pt-4">
      <SegmentedControl
        label="Blok foni"
        value={block.bg ?? 'none'}
        options={[
          { value: 'none', label: "Yo'q" },
          { value: 'card', label: 'Karta' },
          { value: 'soft', label: 'Rangli' },
        ]}
        onChange={(bg) => patch(() => ({ bg: bg === 'none' ? undefined : bg }))}
      />
      {block.type !== 'countdown' && (
        <SegmentedControl
          label={block.type === 'button' ? 'Joylashuvi' : 'Matn joylashuvi'}
          value={block.align ?? 'left'}
          options={[
            { value: 'left', label: 'Chapda' },
            { value: 'center', label: 'Markazda' },
          ]}
          onChange={(align) => patch(() => ({ align: align === 'center' ? align : undefined }))}
        />
      )}
    </div>
  );
}

/**
 * Tekshiriladigan matn maydoni: blokka faqat yaroqli qiymat yoziladi, yozib bo'linmagani
 * shu yerda turadi va xatosi ostida ko'rinadi.
 */
function CheckedField({
  label,
  saved,
  parse,
  onChange,
  placeholder,
  hint,
  error,
}: {
  label: string;
  saved: string;
  parse: (raw: string) => string | null;
  onChange: (value: string | undefined) => void;
  placeholder: string;
  hint: string;
  error: string;
}) {
  const inputId = useId();
  const [raw, setRaw] = useState(saved);
  const invalid = Boolean(raw.trim()) && !parse(raw);

  // "Orqaga" bosilganda blok tashqaridan o'zgaradi
  useEffect(() => {
    setRaw((prev) => ((parse(prev) ?? '') === saved ? prev : saved));
  }, [saved]);

  return (
    <Field label={label} htmlFor={inputId} hint={invalid ? undefined : hint}>
      <input
        id={inputId}
        value={raw}
        placeholder={placeholder}
        aria-invalid={invalid}
        onChange={(e) => {
          setRaw(e.target.value);
          onChange(parse(e.target.value) ?? undefined);
        }}
        className={inputClass}
      />
      {invalid && (
        <p role="alert" className="mt-1.5 text-xs font-medium text-rose-300">
          {error}
        </p>
      )}
    </Field>
  );
}

function VideoFields({ block, patch }: EditorProps) {
  return (
    <CheckedField
      label="YouTube havolasi"
      saved={block.video_url ?? ''}
      parse={normalizeVideo}
      onChange={(video_url) => patch(() => ({ video_url }))}
      placeholder="https://youtu.be/..."
      hint="Videoni YouTube'ga yuklang, so'ng havolasini shu yerga qo'ying. Shorts ham bo'ladi."
      error="Bu YouTube video havolasi emas"
    />
  );
}

const pointText = (raw: string): string | null => {
  const point = parseMapPoint(raw);
  return point && `${point.lat}, ${point.lng}`;
};

function MapFields({ block, patch }: EditorProps) {
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState('');
  const setPoint = (lat?: number, lng?: number) => patch(() => ({ lat, lng }));

  const useMyLocation = () => {
    setGeoError('');
    if (!navigator.geolocation) {
      setGeoError("Qurilma joylashuvni aniqlay olmadi. Xaritadagi havolani qo'ying.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setPoint(Number(coords.latitude.toFixed(6)), Number(coords.longitude.toFixed(6)));
        setLocating(false);
      },
      () => {
        setGeoError("Joylashuvga ruxsat berilmadi. Xaritadagi havolani qo'ying.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  return (
    <>
      <div>
        <button
          type="button"
          disabled={locating}
          onClick={useMyLocation}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-white/20 text-sm font-semibold text-zinc-100 transition hover:border-[#2AA3AD] disabled:opacity-60"
        >
          <MapPinIcon /> {locating ? 'Aniqlanmoqda...' : "Hozir do'kondaman, shu joyni belgilash"}
        </button>
        {geoError && (
          <p role="alert" className="mt-1.5 text-xs font-medium text-rose-300">
            {geoError}
          </p>
        )}
      </div>
      <CheckedField
        label="Xarita havolasi yoki koordinata"
        saved={
          block.lat !== undefined && block.lng !== undefined ? `${block.lat}, ${block.lng}` : ''
        }
        parse={pointText}
        onChange={(value) => {
          const point = value ? parseMapPoint(value) : null;
          setPoint(point?.lat, point?.lng);
        }}
        placeholder="41.311151, 69.279737"
        hint="Google yoki Yandex xaritadan nusxa oling."
        error="Bu havolada nuqta yo'q. Xaritada joyni bosib, koordinatasini nusxalang (41.31, 69.27)."
      />
      <TextAreaField
        label="Manzil va mo'ljal"
        value={block.text ?? ''}
        onChange={(text) => patch(() => ({ text }))}
        placeholder="Masalan: Chilonzor 9-kvartal, bozor ro'parasida"
      />
    </>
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

function ButtonFields({ block, patch, categories, pages }: EditorProps) {
  const selectId = useId();
  const [external, setExternal] = useState(Boolean(block.link_url));

  useEffect(() => {
    if (block.link_url) setExternal(true);
  }, [block.link_url]);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        <TextField
          label={block.type === 'button' ? 'Tugma matni' : 'Tugma matni (ixtiyoriy)'}
          value={block.button_label ?? ''}
          onChange={(button_label) => patch(() => ({ button_label }))}
          placeholder="Masalan: Mahsulotlarni ko'rish"
        />
        <Field label="Tugma qayerga olib boradi" htmlFor={selectId}>
          <select
            id={selectId}
            value={
              external
                ? 'link'
                : block.link_page_id
                  ? `page:${block.link_page_id}`
                  : (block.link_category_id ?? '')
            }
            onChange={(e) => {
              const { value } = e.target;
              const pageId = value.startsWith('page:') ? value.slice('page:'.length) : undefined;
              setExternal(value === 'link');
              patch(() => ({
                link_url: undefined,
                link_page_id: pageId,
                link_category_id: Number(value) || undefined,
              }));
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
            {pages.length > 0 && (
              <optgroup label="Sahifalar">
                {pages.map((p) => (
                  <option key={p.id} value={`page:${p.id}`}>
                    {p.title}
                  </option>
                ))}
              </optgroup>
            )}
            <option value="link">Havola yoki telefon...</option>
          </select>
        </Field>
      </div>
      {external && (
        <CheckedField
          label="Havola yoki telefon"
          saved={block.link_url ?? ''}
          parse={normalizeLink}
          onChange={(link_url) => patch(() => ({ link_url }))}
          placeholder="@username, +998901234567 yoki sayt"
          hint="Bo'sh qolsa, tugma hamma mahsulotlarni ochadi."
          error="Havola noto'g'ri. Masalan: t.me/dokoningiz"
        />
      )}
    </>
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
