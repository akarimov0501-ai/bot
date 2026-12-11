import { useTheme } from '@/context/ThemeContext';
import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/data/mock';
import { haptic } from '@/sdk/telegram';
import { CartIcon } from '@/components/ui/icons';

export function CartButton() {
  const { totalItems, totalPrice, setOpen, isOpen } = useCart();
  const { cssVars } = useTheme();

  if (totalItems === 0 || isOpen) return null;

  return (
    <div
      style={cssVars}
      className="pointer-events-none fixed inset-x-0 bottom-[calc(0.85rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4"
    >
      <button
        type="button"
        onClick={() => {
          haptic('impact');
          setOpen(true);
        }}
        className="animate-float-up pointer-events-auto flex min-h-[54px] w-full max-w-[448px] items-center justify-between gap-3 rounded-full bg-[var(--shop-primary)] px-3.5 py-2.5 text-[var(--shop-on-primary)] ring-1 ring-white/20 shadow-[0_16px_38px_-6px_var(--shop-primary-glow)] transition hover:brightness-110 active:scale-[0.98]"
      >
        <span className="flex items-center gap-2.5">
          <span className="relative grid h-9 w-9 place-items-center rounded-full bg-black/15">
            <CartIcon className="text-base" />
            <span className="absolute -right-1 -top-1 grid h-4 min-w-[1rem] place-items-center rounded-full bg-[var(--shop-on-primary)] px-1 text-[10px] font-extrabold text-[var(--shop-primary)] tabular-nums shadow">
              {totalItems}
            </span>
          </span>
          <span className="text-sm font-bold tracking-tight">Savatni ko&apos;rish</span>
        </span>
        <span className="whitespace-nowrap rounded-full bg-black/18 px-3 py-1.5 text-xs font-extrabold tabular-nums">
          {formatPrice(totalPrice)}
        </span>
      </button>
    </div>
  );
}
