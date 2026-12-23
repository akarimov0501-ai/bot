import type { Shop, ShopStyle } from '@/types';
import { useTheme } from '@/context/ThemeContext';
import { EditableText, shopText, useEditing } from '../editing';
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

interface HeroProps {
  shop: Shop;
  responsiveDesktop: boolean;
}

function getOrderStatusLabel(shop: Shop): string {
  const status = getTashkentOpenStatus(shop.work_hours_json);
  return status && !status.isOpen ? 'Hozir yopiq' : 'Buyurtmalar ochiq';
}

/** Tuman, soha, ish vaqti — hero ostidagi gorizontal belgilar. */
function ShopMeta({
  shop,
  className = '',
  showPrep = false,
}: {
  shop: Shop;
  className?: string;
  showPrep?: boolean;
}) {
  const status = getTashkentOpenStatus(shop.work_hours_json);
  const chip =
    'inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[var(--shop-border)] bg-[var(--shop-card)] px-2.5 py-1.5 text-[var(--shop-muted)]';
  return (
    <div
      className={`no-scrollbar scroll-x-strip flex items-center gap-1.5 overflow-x-auto pb-0.5 text-[11px] font-medium ${className}`}
    >
      <span className={chip}>
        <MapPinIcon className="text-[var(--shop-primary)]" />
        <span className="text-[var(--shop-text)]">{shop.district}</span>
      </span>
      <span className={chip}>
        <TagIcon className="text-[var(--shop-primary)]" />
        <span className="text-[var(--shop-text)]">{shop.category_type}</span>
      </span>
      {status && (
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[color-mix(in_srgb,currentColor_35%,transparent)] px-2.5 py-1.5 ${
            status.isOpen
              ? 'bg-[var(--shop-success-soft)] text-[var(--shop-success)]'
              : 'bg-[var(--shop-warning-soft)] text-[var(--shop-warning)]'
          }`}
        >
          <ClockIcon />
          <span className="font-semibold">{status.isOpen ? 'Ochiq' : 'Hozir yopiq'}</span>
          <span className="tabular-nums opacity-85">· {status.scheduleLabel}</span>
        </span>
      )}
      {showPrep && shop.min_prep_hours != null && shop.min_prep_hours > 0 && (
        <span className={chip}>
          <ClockIcon className="text-[var(--shop-primary)]" />
          <span className="text-[var(--shop-text)]">{shop.min_prep_hours} soat oldin</span>
        </span>
      )}
    </div>
  );
}

/** Logo yoki uning o'rniga do'kon belgisi. O'lcham va shakl `className` orqali beriladi. */
function HeroLogo({ title, className }: { title: string; className: string }) {
  const { theme } = useTheme();
  const logo = theme.branding.logo_url;
  return (
    <div className={`grid shrink-0 place-items-center overflow-hidden ${className}`}>
      {logo ? (
        <img src={logo} alt={title} className="h-full w-full object-cover" />
      ) : (
        <StoreIcon className="text-2xl" />
      )}
    </div>
  );
}

function HeroTitle({ shop }: { shop: Shop }) {
  const { theme } = useTheme();
  return (
    <EditableText
      value={theme.texts.hero_title}
      target={shopText('hero_title')}
      fallback={shop.name}
    />
  );
}

function HeroSubtitle() {
  const { theme } = useTheme();
  return (
    <EditableText
      value={theme.texts.hero_subtitle}
      target={shopText('hero_subtitle')}
      placeholder="Qisqa shior yozing"
      maxLength={240}
    />
  );
}

function useShowSubtitle(): boolean {
  const { theme } = useTheme();
  const editing = useEditing();
  return Boolean(theme.texts.hero_subtitle || editing);
}

const heroByStyle: Record<ShopStyle, (props: HeroProps) => JSX.Element> = {
  classic: ClassicHero,
  minimal: MinimalHero,
  sweet: SweetHero,
  premium: PremiumHero,
  bazaar: BazaarHero,
};

export function HeroSection(props: HeroProps) {
  const { theme } = useTheme();
  const Hero = heroByStyle[theme.theme.style] ?? ClassicHero;
  return <Hero {...props} />;
}

function ClassicHero({ shop, responsiveDesktop }: HeroProps) {
  const { theme } = useTheme();
  const texts = theme.texts;
  const branding = theme.branding;
  const title = texts.hero_title || shop.name;
  const showSubtitle = useShowSubtitle();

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
              {getOrderStatusLabel(shop)}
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
                <HeroTitle shop={shop} />
              </h1>
              {showSubtitle && (
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/85 sm:text-[13px]">
                  <HeroSubtitle />
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <ShopMeta shop={shop} className="mt-2.5" />
    </header>
  );
}

/** Minimal: rasm ustida matn yo'q, sarlavha katta, bo'sh joy ko'p. */
function MinimalHero({ shop, responsiveDesktop }: HeroProps) {
  const { theme } = useTheme();
  const { texts, branding } = theme;
  const title = texts.hero_title || shop.name;
  const showSubtitle = useShowSubtitle();
  return (
    <header className="px-4 pt-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1
            className={`font-display font-extrabold leading-[1.08] tracking-tight ${
              responsiveDesktop ? 'text-3xl md:text-5xl' : 'text-3xl'
            } line-clamp-3`}
          >
            <HeroTitle shop={shop} />
          </h1>
          {showSubtitle && (
            <p className="mt-2 line-clamp-3 max-w-prose text-sm leading-relaxed text-[var(--shop-muted)]">
              <HeroSubtitle />
            </p>
          )}
        </div>
        <HeroLogo
          title={title}
          className="h-12 w-12 rounded-full border border-[var(--shop-border)] text-[var(--shop-primary)]"
        />
      </div>
      {branding.hero_banner_url && (
        <img
          src={branding.hero_banner_url}
          alt=""
          className={`mt-5 aspect-[16/10] w-full rounded-[var(--shop-radius)] object-cover ${
            responsiveDesktop ? 'md:aspect-[5/2]' : ''
          }`}
        />
      )}
      <ShopMeta shop={shop} showPrep className="mt-4" />
    </header>
  );
}

/** Shirin: yumshoq to'lqin rasm, ustiga chiqqan dumaloq logo, markazda matn. */
function SweetHero({ shop, responsiveDesktop }: HeroProps) {
  const { theme } = useTheme();
  const { texts, branding } = theme;
  const title = texts.hero_title || shop.name;
  const showSubtitle = useShowSubtitle();
  return (
    <header className="text-center">
      <div
        className={`w-full overflow-hidden rounded-b-[2.5rem] bg-[var(--shop-primary-soft)] ${
          branding.hero_banner_url
            ? responsiveDesktop
              ? 'h-48 md:h-64'
              : 'h-48'
            : 'h-24'
        }`}
      >
        {branding.hero_banner_url && (
          <img src={branding.hero_banner_url} alt="" className="h-full w-full object-cover" />
        )}
      </div>
      <div className="px-4">
        <HeroLogo
          title={title}
          className="relative mx-auto -mt-12 h-24 w-24 rounded-full border-4 border-[var(--shop-bg)] bg-[var(--shop-card)] text-[var(--shop-primary)] shadow-[0_10px_24px_-10px_var(--shop-primary-glow)]"
        />
        <h1
          className={`mt-3 font-display font-black leading-tight text-[var(--shop-primary)] ${
            responsiveDesktop ? 'text-[1.75rem] md:text-4xl' : 'text-[1.75rem]'
          } line-clamp-2`}
        >
          <HeroTitle shop={shop} />
        </h1>
        {showSubtitle && (
          <p className="mx-auto mt-1 line-clamp-2 max-w-md text-sm font-semibold leading-relaxed text-[var(--shop-muted)]">
            <HeroSubtitle />
          </p>
        )}
        <ShopMeta shop={shop} showPrep className="mt-4" />
      </div>
    </header>
  );
}

/** Premium: to'liq kenglikdagi baland rasm va serif sarlavha. */
function PremiumHero({ shop, responsiveDesktop }: HeroProps) {
  const { theme } = useTheme();
  const { texts, branding } = theme;
  const title = texts.hero_title || shop.name;
  const showSubtitle = useShowSubtitle();
  const hasImage = Boolean(branding.hero_banner_url);
  return (
    <header>
      <div
        className={`relative flex flex-col items-center justify-end overflow-hidden px-6 pb-8 pt-10 text-center ${
          hasImage
            ? `text-white ${responsiveDesktop ? 'min-h-[380px] md:min-h-[440px]' : 'min-h-[360px]'}`
            : 'border-b border-[var(--shop-border)] bg-[var(--shop-card)]'
        }`}
      >
        {hasImage && (
          <>
            <img
              src={branding.hero_banner_url}
              alt=""
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/15" />
          </>
        )}
        <HeroLogo
          title={title}
          className={`relative h-16 w-16 rounded-full border ${
            hasImage
              ? 'border-white/50 bg-black/40'
              : 'border-[var(--shop-primary)] text-[var(--shop-primary)]'
          }`}
        />
        <h1
          className={`relative mt-4 font-display font-semibold leading-[1.15] ${
            responsiveDesktop ? 'text-[2.1rem] md:text-5xl' : 'text-[2.1rem]'
          } line-clamp-3`}
        >
          <HeroTitle shop={shop} />
        </h1>
        <span aria-hidden="true" className="relative mt-4 h-px w-12 bg-[var(--shop-primary)]" />
        {showSubtitle && (
          <p
            className={`relative mt-4 line-clamp-3 max-w-md text-sm leading-relaxed ${
              hasImage ? 'text-white/85' : 'text-[var(--shop-muted)]'
            }`}
          >
            <HeroSubtitle />
          </p>
        )}
      </div>
      <ShopMeta shop={shop} showPrep className="px-4 pt-3.5" />
    </header>
  );
}

/** Bozor: ixcham rangli sarlavha — mahsulotlar birinchi ekranda ko'rinadi. */
function BazaarHero({ shop, responsiveDesktop }: HeroProps) {
  const { theme } = useTheme();
  const { texts, branding } = theme;
  const title = texts.hero_title || shop.name;
  const showSubtitle = useShowSubtitle();
  return (
    <header>
      <div className="flex items-center gap-3 bg-[var(--shop-primary)] px-4 py-3.5 text-[var(--shop-on-primary)]">
        <HeroLogo
          title={title}
          className="h-12 w-12 rounded-[var(--shop-radius)] bg-[var(--shop-card)] text-[var(--shop-primary)]"
        />
        <div className="min-w-0 flex-1">
          <h1 className="line-clamp-2 font-display text-xl font-extrabold leading-tight">
            <HeroTitle shop={shop} />
          </h1>
          {showSubtitle && (
            <p className="mt-0.5 line-clamp-1 text-xs font-medium"><HeroSubtitle /></p>
          )}
        </div>
      </div>
      {branding.hero_banner_url && (
        <img
          src={branding.hero_banner_url}
          alt=""
          className={`w-full object-cover ${responsiveDesktop ? 'h-28 md:h-44' : 'h-28'}`}
        />
      )}
      <ShopMeta shop={shop} showPrep className="px-4 pt-2.5" />
    </header>
  );
}

export function AnnouncementSection({ text }: { text?: string }) {
  const editing = useEditing();
  if (!text && !editing) return null;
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
        <span className="flex-1 text-[12px] sm:text-[13px]">
          <EditableText
            value={text}
            target={shopText('announcement')}
            placeholder="E'lon matnini yozing"
            maxLength={240}
          />
        </span>
      </div>
    </div>
  );
}

