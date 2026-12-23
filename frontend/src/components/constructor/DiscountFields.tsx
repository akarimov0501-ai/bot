import { useId } from 'react';
import {
  DISCOUNT_REASONS,
  isNoteRequired,
  todayIso,
  type DiscountForm,
} from '@/data/discounts';

const INPUT =
  'w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-base text-white outline-none focus:border-indigo-400 focus-visible:ring-2 focus-visible:ring-indigo-400/40 sm:text-xs';
const LABEL = 'mb-1 block text-xs font-semibold text-zinc-300';

/** Mahsulot formasida eski narx kiritilganda chiqadi: chegirma sababi va muddati. */
export function DiscountFields({
  value,
  onChange,
}: {
  value: DiscountForm;
  onChange: (v: DiscountForm) => void;
}) {
  const id = useId();
  const patch = (p: Partial<DiscountForm>) => onChange({ ...value, ...p });
  const noteRequired = isNoteRequired(value.reason);

  return (
    <div className="grid gap-2.5 rounded-xl border border-white/10 bg-zinc-900/40 p-3 sm:grid-cols-2">
      <div>
        <label htmlFor={`${id}-reason`} className={LABEL}>
          Nega arzonlashtirilgan?
        </label>
        <select
          id={`${id}-reason`}
          value={value.reason}
          onChange={(e) => patch({ reason: e.target.value as DiscountForm['reason'] })}
          className={INPUT}
        >
          <option value="">Sabab ko'rsatilmaydi</option>
          {DISCOUNT_REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </div>

      {value.reason === 'expiring' ? (
        <div>
          <label htmlFor={`${id}-best`} className={LABEL}>
            Qaysi sanagacha yaroqli
          </label>
          <input
            id={`${id}-best`}
            type="date"
            min={todayIso()}
            value={value.bestBefore}
            onChange={(e) => patch({ bestBefore: e.target.value })}
            className={`${INPUT} [color-scheme:dark]`}
          />
        </div>
      ) : (
        <div>
          <label htmlFor={`${id}-ends`} className={LABEL}>
            Chegirmaning oxirgi kuni (ixtiyoriy)
          </label>
          <input
            id={`${id}-ends`}
            type="date"
            min={todayIso()}
            value={value.endsOn}
            onChange={(e) => patch({ endsOn: e.target.value })}
            className={`${INPUT} [color-scheme:dark]`}
          />
        </div>
      )}

      {value.reason && (
        <div className="sm:col-span-2">
          <label htmlFor={`${id}-note`} className={LABEL}>
            {noteRequired ? 'Izoh (majburiy)' : 'Izoh (ixtiyoriy)'}
          </label>
          <input
            id={`${id}-note`}
            value={value.note}
            maxLength={200}
            onChange={(e) => patch({ note: e.target.value })}
            placeholder={
              value.reason === 'defect' ? "Masalan: orqa tomonida chizig'i bor" : 'Xaridorga ko‘rinadi'
            }
            className={INPUT}
          />
        </div>
      )}

      <p className="text-xs text-zinc-400 sm:col-span-2">
        {value.reason === 'expiring'
          ? "Shu sana o'tgach mahsulot sotuvdan o'zi olinadi."
          : 'Oxirgi kun o‘tgach eski narx o‘zi qaytadi.'}
      </p>
    </div>
  );
}
