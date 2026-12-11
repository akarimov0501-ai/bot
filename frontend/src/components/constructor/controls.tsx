import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { ApiError, uploadMediaApi } from '@/api/client';
import { ImageIcon, XIcon } from '@/components/ui/icons';

const inputClass =
  'w-full rounded-xl border border-white/10 bg-zinc-950/70 px-3.5 py-2.5 text-sm text-zinc-100 outline-none transition placeholder:text-zinc-500 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20';

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1.5 text-[11px] leading-snug text-zinc-500">{hint}</p>}
    </div>
  );
}

export function ColorField({
  label,
  value,
  onChange,
  presets,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  presets?: string[];
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={/^#[0-9A-Fa-f]{6}$/.test(value) ? value : '#000000'}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="h-10 w-11 shrink-0 cursor-pointer rounded-xl border border-white/10 bg-zinc-950 p-1"
          aria-label={label}
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={inputClass + ' font-mono text-xs uppercase'}
          spellCheck={false}
        />
      </div>
      {presets && presets.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {presets.map((p) => {
            const active = value.toUpperCase() === p.toUpperCase();
            return (
              <button
                key={p}
                type="button"
                onClick={() => onChange(p)}
                className={`h-7 w-7 rounded-full border border-white/20 transition ${
                  active
                    ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-zinc-900'
                    : 'hover:scale-110'
                }`}
                style={{ background: p }}
                aria-label={p}
              />
            );
          })}
        </div>
      )}
    </Field>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={inputClass}
      />
    </Field>
  );
}

export function TextAreaField({
  label,
  value,
  onChange,
  placeholder,
  rows = 2,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
}) {
  return (
    <Field label={label}>
      <textarea
        value={value}
        rows={rows}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={inputClass + ' resize-none'}
      />
    </Field>
  );
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <Field label={label}>
      <div className="inline-flex flex-wrap gap-1 rounded-xl border border-white/10 bg-zinc-950/70 p-1">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              value === o.value
                ? 'bg-indigo-500 text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </Field>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/10 bg-zinc-950/60 px-3.5 py-3 text-left transition hover:border-white/20"
    >
      <span>
        <span className="block text-sm font-semibold text-zinc-100">{label}</span>
        {hint && <span className="mt-0.5 block text-[11px] text-zinc-500">{hint}</span>}
      </span>
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-indigo-500' : 'bg-zinc-700'
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-all ${
            checked ? 'left-[22px]' : 'left-0.5'
          }`}
        />
      </span>
    </button>
  );
}

async function compressImageLocally(file: File, maxDim = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Faylni o'qib bo'lmadi"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const webp = canvas.toDataURL('image/webp', 0.78);
        resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function ImageUpload({
  label,
  value,
  onChange,
  hint,
  rounded = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  rounded?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setUploadError('');
    try {
      const res = await uploadMediaApi(file, 'shops');
      onChange(res.url);
    } catch (err) {
      if (err instanceof ApiError) {
        setUploadError(err.message);
      } else {
        try {
          const dataUrl = await compressImageLocally(file);
          onChange(dataUrl);
        } catch {
          setUploadError("Rasmni yuklab bo'lmadi");
        }
      }
    } finally {
      setUploading(false);
    }
  };

  return (
    <Field label={label} hint={hint}>
      <div
        className={`group relative overflow-hidden rounded-xl border border-dashed border-white/15 bg-zinc-950/60 transition hover:border-indigo-400/60 ${
          rounded ? 'aspect-square w-24' : 'aspect-video w-full'
        }`}
      >
        {value ? (
          <>
            <img src={value} alt={label} className="h-full w-full object-cover" />
            <div className="absolute inset-0 bg-black/0 transition group-hover:bg-black/25" />
            <button
              type="button"
              onClick={() => {
                setUploadError('');
                onChange('');
              }}
              className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full border border-white/20 bg-black/75 text-white backdrop-blur transition hover:bg-rose-600"
              aria-label="O'chirish"
            >
              <XIcon className="text-xs" />
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-zinc-400 transition hover:text-zinc-100 disabled:opacity-60"
          >
            <ImageIcon className="text-xl" />
            <span className="text-[11px] font-semibold">
              {uploading ? 'Siqilmoqda...' : 'Yuklash'}
            </span>
          </button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          onChange={handleFile}
          className="hidden"
        />
      </div>
      {uploadError && <p className="mt-1.5 text-[11px] font-medium text-rose-400">{uploadError}</p>}
    </Field>
  );
}
