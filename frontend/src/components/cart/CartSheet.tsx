import { useTheme } from '@/context/ThemeContext';
import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/data/mock';
import { Button } from '@/components/ui/Button';
import {
  CartIcon,
  MinusIcon,
  PlusIcon,
  StoreIcon,
  TrashIcon,
  XIcon,
} from '@/components/ui/icons';

export function CartSheet({ onCheckout }: { onCheckout: () => void }) {
  const { items, isOpen, setOpen, setQty, remove, clear, totalPrice, totalItems } =
    useCart();
  const { cssVars, theme } = useTheme();

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div
        className="absolute inset-0 bg-black/65 backdrop-blur-sm"
        onClick={() => setOpen(false)}
      />
      <div
        style={cssVars}
        className="animate-sheet-up relative flex max-h-[88vh] w-full max-w-[440px] flex-col rounded-t-3xl border-t border-[var(--shop-border)] bg-[var(--shop-bg)] text-[var(--shop-text)] shadow-2xl pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex justify-center pt-2.5">
          <span className="h-1 w-10 rounded-full bg-[var(--shop-border)]" />
        </div>

        <div className="flex items-center justify-between px-5 pb-3 pt-2.5">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-extrabold">Savat</h2>
            <span className="rounded-full bg-[var(--shop-primary-soft)] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[var(--shop-primary)]">
              {totalItems}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {items.length > 0 && (
              <button
                onClick={clear}
                className="rounded-full px-2.5 py-1 text-xs font-semibold text-[var(--shop-muted)] transition hover:text-[var(--shop-text)]"
              >
                Tozalash
              </button>
            )}
            <button
              onClick={() => setOpen(false)}
              className="grid h-8 w-8 place-items-center rounded-full border border-[var(--shop-border)] bg-[var(--shop-card)]"
              aria-label="Yopish"
            >
              <XIcon className="text-sm" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5">
          {items.length === 0 ? (
            <div className="py-16 text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--shop-card)] text-[var(--shop-muted)]">
                <CartIcon className="text-2xl" />
              </div>
              <p className="mt-3 text-sm font-semibold">Savat bo'sh</p>
              <p className="mt-1 text-xs text-[var(--shop-muted)]">
                Buyurtma berish uchun menyudan mahsulot qo'shing.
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
                      <StoreIcon className="text-xl text-[var(--shop-primary)]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold">{product.name}</h3>
                    <div className="mt-0.5 text-xs font-bold tabular-nums text-[var(--shop-primary)]">
                      {formatPrice(product.price * quantity)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 rounded-full border border-[var(--shop-border)] bg-[var(--shop-bg)] p-0.5">
                    <button
                      onClick={() => setQty(product.id, quantity - 1)}
                      className="grid h-7 w-7 place-items-center rounded-full text-[var(--shop-text)]"
                      aria-label="Kamaytirish"
                    >
                      <MinusIcon className="text-xs" />
                    </button>
                    <span className="w-5 text-center text-xs font-bold tabular-nums">
                      {quantity}
                    </span>
                    <button
                      onClick={() => setQty(product.id, quantity + 1)}
                      className="grid h-7 w-7 place-items-center rounded-full bg-[var(--shop-primary)] text-[var(--shop-on-primary)]"
                      aria-label="Ko'paytirish"
                    >
                      <PlusIcon className="text-xs" />
                    </button>
                  </div>
                  <button
                    onClick={() => remove(product.id)}
                    className="grid h-8 w-8 place-items-center rounded-full text-[var(--shop-muted)] transition hover:text-rose-400"
                    aria-label="O'chirish"
                  >
                    <TrashIcon className="text-sm" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-[var(--shop-border)] bg-[var(--shop-card)] px-5 py-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--shop-muted)]">Jami summa</span>
              <span className="text-lg font-extrabold tabular-nums text-[var(--shop-primary)]">
                {formatPrice(totalPrice)}
              </span>
            </div>
            <Button block size="lg" onClick={onCheckout}>
              {theme.texts.checkout_label ?? 'Buyurtma berish'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
