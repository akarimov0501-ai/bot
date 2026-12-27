import { useState } from 'react';
import type { Shop } from '@/types';
import { useTheme } from '@/context/ThemeContext';
import { haptic } from '@/sdk/telegram';
import { formatWorkHours } from '@/utils/workHours';
import { EditableText, shopText, useEditing } from '../editing';
import {
  CardIcon,
  ChevronDownIcon,
  ClockIcon,
  HelpCircleIcon,
  InfoIcon,
  MapPinIcon,
  PhoneIcon,
  ShieldCheckIcon,
  StoreIcon,
  TagIcon,
  TruckIcon,
} from '@/components/ui/icons';

function normalizeExternalLink(raw: string | undefined, kind: 'telegram' | 'instagram'): string | null {
  const val = raw?.trim();
  if (!val) return null;
  if (/^https?:\/\//i.test(val)) return val;
  const handle = val.replace(/^@/, '').replace(/\/+$/, '');
  if (!handle) return null;
  return kind === 'telegram' ? `https://t.me/${handle}` : `https://instagram.com/${handle}`;
}

function formatWorkDays(days?: number[]): string {
  if (!days || days.length === 0 || days.length === 7) return 'Har kuni';
  const labels: Record<number, string> = {
    1: 'Dush',
    2: 'Sesh',
    3: 'Chor',
    4: 'Pay',
    5: 'Jum',
    6: 'Shan',
    7: 'Yak',
  };
  const sorted = [...new Set(days)].filter((d) => labels[d]).sort((a, b) => a - b);
  if (sorted.length === 0) return 'Har kuni';
  if (sorted.length === 1) return labels[sorted[0]];
  const isContiguous = sorted.every((d, idx) => idx === 0 || d === sorted[idx - 1] + 1);
  if (isContiguous) {
    return `${labels[sorted[0]]}–${labels[sorted[sorted.length - 1]]}`;
  }
  return sorted.map((d) => labels[d]).join(', ');
}

export function InfoSection({
  shop,
  responsiveDesktop,
}: {
  shop: Shop;
  responsiveDesktop: boolean;
}) {
  const { theme } = useTheme();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const locationText =
    shop.region === shop.district
      ? shop.region
      : `${shop.region}, ${shop.district}`;

  const addressText = theme.texts.footer_note?.trim() || locationText;

  const workHoursText = shop.work_hours_json?.enabled
    ? formatWorkHours(shop.work_hours_json)
    : 'Har kuni onlayn';

  const workDaysText = shop.work_hours_json?.enabled
    ? formatWorkDays(shop.work_hours_json.days)
    : 'Buyurtmalar 24/7 qabul qilinadi';

  const paymentMethods: string[] = [];
  if (shop.payment_cash_enabled) paymentMethods.push('Naqd pul');
  if (shop.payment_card_enabled) paymentMethods.push('Karta orqali');
  const paymentSummary =
    paymentMethods.length > 0 ? paymentMethods.join(' · ') : 'Kelishuv asosida';

  const prepSummary =
    shop.min_prep_hours != null && shop.min_prep_hours > 0
      ? `Kamida ${shop.min_prep_hours} soat oldin`
      : 'Tezkor yetkazish va olib ketish';

  const defaultAbout = `${shop.name} — ${shop.district} hududida sifatli ${shop.category_type.toLowerCase()} mahsulotlarini qulay narxlarda taqdim etuvchi rasmiy onlayn do‘kon.`;

  const defaultFaqs = [
    {
      q: 'Buyurtmani qanday rasmiylashtiraman?',
      a: "Kerakli mahsulotlarni savatga qo'shing, pastdagi savat tugmasini bosing va aloqa ma'lumotlaringiz hamda yetkazib berish usulini kiriting.",
    },
    {
      q: "To'lovni qanday amalga oshirish mumkin?",
      a:
        shop.payment_cash_enabled && shop.payment_card_enabled
          ? "Buyurtma uchun naqd pul (yetkazib berilganda yoki olib ketishda) hamda plastik karta orqali to'lov qilishingiz mumkin."
          : shop.payment_card_enabled
            ? "To'lov plastik karta orqali qabul qilinadi. Buyurtma vaqtida karta raqami ko'rsatiladi."
            : "To'lov naqd pul ko'rinishida yetkazib berilganda yoki do'kondan olib ketishda amalga oshiriladi.",
    },
    {
      q: 'Yetkazib berish qancha vaqt oladi?',
      a:
        shop.min_prep_hours != null && shop.min_prep_hours > 0
          ? `Buyurtmalar kamida ${shop.min_prep_hours} soat oldin qabul qilinadi. ${shop.district} bo'ylab kuryer orqali yetkazish yoki do'kondan olib ketish mavjud.`
          : `${shop.district} hududi bo'ylab kuryer orqali tezkor yetkazib berish yoki do'kondan o'zingiz olib ketish imkoniyati mavjud.`,
    },
    {
      q: 'Buyurtma holatini qayerdan bilaman?',
      a: "Buyurtma tasdiqlangandan so'ng har bir bosqich (qabul qilindi, tayyorlanmoqda, yo'lda) haqida Telegram orqali xabarnoma yuboriladi.",
    },
  ];

  const customFaqs = (theme.texts.faqs ?? []).filter((f) => f.q?.trim() && f.a?.trim());
  const faqs = customFaqs.length > 0 ? customFaqs : defaultFaqs;

  const steps = [
    {
      num: '01',
      title: 'Mahsulot tanlang',
      desc: "Katalogdan kerakli mahsulotlarni savatga qo'shing",
    },
    {
      num: '02',
      title: "Ma'lumotlarni kiriting",
      desc: "Yetkazib berish yoki olib ketish va to'lov turini tanlang",
    },
    {
      num: '03',
      title: 'Tezkor tasdiqlash',
      desc: 'Buyurtmangiz qabul qilinadi va Telegram orqali xabar beriladi',
    },
  ];

  return (
    <section aria-labelledby="store-info-heading" className="space-y-4 px-4 pt-7">
      {/* Ma'lumotnoma karta */}
      <div className="rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-4 shadow-sm sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[var(--shop-primary-soft)] text-[var(--shop-primary-text)]">
              <InfoIcon className="text-base" />
            </span>
            <div>
              <h2
                id="store-info-heading"
                className="shop-heading text-base font-extrabold tracking-tight leading-tight"
              >
                Ma'lumotnoma
              </h2>
              <p className="text-[11px] text-[var(--shop-muted)]">
                Do'kon haqida asosiy ma'lumotlar
              </p>
            </div>
          </div>
          <span className="shrink-0 rounded-full border border-[var(--shop-border)] bg-[var(--shop-surface-2)] px-2.5 py-1 text-[11px] font-semibold text-[var(--shop-muted)]">
            {shop.category_type}
          </span>
        </div>

        <p className="mt-3 whitespace-pre-line text-xs leading-relaxed text-[var(--shop-muted)] sm:text-[13px]">
          <EditableText
            value={theme.texts.about_text}
            target={shopText('about_text')}
            fallback={defaultAbout}
            maxLength={1000}
            multiline
          />
        </p>

        <div
          className={`mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 ${
            responsiveDesktop ? 'md:grid-cols-2' : ''
          }`}
        >
          <div className="flex items-start gap-2.5 rounded-[calc(var(--shop-radius)*0.75)] border border-[var(--shop-border)] bg-[var(--shop-surface-2)]/65 p-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--shop-card)] text-[var(--shop-primary-text)] shadow-xs">
              <ClockIcon className="text-sm" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[var(--shop-muted)]">Ish vaqti</p>
              <p className="mt-0.5 text-xs font-bold tabular-nums text-[var(--shop-text)]">
                {workHoursText}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--shop-muted)]">{workDaysText}</p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-[calc(var(--shop-radius)*0.75)] border border-[var(--shop-border)] bg-[var(--shop-surface-2)]/65 p-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--shop-card)] text-[var(--shop-primary-text)] shadow-xs">
              <TruckIcon className="text-sm" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[var(--shop-muted)]">Yetkazib berish</p>
              <p className="mt-0.5 text-xs font-bold text-[var(--shop-text)]">
                Kuryer va olib ketish
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--shop-muted)]">{prepSummary}</p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-[calc(var(--shop-radius)*0.75)] border border-[var(--shop-border)] bg-[var(--shop-surface-2)]/65 p-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--shop-card)] text-[var(--shop-primary-text)] shadow-xs">
              <CardIcon className="text-sm" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[var(--shop-muted)]">To'lov usullari</p>
              <p className="mt-0.5 text-xs font-bold text-[var(--shop-text)]">{paymentSummary}</p>
              <p className="mt-0.5 text-[11px] text-[var(--shop-muted)]">
                Xavfsiz va qulay hisob-kitob
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-[calc(var(--shop-radius)*0.75)] border border-[var(--shop-border)] bg-[var(--shop-surface-2)]/65 p-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--shop-card)] text-[var(--shop-primary-text)] shadow-xs">
              <MapPinIcon className="text-sm" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[var(--shop-muted)]">Manzil</p>
              <p className="mt-0.5 line-clamp-2 text-xs font-bold text-[var(--shop-text)]">
                {addressText}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--shop-muted)]">{locationText}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Qanday buyurtma beriladi */}
      <div className="rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-4 shadow-sm sm:p-5">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[var(--shop-primary-soft)] text-[var(--shop-primary-text)]">
            <ShieldCheckIcon className="text-base" />
          </span>
          <div>
            <h3 className="shop-heading text-sm font-extrabold tracking-tight sm:text-base">
              Qanday buyurtma beriladi?
            </h3>
            <p className="text-[11px] text-[var(--shop-muted)]">
              3 ta oddiy qadamda tezkor xarid
            </p>
          </div>
        </div>

        <ol
          className={`mt-3.5 grid grid-cols-1 gap-2.5 ${
            responsiveDesktop ? 'md:grid-cols-3' : ''
          }`}
        >
          {steps.map((step) => (
            <li
              key={step.num}
              className="flex items-start gap-3 rounded-[calc(var(--shop-radius)*0.75)] border border-[var(--shop-border)] bg-[var(--shop-surface-2)]/55 p-3"
            >
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--shop-primary)] text-[11px] font-extrabold tabular-nums text-[var(--shop-on-primary)]">
                {step.num}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--shop-text)]">{step.title}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--shop-muted)]">
                  {step.desc}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      {/* Ko'p so'raladigan savollar */}
      <div className="rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-4 shadow-sm sm:p-5">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[var(--shop-primary-soft)] text-[var(--shop-primary-text)]">
            <HelpCircleIcon className="text-base" />
          </span>
          <div>
            <h3 className="shop-heading text-sm font-extrabold tracking-tight sm:text-base">
              Ko'p so'raladigan savollar
            </h3>
            <p className="text-[11px] text-[var(--shop-muted)]">
              Xaridorlar uchun foydali javoblar
            </p>
          </div>
        </div>

        <div className="mt-3 divide-y divide-[var(--shop-border)]">
          {faqs.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={`${idx}-${item.q}`} className="py-1 first:pt-0 last:pb-0">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => {
                    setOpenFaq(isOpen ? null : idx);
                    haptic('impact');
                  }}
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 py-2 text-left text-xs font-bold text-[var(--shop-text)] transition hover:text-[var(--shop-primary-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--shop-primary-soft)] sm:text-[13px]"
                >
                  <span>{item.q}</span>
                  <ChevronDownIcon
                    className={`shrink-0 text-sm text-[var(--shop-muted)] transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[var(--shop-primary-text)]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="pb-2.5 pr-6 text-xs leading-relaxed text-[var(--shop-muted)]">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function FooterSection({
  shop,
  note,
}: {
  shop: Shop;
  note?: string;
}) {
  const { theme } = useTheme();
  const editing = useEditing();
  const locationText =
    shop.region === shop.district
      ? shop.region
      : `${shop.region} · ${shop.district}`;
  const phone = theme.texts.contact_phone?.trim();
  const tgLink = normalizeExternalLink(theme.texts.telegram_url, 'telegram');
  const igLink = normalizeExternalLink(theme.texts.instagram_url, 'instagram');
  const year = new Date().getFullYear();

  return (
    <footer className="px-4 pt-6 pb-2">
      <div className="rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-5 text-center shadow-sm">
        <div className="mx-auto grid h-12 w-12 place-items-center overflow-hidden rounded-2xl border border-[var(--shop-border)] bg-[var(--shop-surface-2)] shadow-sm">
          {theme.branding.logo_url ? (
            <img
              src={theme.branding.logo_url}
              alt={shop.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <StoreIcon className="text-xl text-[var(--shop-primary-text)]" />
          )}
        </div>
        <p className="shop-heading mt-3 text-sm font-extrabold tracking-tight">{shop.name}</p>
        {(note || editing) && (
          <p className="mt-1.5 flex items-center justify-center gap-1.5 text-xs text-[var(--shop-muted)]">
            <MapPinIcon className="shrink-0 text-[var(--shop-primary-text)]" />
            <span>
              <EditableText
                value={note}
                target={shopText('footer_note')}
                placeholder="Manzilingizni yozing"
                maxLength={240}
              />
            </span>
          </p>
        )}
        <p className="mt-1 text-[11px] text-[var(--shop-muted)] opacity-80">
          {locationText}
        </p>
        {(phone || tgLink || igLink) && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {phone && (
              <a
                href={`tel:${phone.replace(/[^+\d]/g, '')}`}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[var(--shop-border)] bg-[var(--shop-surface-2)] px-3 py-1.5 text-[11px] font-semibold text-[var(--shop-text)] transition hover:border-[var(--shop-primary)]"
              >
                <PhoneIcon className="text-xs text-[var(--shop-primary-text)]" />
                {phone}
              </a>
            )}
            {tgLink && (
              <a
                href={tgLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[var(--shop-border)] bg-[var(--shop-surface-2)] px-3 py-1.5 text-[11px] font-semibold text-[var(--shop-text)] transition hover:border-[var(--shop-primary)]"
              >
                Telegram
              </a>
            )}
            {igLink && (
              <a
                href={igLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[var(--shop-border)] bg-[var(--shop-surface-2)] px-3 py-1.5 text-[11px] font-semibold text-[var(--shop-text)] transition hover:border-[var(--shop-primary)]"
              >
                Instagram
              </a>
            )}
          </div>
        )}
        <p className="mt-4 border-t border-[var(--shop-border)] pt-3 text-[11px] text-[var(--shop-muted)] opacity-75">
          © {year} {shop.name} · Onlayn do'kon
        </p>
      </div>
    </footer>
  );
}
