import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { demoProducts } from '@/data/mock';
import type { CartItem, Product } from '@/types';

const CART_KEY = 'miniapp-cart';

function loadCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_KEY);
    if (!raw) return [];
    const saved = JSON.parse(raw) as Array<{
      product?: Product;
      productId?: number;
      quantity: number;
    }>;
    return saved
      .map((entry) => {
        if (entry.product && typeof entry.product.id === 'number' && entry.quantity > 0) {
          return { product: entry.product, quantity: entry.quantity };
        }
        if (typeof entry.productId === 'number' && entry.quantity > 0) {
          const product = demoProducts.find((p) => p.id === entry.productId);
          return product ? { product, quantity: entry.quantity } : null;
        }
        return null;
      })
      .filter((x): x is CartItem => x !== null);
  } catch {
    return [];
  }
}

function persistCart(items: CartItem[]): void {
  try {
    localStorage.setItem(
      CART_KEY,
      JSON.stringify(items.map(({ product, quantity }) => ({ product, quantity }))),
    );
  } catch {
    /* jim o'tkazib yuboramiz */
  }
}

interface CartContextValue {
  items: CartItem[];
  add: (product: Product, qty?: number) => void;
  remove: (productId: number) => void;
  setQty: (productId: number, qty: number) => void;
  clear: () => void;
  totalItems: number;
  totalPrice: number;
  isOpen: boolean;
  setOpen: (open: boolean) => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(loadCart);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    persistCart(items);
  }, [items]);

  const add = useCallback((product: Product, qty = 1) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + qty } : i,
        );
      }
      return [...prev, { product, quantity: qty }];
    });
  }, []);

  const remove = useCallback((productId: number) => {
    setItems((prev) => prev.filter((i) => i.product.id !== productId));
  }, []);

  const setQty = useCallback((productId: number, qty: number) => {
    setItems((prev) =>
      qty <= 0
        ? prev.filter((i) => i.product.id !== productId)
        : prev.map((i) => (i.product.id === productId ? { ...i, quantity: qty } : i)),
    );
  }, []);

  const clear = useCallback(() => setItems([]), []);

  const totalItems = useMemo(
    () => items.reduce((sum, i) => sum + i.quantity, 0),
    [items],
  );
  // Eslatma: haqiqiy jami summa backenddan olinadi (reja 2.3-bo'lim).
  const totalPrice = useMemo(
    () => items.reduce((sum, i) => sum + i.product.price * i.quantity, 0),
    [items],
  );

  const value = useMemo(
    () => ({
      items,
      add,
      remove,
      setQty,
      clear,
      totalItems,
      totalPrice,
      isOpen,
      setOpen: setIsOpen,
    }),
    [items, add, remove, setQty, clear, totalItems, totalPrice, isOpen],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}