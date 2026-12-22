import type { Shop } from '@/types';

export interface ShopOpenStatus {
  isOpen: boolean;
  /** Masalan: "09:00–18:00" */
  scheduleLabel: string;
}

const WEEKDAYS: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

function parseHHMM(val?: string): number | null {
  if (!val) return null;
  const parts = val.split(':');
  if (parts.length !== 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

/**
 * Do'kon hozir (Toshkent vaqti bilan) ochiqmi.
 * Ish vaqti yoqilmagan yoki noto'g'ri kiritilgan bo'lsa `null` qaytaradi.
 */
export function getShopOpenStatus(
  workHours: Shop['work_hours_json'] | null,
  now: Date = new Date(),
): ShopOpenStatus | null {
  if (!workHours?.enabled) return null;
  const openMin = parseHHMM(workHours.open);
  const closeMin = parseHHMM(workHours.close);
  if (openMin === null || closeMin === null) return null;

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tashkent',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  const today = WEEKDAYS[part('weekday') ?? 'Mon'] ?? 1;
  const minutes = (Number(part('hour') ?? '0') % 24) * 60 + Number(part('minute') ?? '0');

  const days =
    Array.isArray(workHours.days) && workHours.days.length > 0
      ? workHours.days
      : [1, 2, 3, 4, 5, 6, 7];
  const yesterday = today === 1 ? 7 : today - 1;

  let isOpen: boolean;
  if (openMin < closeMin) {
    isOpen = days.includes(today) && minutes >= openMin && minutes < closeMin;
  } else {
    // Tungi smena (22:00–04:00): yarim tundan keyingi qism kechagi ish kuniga tegishli.
    // Ochilish va yopilish vaqti teng bo'lsa — kun bo'yi (24 soat) ochiq.
    isOpen =
      (days.includes(today) && minutes >= openMin) ||
      (days.includes(yesterday) && minutes < closeMin);
  }

  return { isOpen, scheduleLabel: `${workHours.open}–${workHours.close}` };
}
