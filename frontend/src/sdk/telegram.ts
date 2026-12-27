import type { TelegramUser } from '@/types';

export interface WebAppThemeParams {
  bg_color?: string;
  text_color?: string;
  hint_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
  secondary_bg_color?: string;
}

export interface WebApp {
  ready: () => void;
  expand: () => void;
  initData: string;
  initDataUnsafe?: { user?: TelegramUser; start_param?: string; [key: string]: unknown };
  themeParams?: WebAppThemeParams;
  colorScheme?: 'light' | 'dark';
  version?: string;
  platform?: string;
  isExpanded?: boolean;
  viewportHeight?: number;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  disableVerticalSwipes?: () => void;
  openLink?: (url: string) => void;
  openTelegramLink?: (url: string) => void;
  showPopup?: (params: { title?: string; message: string }) => void;
  requestWriteAccess?: (callback?: (allowed: boolean) => void) => void;
  isVersionAtLeast?: (version: string) => boolean;
  requestContact?: (
    callback?: (
      ok: boolean,
      event?: { responseUnsafe?: { contact?: { phone_number?: string; first_name?: string } } },
    ) => void,
  ) => void;
  BackButton?: {
    show: () => void;
    hide: () => void;
    onClick: (callback: () => void) => void;
    offClick: (callback: () => void) => void;
  };
  HapticFeedback?: {
    impactOccurred?: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred?: (type: 'error' | 'success' | 'warning') => void;
  };
  [key: string]: unknown;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: WebApp };
  }
}

export function getWebApp(): WebApp | undefined {
  if (typeof window === 'undefined') return undefined;
  return window.Telegram?.WebApp;
}

/** Haqiqiy Telegram muhitida initData borligini aniqlaydi. */
export function isTelegram(): boolean {
  return Boolean(getWebApp()?.initData);
}

export function initTelegram(): void {
  const wa = getWebApp();
  if (!wa) return;
  try {
    wa.ready();
    wa.expand();
    wa.setHeaderColor?.('secondary_bg_color');
    wa.setBackgroundColor?.('#EEF2F5');
    wa.disableVerticalSwipes?.();
  } catch {
    // Muhitni buzmaslik uchun jim o'tkazib yuboramiz.
  }
}

export function getTelegramUser(): TelegramUser | null {
  return getWebApp()?.initDataUnsafe?.user ?? null;
}

export function getInitData(): string {
  return getWebApp()?.initData ?? '';
}

export function getStartParam(): string {
  const fromTg = getWebApp()?.initDataUnsafe?.start_param;
  if (typeof fromTg === 'string' && fromTg.trim()) {
    return fromTg.trim();
  }
  if (typeof window !== 'undefined') {
    const sp = new URLSearchParams(window.location.search);
    const fromUrl = sp.get('startapp') || sp.get('tgWebAppStartParam') || '';
    if (fromUrl.trim()) return fromUrl.trim();
  }
  return '';
}

export function getColorScheme(): 'light' | 'dark' {
  return getWebApp()?.colorScheme ?? 'light';
}

export function getThemeParams(): WebAppThemeParams {
  return getWebApp()?.themeParams ?? {};
}

/** Do'kon temasini Telegram header/background ranglariga sinxronlash. */
export function syncShopThemeColors(primary: string, background: string): void {
  const wa = getWebApp();
  if (!wa) return;
  try {
    wa.setHeaderColor?.(primary);
    wa.setBackgroundColor?.(background);
  } catch {
    // Muhitni buzmaslik uchun jim o'tkazib yuboramiz.
  }
}

/** Telegram sarlavhasidagi "orqaga" tugmasini ko'rsatadi. Qaytgan funksiya uni yashiradi. */
export function showBackButton(onBack: () => void): () => void {
  const wa = getWebApp();
  const button = wa?.BackButton;
  if (!button || !isTelegram() || !wa?.isVersionAtLeast?.('6.1')) return () => {};
  button.onClick(onBack);
  button.show();
  return () => {
    button.offClick(onBack);
    button.hide();
  };
}

/** Brauzerda (Telegram tashqarisida) ko'rish uchun demo foydalanuvchi. */
export const mockUser: TelegramUser = {
  id: 123456789,
  first_name: 'Aziz',
  username: 'aziz_demo',
  language_code: 'uz',
};

export function getCurrentUser(): TelegramUser {
  return getTelegramUser() ?? mockUser;
}

export function haptic(type: 'impact' | 'success' | 'warning' = 'impact'): void {
  const wa = getWebApp();
  try {
    if (type === 'success') wa?.HapticFeedback?.notificationOccurred?.('success');
    else if (type === 'warning') wa?.HapticFeedback?.notificationOccurred?.('warning');
    else wa?.HapticFeedback?.impactOccurred?.('medium');
  } catch {
    // ignore
  }
}

/** Havolani Telegramning "kimga yuborish" oynasida ochadi. */
export function shareTelegramLink(link: string, text: string): void {
  const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
  const wa = getWebApp();
  if (wa?.openTelegramLink && isTelegram()) {
    wa.openTelegramLink(url);
  } else {
    window.open(url, '_blank', 'noopener');
  }
}

/** Bot foydalanuvchiga yoza oladimi: kerak bo'lsa, Telegram ruxsat so'raydi. */
export async function requestWriteAccess(): Promise<boolean> {
  const wa = getWebApp();
  if (!isTelegram() || !wa?.requestWriteAccess || !wa.isVersionAtLeast?.('6.9')) return true;
  return new Promise((resolve) => {
    try {
      wa.requestWriteAccess!((allowed) => resolve(allowed));
    } catch {
      resolve(true);
    }
  });
}

/** Telefon raqamini Telegram native requestContact orqali oladi. Brauzerda bunday imkoniyat yo'q: `null`. */
export async function requestContact(): Promise<{ name: string; phone: string } | null> {
  const wa = getWebApp();
  if (wa?.requestContact && isTelegram()) {
    return new Promise((resolve) => {
      try {
        wa.requestContact!((ok, ev) => {
          if (!ok) {
            resolve(null);
            return;
          }
          const contact = ev?.responseUnsafe?.contact;
          resolve({
            name: contact?.first_name ?? getCurrentUser().first_name,
            phone: contact?.phone_number ?? '',
          });
        });
      } catch {
        resolve(null);
      }
    });
  }
  return null;
}
