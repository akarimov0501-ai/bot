/**
 * Sotuvchi kiritgan havolalarni tekshirish. Qoidalar backenddagi
 * `app/services/shop_blocks.py` (normalize_link, normalize_video) bilan bir xil bo'lishi shart.
 */

/** Sayt, @username yoki telefon. Yaroqsiz yoki xavfli (javascript: ...) bo'lsa — null. */
export function normalizeLink(value: string | undefined): string | null {
  const raw = value?.trim() ?? '';
  if (!raw || raw.length > 500) return null;
  if (/^@[A-Za-z0-9_]{3,64}$/.test(raw)) return `https://t.me/${raw.slice(1)}`;
  const phone = raw.replace(/^tel:/i, '');
  if (/^\+?[\d\s()-]{7,20}$/.test(phone)) {
    const digits = phone.replace(/[^\d+]/g, '');
    return digits.length >= 7 ? `tel:${digits}` : null;
  }
  const link = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  if (/[\s<>"'\\]/.test(link)) return null;
  try {
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(new URL(link).hostname) ? link : null;
  } catch {
    return null;
  }
}

const YOUTUBE =
  /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|embed\/|live\/|(shorts\/)))([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/i;

export function parseVideo(value: string | undefined): { id: string; vertical: boolean } | null {
  const match = value?.trim().match(YOUTUBE);
  return match ? { id: match[2], vertical: Boolean(match[1]) } : null;
}

export function normalizeVideo(value: string | undefined): string | null {
  const video = parseVideo(value);
  if (!video) return null;
  return video.vertical
    ? `https://www.youtube.com/shorts/${video.id}`
    : `https://youtu.be/${video.id}`;
}

export interface MapPoint {
  lat: number;
  lng: number;
}

function toPoint(lat: string, lng: string): MapPoint | null {
  const point = { lat: Number(lat), lng: Number(lng) };
  return Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180 ? point : null;
}

const NUM = String.raw`(-?\d{1,3}\.\d+)`;

/** "41.31, 69.27" yoki Google / Yandex xarita havolasidan nuqtani oladi. */
export function parseMapPoint(value: string): MapPoint | null {
  let raw = value.trim();
  try {
    raw = decodeURIComponent(raw);
  } catch {
    /* buzilgan % belgisi — matn o'zicha tekshiriladi */
  }
  const plain = raw.match(new RegExp(String.raw`^${NUM}\s*[,;\s]\s*${NUM}$`));
  if (plain) return toPoint(plain[1], plain[2]);
  if (/yandex\./i.test(raw)) {
    // Yandex havolalarida avval uzunlik (lng), keyin kenglik (lat) turadi
    const match =
      raw.match(new RegExp(String.raw`[?&](?:whatshere\[point\]|pt)=${NUM},${NUM}`)) ??
      raw.match(new RegExp(String.raw`[?&]ll=${NUM},${NUM}`));
    return match ? toPoint(match[2], match[1]) : null;
  }
  const google =
    raw.match(new RegExp(String.raw`!3d${NUM}!4d${NUM}`)) ??
    raw.match(new RegExp(String.raw`[?&](?:q|query|ll|destination)=${NUM},\s*${NUM}`)) ??
    raw.match(new RegExp(String.raw`@${NUM},${NUM}`));
  return google ? toPoint(google[1], google[2]) : null;
}
