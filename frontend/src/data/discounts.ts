import type { DiscountReason, Product } from '@/types';

/** Sotuvchi tanlaydigan sabablar. Xaridorga ko'rinadigan matnni backend tuzadi (`discount_text`). */
export const DISCOUNT_REASONS: { value: DiscountReason; label: string }[] = [
  { value: 'expiring', label: 'Muddati yaqin' },
  { value: 'season_end', label: 'Mavsum oxiri' },
  { value: 'last_items', label: 'Oxirgi donalar' },
  { value: 'defect', label: 'Kichik nuqson' },
  { value: 'packaging', label: 'Qadoq shikastlangan' },
  { value: 'display', label: 'Vitrinada turgan' },
  { value: 'other', label: "Boshqa (o'zim yozaman)" },
];

/** Mahsulot formasidagi qiymatlar: bo'sh maydon bo'sh satr bo'ladi. */
export interface DiscountForm {
  reason: DiscountReason | '';
  note: string;
  bestBefore: string;
  endsOn: string;
}

export const EMPTY_DISCOUNT: DiscountForm = { reason: '', note: '', bestBefore: '', endsOn: '' };

export function isNoteRequired(reason: DiscountForm['reason']): boolean {
  return reason === 'defect' || reason === 'other';
}

export function discountFormFrom(p: Product): DiscountForm {
  return {
    reason: p.discount_reason ?? '',
    note: p.discount_note ?? '',
    bestBefore: p.best_before ?? '',
    endsOn: p.discount_ends_on ?? '',
  };
}

export function discountPayload(form: DiscountForm) {
  const isExpiring = form.reason === 'expiring';
  return {
    discount_reason: form.reason || null,
    discount_note: form.reason ? form.note.trim() || null : null,
    best_before: isExpiring ? form.bestBefore || null : null,
    discount_ends_on: isExpiring ? null : form.endsOn || null,
  };
}

export function discountFormError(form: DiscountForm): string {
  if (isNoteRequired(form.reason) && !form.note.trim()) {
    return 'Izoh yozing: xaridor nega arzonligini bilishi kerak';
  }
  if (form.reason === 'expiring' && !form.bestBefore) return 'Yaroqlilik sanasini kiriting';
  return '';
}

/** Bugungi sana Toshkent vaqti bilan, YYYY-MM-DD. */
export function todayIso(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tashkent' });
}

/** "2026-12-25" → "25.12.2026" */
export function formatIsoDate(iso: string): string {
  return iso.split('-').reverse().join('.');
}
