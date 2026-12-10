import { demoShop } from './mock';
import type { Order, OrderStatus, Shop } from '@/types';

export const STORAGE_KEY = `shop-config-${demoShop.slug}`;
const ORDERS_KEY = `shop-orders-${demoShop.slug}`;

export function loadShop(slug: string): Shop | null {
  if (slug !== demoShop.slug) return null;
  const base: Shop = structuredClone(demoShop);
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<Shop>;
      return {
        ...base,
        ...saved,
        theme_config: { ...base.theme_config, ...saved.theme_config },
      };
    }
  } catch {
    /* buzilgan ma'lumot — asosiy shablon bilan davom etamiz */
  }
  return base;
}

/* ------------------------------------------------------------------ */
/* Buyurtmalar (mock backend o'rnini bosadi — reja 3.4)               */
/* ------------------------------------------------------------------ */

export function loadOrders(): Order[] {
  try {
    const raw = localStorage.getItem(ORDERS_KEY);
    return raw ? (JSON.parse(raw) as Order[]) : [];
  } catch {
    return [];
  }
}

function persistOrders(orders: Order[]): Order[] {
  try {
    localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
  } catch {
    /* sig'im to'lgan bo'lsa — chek rasmlarini o'chirib, matnni saqlaymiz */
    try {
      localStorage.setItem(
        ORDERS_KEY,
        JSON.stringify(orders.map((o) => ({ ...o, payment_receipt_url: undefined }))),
      );
    } catch {
      /* jim o'tkazib yuboramiz */
    }
  }
  return orders;
}

export function saveOrder(order: Order): Order[] {
  return persistOrders([order, ...loadOrders()]);
}

export function updateOrderStatus(id: number, status: OrderStatus): Order[] {
  return persistOrders(
    loadOrders().map((o) => (o.id === id ? { ...o, status } : o)),
  );
}