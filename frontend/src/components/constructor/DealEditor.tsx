import { useId } from 'react';
import { todayIso } from '@/components/debts/shared';
import { DISCOUNT_REASONS } from '@/components/storefront/DealInfo';
import type { DiscountReason, Product } from '@/types';

export interface DealDraft {
  reason: DiscountReason | '';
  note: string;
  endsOn: string;
  expiresOn: string;
}

export const EMPTY_DEAL: DealDraft = { reason: '', note: '', endsOn: '', expiresOn: '' };

export function dealFromProduct(p: Product): DealDraft {
  return {
    reason: p.discount_reason ?? '',
    note: p.discount_note ?? '',
    endsOn: p.discount_ends_on ?? '',
    expiresOn: p.expires_on ?? '',
  };
}

/** Serverga yuboriladigan maydonlar. Chegirma bo'lmasa, hammasi tozalanadi. */
export function dealPayload(deal: DealDraft, hasDiscount: boolean) {
  const expiring = deal.reason === 'expiring';
  return {
    discount_reason: (hasDiscount && deal.reason) || null,
    discount_note: (hasDiscount && deal.reason && deal.note.trim()) || null,
    discount_ends_on: (hasDiscount && !expiring && deal.endsOn) || null,
    expires_on: (hasDiscount && expiring && deal.expiresOn) || null,
  };
}

export function dealError(deal: DealDraft): string {
  if (deal.reason === 'expiring' && !deal.expiresOn) return 'Yaroqlilik sanasini kiriting';
  if (deal.reason === 'defect' && !deal.note.trim()) return 'Nuqson nimada ekanini yozing';
  if (deal.reason === 'other' && !deal.note.trim()) return 'Arzonlashtirish sababini yozing';
  return '';
}

const inputClass =
  'mt-1 min-h-[44px] w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none [color-scheme:dark] focus:border-indigo-400';
const labelClass = 'block text-[11px] font-semibold text-zinc-400';

export function DealEditor({
  value,
  onChange,
}: {
  value: DealDraft;
  onChange: (value: DealDraft) => void;
}) {
  const id = useId();
  const patch = (part: Partial<DealDraft>) => onChange({ ...value, ...part });
  const noteRequired = value.reason === 'defect' || value.reason === 'other';
  const expiring = value.reason === 'expiring';

  return (
    <div className="grid gap-2.5 rounded-xl border border-white/10 p-3 sm:grid-cols-2">
      <div>
        <label htmlFor={`${id}-reason`} className={labelClass}>
          Nega arzonlashtirildi?
        </label>
        <select
          id={`${id}-reason`}
          value={value.reason}
          onChange={(e) => patch({ reason: e.target.value as DealDraft['reason'] })}
          className={inputClass}
        >
          <option value="">Sababsiz</option>
          {DISCOUNT_REASONS.map((r) => (
            <option key={r.key} value={r.key}>
              {r.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-date`} className={labelClass}>
          {expiring ? 'Yaroqlilik sanasi' : 'Chegirmaning oxirgi kuni (ixtiyoriy)'}
        </label>
        <input
          id={`${id}-date`}
          type="date"
          min={todayIso()}
          value={expiring ? value.expiresOn : value.endsOn}
          onChange={(e) =>
            patch(expiring ? { expiresOn: e.target.value } : { endsOn: e.target.value })
          }
          className={inputClass}
        />
      </div>
      {value.reason && (
        <div className="sm:col-span-2">
          <label htmlFor={`${id}-note`} className={labelClass}>
            {noteRequired ? 'Izoh' : 'Izoh (ixtiyoriy)'}
          </label>
          <input
            id={`${id}-note`}
            value={value.note}
            maxLength={255}
            onChange={(e) => patch({ note: e.target.value })}
            placeholder={value.reason === 'defect' ? "Masalan, qopqog'i tirnalgan" : ''}
            className={inputClass}
          />
        </div>
      )}
      <p className="text-[11px] leading-snug text-zinc-400 sm:col-span-2">
        {expiring
          ? "Shu kundan keyin mahsulot sotuvdan o'zi olinadi."
          : "Oxirgi kundan keyin eski narx o'zi qaytadi."}{' '}
        Sababi yozilgan mahsulot vitrinaning &quot;Arzonlashtirilgan&quot; bo&apos;limida chiqadi.
      </p>
    </div>
  );
}
