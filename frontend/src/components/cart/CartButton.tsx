import { useTheme } from '@/context/ThemeContext';
import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/data/mock';
import { CartIcon } from '@/components/ui/icons';

export function CartButton() {
  const { totalItems, totalPrice, setOpen, isOpen } = useCart();
  const { cssVars } = useTheme();

  if (totalItems === 0 || isOpen) return null;

  return (
    <div
      style={cssVars}
      className="pointer-events-none fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4"
    >
      <button
        onClick={() => setOpen(true)}
        className="pointer-events-auto flex w-full max-w-[408px] items-center justify-between gap-3 rounded-full bg-[var(--shop-primary)] px-4 py-3 text-[var(--shop-on-primary)] shadow-[0_14px_34px_-6px_var(--shop-primary-glow)] transition active:scale-[0.98]"
      >
        <span className="flex items-center gap-2.5">
          <span className="relative grid h-8 w-8 place-items-center rounded-full bg-black/15">
            <CartIcon className="text-base" />
            <span className="absolute -right-1 -top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-[var(--shop-on-primary)] px-1 text-[10px] font-extrabold text-[var(--shop-primary)] tabular-nums">
              {totalItems}
            </span>
          </span>
          <span className="text-sm font-bold">Savatni ko'rish</span>
        </span>
        <span className="rounded-full bg-black/15 px-3 py-1 text-xs font-extrabold tabular-nums">
          {formatPrice(totalPrice)}
        </span>
      </button>
    </div>
  );
}
