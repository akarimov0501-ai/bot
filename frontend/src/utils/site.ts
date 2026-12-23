/**
 * Sahifa sotuvchining o'z domenida ochilganmi. Belgini backend qo'yadi (services/site_page.py):
 * bunda platforma sahifalari yo'q, faqat shu domenga ulangan do'kon ko'rinadi.
 */
const marker = document.querySelector<HTMLMetaElement>('meta[name="shop-site"]');

export const IS_SHOP_SITE = marker !== null;
export const SITE_SLUG = marker?.content ?? '';
export const SITE_ERROR = marker?.dataset.error ?? '';

const LAST_ORDER_KEY = 'shop-site-last-order';

export interface LastOrder {
  number: number;
  token: string;
}

export const orderTrackPath = (token: string) => `/buyurtma/${encodeURIComponent(token)}`;

/** Xaridor sahifani yopib qaytsa ham, oxirgi buyurtmasini topa oladi. */
export function saveLastOrder(order: LastOrder): void {
  try {
    localStorage.setItem(LAST_ORDER_KEY, JSON.stringify(order));
  } catch {
    /* ignore */
  }
}

export function loadLastOrder(): LastOrder | null {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_ORDER_KEY) ?? 'null') as LastOrder | null;
    return saved?.token ? saved : null;
  } catch {
    return null;
  }
}
