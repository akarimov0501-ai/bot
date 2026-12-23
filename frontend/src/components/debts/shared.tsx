import { useId, type HTMLInputTypeAttribute } from 'react';
import { ApiError } from '@/api/client';
import { XIcon } from '@/components/ui/icons';
import { formatPrice } from '@/data/mock';

export const primaryButtonClass =
  'inline-flex min-h-[48px] items-center justify-center gap-2 rounded-md bg-platform-brand px-4 text-sm font-bold text-white transition hover:bg-platform-ink disabled:opacity-50';

export const secondaryButtonClass =
  'inline-flex min-h-[48px] items-center justify-center gap-2 rounded-md border border-platform-border bg-platform-surface px-4 text-sm font-bold text-platform-ink transition hover:border-platform-ink disabled:opacity-50';

const DUE_PRESETS = [
  { days: 0, label: 'Muddatsiz' },
  { days: 7, label: '1 hafta' },
  { days: 15, label: '15 kun' },
  { days: 30, label: '30 kun' },
];

const MAX_AMOUNT = 1_000_000_000;

export const errorText = (e: unknown) =>
  e instanceof ApiError ? e.message : "Server bilan bog'lanib bo'lmadi, qayta urinib ko'ring";

/** Toshkent vaqti bo'yicha bugungi sana (YYYY-MM-DD). */
export function todayIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
}

export function SheetHeader({
  id,
  title,
  onClose,
}: {
  id: string;
  title: string;
  onClose: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
      <h2 id={id} className="min-w-0 truncate font-display text-lg font-extrabold">
        {title}
      </h2>
      <button
        type="button"
        onClick={onClose}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-md text-platform-muted hover:bg-platform-subtle"
        aria-label="Yopish"
      >
        <XIcon />
      </button>
    </div>
  );
}

export function FormError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-md border border-platform-danger/40 bg-platform-danger-soft px-3.5 py-2.5 text-xs font-semibold text-platform-danger"
    >
      {message}
    </p>
  );
}

export function TextInput({
  label,
  value,
  onChange,
  type = 'text',
  inputMode,
  placeholder,
  maxLength,
  min,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: HTMLInputTypeAttribute;
  inputMode?: 'numeric';
  placeholder?: string;
  maxLength?: number;
  min?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="text-xs font-semibold text-platform-muted">
        {label}
      </label>
      <input
        id={id}
        type={type}
        inputMode={inputMode}
        value={value}
        min={min}
        maxLength={maxLength}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        className="mt-1.5 min-h-[48px] w-full rounded-md border border-platform-border bg-platform-surface px-3.5 text-base text-platform-ink focus:border-platform-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-platform-brand/40 sm:text-sm"
      />
    </div>
  );
}

/** Butun so'mdagi summa. Bo'sh maydon 0 qaytaradi. */
export function AmountInput({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  placeholder?: string;
}) {
  return (
    <TextInput
      label={label}
      value={value ? formatPrice(value).replace(" so'm", '') : ''}
      onChange={(v) => onChange(Math.min(Number(v.replace(/\D/g, '')), MAX_AMOUNT))}
      inputMode="numeric"
      placeholder={placeholder}
    />
  );
}

/** Qaytarish muddati: tayyor variantlar yoki sana. Bo'sh qiymat — muddatsiz. */
export function DueDatePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const today = todayIso();
  return (
    <fieldset>
      <legend className="text-xs font-semibold text-platform-muted">Qaytarish muddati</legend>
      <div className="mt-1.5 grid grid-cols-4 gap-2">
        {DUE_PRESETS.map(({ days, label }) => {
          const preset = days ? addDays(today, days) : '';
          return (
            <button
              key={days}
              type="button"
              aria-pressed={value === preset}
              onClick={() => onChange(preset)}
              className={`min-h-[44px] rounded-md px-1 text-xs font-semibold transition ${
                value === preset
                  ? 'bg-platform-ink text-white'
                  : 'border border-platform-border bg-platform-surface text-platform-muted'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div className="mt-2">
        <TextInput label="Yoki sanani tanlang" type="date" value={value} min={today} onChange={onChange} />
      </div>
    </fieldset>
  );
}
