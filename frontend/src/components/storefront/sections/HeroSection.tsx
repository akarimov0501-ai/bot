import type { Shop } from '@/types';
import { useTheme } from '@/context/ThemeContext';
import { ClockIcon, MapPinIcon, MegaphoneIcon, StoreIcon, TagIcon } from '@/components/ui/icons';

function parseHHMM(val?: string): number | null {
  if (!val) return null;
  const parts = val.split(':');
  if (parts.length !== 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function getTashkentOpenStatus(
  workHours?: Shop['work_hours_json'],
): { isOpen: boolean; scheduleLabel: string } | null {
  if (!workHours?.enabled) return null;
  const openMin = parseHHMM(workHours.open);
  const closeMin = parseHHMM(workHours.close);
  const scheduleLabel = `${workHours.open}–${workHours.close}`;
  if (openMin === null || closeMin === null) return null;

  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tashkent',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const weekdayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  const wdStr = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const curDay = weekdayMap[wdStr] ?? 1;
  const curHour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const curMin = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const curTotal = curHour * 60 + curMin;

  const days = Array.isArray(workHours.days) && workHours.days.length > 0 ? workHours.days : [1, 2, 3, 4, 5, 6, 7];
  const dayMatches = days.includes(curDay);
  const timeMatches =
    closeMin >= openMin
      ? curTotal >= openMin && curTotal < closeMin
      : curTotal >= openMin || curTotal < closeMin;

  return { isOpen: dayMatches && timeMatches, scheduleLabel };
}

export function HeroSection({
  shop,
  responsiveDesktop,
}: {
  shop: Shop;
  responsiveDesktop: boolean;
}) {
  const { theme } = useTheme();
  const texts = theme.texts;
  const branding = theme.branding;
  const title = texts.hero_title || shop.name;

  return (
    <header className="px-4 pt-3.5 sm:pt-4">
      <div
        className={`relative overflow-hidden rounded-[var(--shop-radius)] border border-[var(--shop-border)] ${
          responsiveDesktop ? 'min-h-[196px] md:min-h-[232px]' : 'min-h-[188px]'
        } flex flex-col justify-between`}
        style={{
          background:
            'linear-gradient(135deg, var(--shop-primary), color-mix(in srgb, var(--shop-primary) 45%, #102542))',
        }}
      >
        {branding.hero_banner_url ? (
          <>
            <img
              src={branding.hero_banner_url}
              alt={title}
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(9,9,11,0.28) 0%, rgba(9,9,11,0.48) 46%, rgba(9,9,11,0.92) 100%)',
              }}
            />
          </>
        ) : (
          <>
            <div
              className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full"
              style={{
                background: 'radial-gradient(circle, rgba(255,255,255,0.28), transparent 66%)',
              }}
            />
            <div
              className="pointer-events-none absolute -bottom-16 -left-10 h-44 w-44 rounded-full"
              style={{
                background: 'radial-gradient(circle, rgba(0,0,0,0.45), transparent 70%)',
              }}
            />
          </>
        )}

        <div className="relative flex flex-1 flex-col justify-between p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-[#102542]/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
              Buyurtmalar ochiq
            </span>
            {shop.min_prep_hours != null && shop.min_prep_hours > 0 && (
              <span className="inline-flex items-center gap-1 rounded-md border border-white/20 bg-[#102542]/70 px-2.5 py-1 text-[11px] font-medium text-white/95 backdrop-blur-sm">
                <ClockIcon className="text-[11px] text-white/75" />
                {shop.min_prep_hours} soat oldin
              </span>
            )}
          </div>

          <div className="flex items-end gap-3.5 pt-8">
            <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/25 bg-[#102542]/60 text-white backdrop-blur-sm sm:h-16 sm:w-16">
              {branding.logo_url ? (
                <img
                  src={branding.logo_url}
                  alt={title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <StoreIcon className="text-2xl" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h1
                className={`font-display font-extrabold tracking-tight text-white leading-tight ${
                  responsiveDesktop ? 'text-2xl md:text-3xl' : 'text-xl'
                } line-clamp-2`}
              >
                {title}
              </h1>
              {texts.hero_subtitle && (
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/85 sm:text-[13px]">
                  {texts.hero_subtitle}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="no-scrollbar scroll-x-strip mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px] font-medium">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[var(--shop-border)] bg-[var(--shop-card)] px-2.5 py-1.5 text-[var(--shop-muted)]">
          <MapPinIcon className="text-[var(--shop-primary)]" />
          <span className="text-[var(--shop-text)]">{shop.district}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[var(--shop-border)] bg-[var(--shop-card)] px-2.5 py-1.5 text-[var(--shop-muted)]">
          <TagIcon className="text-[var(--shop-primary)]" />
          <span className="text-[var(--shop-text)]">{shop.category_type}</span>
        </span>
        {shop.work_hours_json?.enabled && (() => {
          const st = getTashkentOpenStatus(shop.work_hours_json);
          return (
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 ${
                st?.isOpen
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700'
                  : 'border-amber-500/35 bg-amber-500/10 text-amber-800'
              }`}
            >
              <ClockIcon className={st?.isOpen ? 'text-emerald-600' : 'text-amber-600'} />
              <span className="font-semibold">{st?.isOpen ? 'Ochiq' : 'Hozir yopiq'}</span>
              <span className="tabular-nums opacity-85">
                · {shop.work_hours_json.open}–{shop.work_hours_json.close}
              </span>
            </span>
          );
        })()}
      </div>
    </header>
  );
}

export function AnnouncementSection({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <div className="px-4 pt-3">
      <div
        className="flex items-center gap-3 rounded-[var(--shop-radius)] border px-3.5 py-2.5 text-xs font-semibold leading-snug shadow-sm"
        style={{
          background:
            'linear-gradient(90deg, var(--shop-primary-soft), color-mix(in srgb, var(--shop-card) 85%, transparent))',
          borderColor: 'color-mix(in srgb, var(--shop-primary) 28%, transparent)',
        }}
      >
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-xl bg-[var(--shop-primary)] text-[var(--shop-on-primary)] shadow-[0_4px_12px_-2px_var(--shop-primary-glow)]">
          <MegaphoneIcon className="text-sm" />
        </span>
        <span className="flex-1 text-[12px] sm:text-[13px]">{text}</span>
      </div>
    </div>
  );
}

