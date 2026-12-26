import { useEffect, useRef, useSyncExternalStore } from 'react';

/**
 * Oyna (mahsulot, savat, buyurtma) ochiqligida "orqaga" do'kondan chiqarmay, oynani yopadi.
 *
 * Nechta oyna ochiq bo'lishidan qat'i nazar tarixda bitta yozuv turadi: savat yopilib,
 * o'rniga buyurtma oynasi ochilganda tarix o'zgarmaydi.
 */
interface Overlay {
  close: () => void;
}

const MARK = 'shopOverlay';
let stack: Overlay[] = [];
let hasEntry = false;
/** `history.back()` darhol bajarilmaydi: u tugaguncha yangi yozuv qo'shilmasin. */
let goingBack = false;
const listeners = new Set<() => void>();

function setStack(next: Overlay[]): void {
  stack = next;
  listeners.forEach((notify) => notify());
  // Bir vaqtda yopilgan va ochilgan oynalar birga hisoblanadi
  queueMicrotask(sync);
}

function sync(): void {
  if (goingBack) return;
  if (stack.length > 0 && !hasEntry) {
    hasEntry = true;
    // React Router holati saqlanadi, manzil o'zgarmaydi
    window.history.pushState({ ...window.history.state, [MARK]: true }, '');
  } else if (stack.length === 0 && hasEntry) {
    hasEntry = false;
    // Oyna ichidagi havola boshqa sahifaga o'tkazgan bo'lsa, orqaga qaytarmaymiz
    if (window.history.state?.[MARK]) {
      goingBack = true;
      window.history.back();
    }
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (goingBack) {
      goingBack = false;
      sync();
      return;
    }
    if (!hasEntry) return;
    hasEntry = false;
    stack[stack.length - 1]?.close();
    // Ostida yana oyna qolgan bo'lsa, u ham "orqaga" bilan yopilsin
    window.setTimeout(sync, 0);
  });
}

export function useOverlayBack(open: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const overlay: Overlay = { close: () => closeRef.current() };
    setStack([...stack, overlay]);
    return () => setStack(stack.filter((o) => o !== overlay));
  }, [open]);
}

export function useHasOverlay(): boolean {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => stack.length > 0,
  );
}
