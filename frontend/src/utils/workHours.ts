import type { Shop } from '@/types';

export interface ShopOpenStatus {
  isOpen: boolean;
  scheduleLabel: string;
  /** Yopiq bo'lsa, keyingi ochilish vaqti: "ertaga soat 09:00 da". */
  opensLabel: string | null;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_NAMES = [
  'dushanba',
  'seshanba',
  'chorshanba',
  'payshanba',
  'juma',
  'shanba',
  'yakshanba',
];

function parseHHMM(val?: string): number | null {
  if (!val) return null;
  const parts = val.split(':');
  if (parts.length !== 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function getTashkentTime(now: Date): { day: number; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tashkent',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '0';
  return {
    day: Math.max(0, WEEKDAYS.indexOf(get('weekday'))) + 1,
    minutes: (Number(get('hour')) % 24) * 60 + Number(get('minute')),
  };
}

/** "09:00–20:00". Ochilish va yopilish bir xil bo'lsa, do'kon 24 soat ishlaydi. */
export function formatWorkHours(workHours: { open: string; close: string }): string {
  return workHours.open === workHours.close ? '24 soat' : `${workHours.open}–${workHours.close}`;
}

/** Do'kon hozir ochiqmi (Toshkent vaqti). Ish vaqti yoqilmagan bo'lsa — `null`. */
export function getShopOpenStatus(
  workHours: Shop['work_hours_json'],
  now: Date = new Date(),
): ShopOpenStatus | null {
  if (!workHours?.enabled) return null;
  const open = parseHHMM(workHours.open);
  const close = parseHHMM(workHours.close);
  if (open === null || close === null) return null;

  const { day, minutes } = getTashkentTime(now);
  const days = workHours.days?.length ? workHours.days : [1, 2, 3, 4, 5, 6, 7];
  const yesterday = day === 1 ? 7 : day - 1;

  // 18:00–02:00 kabi smena yarim tundan keyin ham kechagi ish kuniga tegishli.
  // 00:00–00:00 (24 soat) ham shunday hisoblanadi
  const overnight = close <= open;
  const openToday = days.includes(day) && minutes >= open && (overnight || minutes < close);
  const openSinceYesterday = overnight && minutes < close && days.includes(yesterday);
  const isOpen = openToday || openSinceYesterday;

  let opensLabel: string | null = null;
  for (let offset = 0; !isOpen && offset <= 7; offset += 1) {
    const next = ((day - 1 + offset) % 7) + 1;
    if (!days.includes(next) || (offset === 0 && minutes >= open)) continue;
    const when =
      offset === 0 ? 'bugun' : offset === 1 ? 'ertaga' : `${WEEKDAY_NAMES[next - 1]} kuni`;
    opensLabel = `${when} soat ${workHours.open} da`;
    break;
  }

  return { isOpen, scheduleLabel: formatWorkHours(workHours), opensLabel };
}
