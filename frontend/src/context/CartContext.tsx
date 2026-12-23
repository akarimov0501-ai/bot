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

const CARTS_KEY = 'miniapp-carts-v2';
const LEGACY_CART_KEY = 'miniapp-cart';

type CartMap = Record<number, CartItem[]>;

function loadCarts(): CartMap {
  try {
    const raw = localStorage.getItem(CARTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, CartItem[]>;
      const result: CartMap = {};
      for (const [k, list] of Object.entries(parsed)) {
        const shopId = Number(k);
        if (!Number.isFinite(shopId) || !Array.isArray(list)) continue;
        const valid = list.filter(
          (entry) => entry?.product && typeof entry.product.id === 'number' && entry.quantity > 0,
        );
        if (valid.length > 0) result[shopId] = valid;
      }
      return result;
    }

    const legacyRaw = localStorage.getItem(LEGACY_CART_KEY);
    if (!legacyRaw) return {};
    const legacySaved = JSON.parse(legacyRaw) as Array<{
      product?: Product;
      productId?: number;
      quantity: number;
    }>;
    const migrated: CartMap = {};
    for (const entry of legacySaved) {
      const prod =
        entry.product && typeof entry.product.id === 'number'
          ? entry.product
          : typeof entry.productId === 'number'
          ? demoProducts.find((p) => p.id === entry.productId)
          : undefined;
      if (prod && entry.quantity > 0) {
        const sid = prod.shop_id || 1;
        migrated[sid] = [...(migrated[sid] ?? []), { product: prod, quantity: entry.quantity }];
      }
    }
    return migrated;
  } catch {
    return {};
  }
}

function persistCarts(carts: CartMap): void {
  try {
    localStorage.setItem(CARTS_KEY, JSON.stringify(carts));
  } catch {
    /* jim o'tkazib yuboramiz */
  }
}

interface CartContextValue {
  activeShopId: number;
  setActiveShopId: (shopId: number) => void;
  items: CartItem[];
  add: (product: Product, qty?: number) => void;
  /** Savatdagi narx va sababni serverdagi yangi ma'lumotga tenglaydi (masalan, chegirma tugaganda). */
  syncProducts: (shopId: number, products: Product[]) => void;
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
  const [carts, setCarts] = useState<CartMap>(loadCarts);
  const [activeShopId, setActiveShopIdState] = useState<number>(1);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    persistCarts(carts);
  }, [carts]);

  const setActiveShopId = useCallback(
    (shopId: number) => {
      if (activeShopId !== shopId) {
        setIsOpen(false);
        setActiveShopIdState(shopId);
      }
    },
    [activeShopId],
  );

  const items = useMemo(() => carts[activeShopId] ?? [], [carts, activeShopId]);

  const add = useCallback(
    (product: Product, qty = 1) => {
      const targetShopId = product.shop_id || activeShopId;
      setCarts((prev) => {
        const list = prev[targetShopId] ?? [];
        const existing = list.find((i) => i.product.id === product.id);
        const nextList = existing
          ? list.map((i) =>
              i.product.id === product.id ? { ...i, quantity: i.quantity + qty } : i,
            )
          : [...list, { product, quantity: qty }];
        return { ...prev, [targetShopId]: nextList };
      });
    },
    [activeShopId],
  );

  const syncProducts = useCallback((shopId: number, products: Product[]) => {
    const byId = new Map(products.map((p) => [p.id, p]));
    setCarts((prev) => {
      const list = prev[shopId];
      if (!list?.length) return prev;
      return {
        ...prev,
        [shopId]: list.map((i) => ({ ...i, product: byId.get(i.product.id) ?? i.product })),
      };
    });
  }, []);

  const remove = useCallback(
    (productId: number) => {
      setCarts((prev) => {
        const list = prev[activeShopId] ?? [];
        return {
          ...prev,
          [activeShopId]: list.filter((i) => i.product.id !== productId),
        };
      });
    },
    [activeShopId],
  );

  const setQty = useCallback(
    (productId: number, qty: number) => {
      setCarts((prev) => {
        const list = prev[activeShopId] ?? [];
        const nextList =
          qty <= 0
            ? list.filter((i) => i.product.id !== productId)
            : list.map((i) => (i.product.id === productId ? { ...i, quantity: qty } : i));
        return { ...prev, [activeShopId]: nextList };
      });
    },
    [activeShopId],
  );

  const clear = useCallback(() => {
    setCarts((prev) => ({ ...prev, [activeShopId]: [] }));
  }, [activeShopId]);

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
      activeShopId,
      setActiveShopId,
      items,
      add,
      syncProducts,
      remove,
      setQty,
      clear,
      totalItems,
      totalPrice,
      isOpen,
      setOpen: setIsOpen,
    }),
    [activeShopId, setActiveShopId, items, add, syncProducts, remove, setQty, clear, totalItems, totalPrice, isOpen],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
