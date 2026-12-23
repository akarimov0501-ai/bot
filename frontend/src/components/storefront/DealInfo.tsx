import type { DiscountReason, Product } from '@/types';

export const DISCOUNT_REASONS: { key: DiscountReason; label: string }[] = [
  { key: 'expiring', label: 'Muddati yaqin' },
  { key: 'season_end', label: 'Mavsum oxiri' },
  { key: 'last_items', label: 'Oxirgi donalar' },
  { key: 'defect', label: 'Kichik nuqson' },
  { key: 'packaging', label: 'Qadoq shikastlangan' },
  { key: 'display', label: 'Vitrinada turgan' },
  { key: 'other', label: 'Boshqa sabab' },
];

const reasonLabel = (key: DiscountReason) =>
  DISCOUNT_REASONS.find((r) => r.key === key)?.label ?? key;

function shortDate(iso: string): string {
  const [, month, day] = iso.split('-');
  return `${day}.${month}`;
}

function fullDate(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}.${month}.${year}`;
}

/** Sababi yozilgan va hozir sotuvdagi chegirmali mahsulot. */
export function isDeal(product: Product): boolean {
  return Boolean(
    product.discount_reason &&
      product.is_available &&
      Number(product.compare_at_price ?? 0) > product.price,
  );
}

/** Kartadagi bir qatorlik sabab. */
export function DealBadge({ product }: { product: Product }) {
  if (!isDeal(product) || !product.discount_reason) return null;
  const text =
    product.discount_reason === 'other' && product.discount_note
      ? product.discount_note
      : reasonLabel(product.discount_reason);
  const until = product.expires_on ?? product.discount_ends_on;
  return (
    <p className="mt-1 line-clamp-2 text-[11px] font-semibold leading-snug text-[var(--shop-warning)]">
      {text}
      {until && <span className="whitespace-nowrap"> · {shortDate(until)} gacha</span>}
    </p>
  );
}

/** Mahsulot oynasidagi to'liq izoh. */
export function DealDetails({ product }: { product: Product }) {
  if (!isDeal(product) || !product.discount_reason) return null;
  return (
    <div className="mt-3 rounded-[var(--shop-radius)] bg-[var(--shop-warning-soft)] px-3.5 py-2.5 text-sm">
      <p className="font-bold text-[var(--shop-warning)]">
        Nega arzon: {reasonLabel(product.discount_reason).toLowerCase()}
      </p>
      {product.discount_note && <p className="mt-0.5 break-words">{product.discount_note}</p>}
      {product.expires_on && (
        <p className="mt-0.5">Yaroqlilik muddati: {fullDate(product.expires_on)} gacha</p>
      )}
      {product.discount_ends_on && (
        <p className="mt-0.5">Chegirma {fullDate(product.discount_ends_on)} gacha</p>
      )}
    </div>
  );
}
