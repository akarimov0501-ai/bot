import { DealBadge } from '@/components/storefront/DealInfo';
import { useTheme } from '@/context/ThemeContext';
import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/data/mock';
import { haptic } from '@/sdk/telegram';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import type { Shop } from '@/types';
import { useOverlayBack } from '@/utils/overlayBack';
import { ClosedNotice } from './ClosedNotice';
import {
  CartIcon,
  MinusIcon,
  PlusIcon,
  StoreIcon,
  TrashIcon,
  XIcon,
} from '@/components/ui/icons';

export function CartSheet({ onCheckout, shop }: { onCheckout: () => void; shop?: Shop }) {
  const { items, isOpen, setOpen, setQty, clear, totalPrice, totalItems } =
    useCart();
  const { cssVars, theme } = useTheme();
  useOverlayBack(isOpen, () => setOpen(false));

  const deliveryFee = Number(shop?.delivery_fee ?? 0);
  const freeThreshold = Number(shop?.free_delivery_threshold ?? 0);
  const showFreeDeliveryBar = deliveryFee > 0 && freeThreshold > 0 && items.length > 0;
  const remainingForFree = Math.max(0, freeThreshold - totalPrice);
  const freeProgress = freeThreshold > 0 ? Math.min(100, Math.round((totalPrice / freeThreshold) * 100)) : 0;

  return (
    <BottomSheet
      open={isOpen}
      onClose={() => setOpen(false)}
      ariaLabelledBy="cart-sheet-title"
      style={cssVars}
    >
      <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
        <span className="h-1 w-10 rounded-full bg-[var(--shop-border)]" />
      </div>

      <div className="flex items-center justify-between px-5 pb-3 pt-3 sm:pt-4">
        <div className="flex items-center gap-2">
          <h2 id="cart-sheet-title" className="text-lg font-extrabold tracking-tight">
            Savat
          </h2>
          <span className="rounded-full bg-[var(--shop-primary-soft)] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[var(--shop-primary-text)]">
            {totalItems} ta
          </span>
        </div>
        <div className="flex items-center gap-2">
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clear();
                haptic('warning');
              }}
              className="min-h-[40px] rounded-full px-3 py-1.5 text-xs font-semibold text-[var(--shop-muted)] transition hover:bg-[var(--shop-surface-2)] hover:text-[var(--shop-text)]"
            >
              Tozalash
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="grid h-11 w-11 place-items-center rounded-full border border-[var(--shop-border)] bg-[var(--shop-card)] transition hover:border-[var(--shop-primary)] active:scale-95"
            aria-label="Savatni yopish"
          >
            <XIcon className="text-sm" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-5">
        {items.length === 0 ? (
          <div className="py-16 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--shop-card)] text-[var(--shop-muted)]">
              <CartIcon className="text-2xl" />
            </div>
            <p className="mt-3 text-sm font-bold">Savat bo&apos;sh</p>
            <p className="mt-1 text-xs text-[var(--shop-muted)]">
              Buyurtma berish uchun menyudan mahsulot qo&apos;shing.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 pb-4">
            {items.map(({ product, quantity }) => (
              <div
                key={product.id}
                className="flex items-center gap-3 rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-2.5"
              >
                <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-[calc(var(--shop-radius)*0.7)] bg-[var(--shop-surface-2)]">
                  {product.image_url ? (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <StoreIcon className="text-xl text-[var(--shop-primary-text)]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-bold">{product.name}</h3>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs">
                    <span className="font-extrabold tabular-nums text-[var(--shop-primary-text)]">
                      {formatPrice(product.price * quantity)}
                    </span>
                    {quantity > 1 && (
                      <span className="text-xs tabular-nums text-[var(--shop-muted)]">
                        ({formatPrice(product.price)} × {quantity})
                      </span>
                    )}
                  </div>
                  <DealBadge product={product} />
                </div>
                <div className="flex shrink-0 items-center gap-1 rounded-full border border-[var(--shop-border)] bg-[var(--shop-bg)] p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setQty(product.id, quantity - 1);
                      haptic('impact');
                    }}
                    className="grid h-10 w-10 place-items-center rounded-full text-[var(--shop-text)] transition hover:bg-[var(--shop-surface-2)] active:scale-95"
                    aria-label={quantity === 1 ? `${product.name}ni savatdan o'chirish` : `${product.name} sonini kamaytirish`}
                  >
                    {quantity === 1 ? (
                      <TrashIcon className="text-sm text-[var(--shop-danger)]" />
                    ) : (
                      <MinusIcon className="text-sm" />
                    )}
                  </button>
                  <span className="min-w-[1.5rem] text-center text-xs font-extrabold tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setQty(product.id, quantity + 1);
                      haptic('impact');
                    }}
                    className="grid h-10 w-10 place-items-center rounded-full bg-[var(--shop-primary)] text-[var(--shop-on-primary)] transition hover:brightness-110 active:scale-95"
                    aria-label={`${product.name} sonini ko'paytirish`}
                  >
                    <PlusIcon className="text-sm" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {items.length > 0 && (
        <div className="border-t border-[var(--shop-border)] bg-[var(--shop-card)] px-5 py-4">
          <ClosedNotice shop={shop} className="mb-3" />
          {showFreeDeliveryBar && (
            <div className="mb-3 rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-bg)] px-3 py-2">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                {remainingForFree > 0 ? (
                  <span className="text-[var(--shop-text)]">
                    🚚 Bepul yetkazishga yana{' '}
                    <span className="font-extrabold text-[var(--shop-primary-text)]">
                      {formatPrice(remainingForFree)}
                    </span>{' '}
                    qoldi
                  </span>
                ) : (
                  <span className="text-[var(--shop-primary-text)]">
                    🎉 Bepul yetkazib berish ochildi!
                  </span>
                )}
                <span className="tabular-nums text-[var(--shop-muted)]">{freeProgress}%</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--shop-border)]">
                <div
                  className="h-full rounded-full bg-[var(--shop-primary)] transition-all duration-300"
                  style={{ width: `${freeProgress}%` }}
                />
              </div>
            </div>
          )}
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--shop-muted)]">Jami summa</span>
            <span className="text-lg font-extrabold tabular-nums text-[var(--shop-primary-text)]">
              {formatPrice(totalPrice)}
            </span>
          </div>
          <Button block size="lg" onClick={onCheckout}>
            {theme.texts.checkout_label ?? 'Buyurtma berish'}
          </Button>
        </div>
      )}
    </BottomSheet>
  );
}
