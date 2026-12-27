import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { showBackButton } from '@/sdk/telegram';
import { useHasOverlay } from '@/utils/overlayBack';

/** Telegram sarlavhasidagi "orqaga": ochiq oynani yopadi yoki oldingi sahifaga qaytaradi. */
export function TelegramBackButton() {
  const hasOverlay = useHasOverlay();
  useLocation(); // sahifa almashganda tarix chuqurligi qayta o'qiladi
  // React Router har yozuvga tartib raqamini qo'yadi: 0 — ilova shu yerdan ochilgan
  const canGoBack = hasOverlay || Number(window.history.state?.idx ?? 0) > 0;

  useEffect(() => {
    if (!canGoBack) return;
    return showBackButton(() => window.history.back());
  }, [canGoBack]);

  return null;
}
