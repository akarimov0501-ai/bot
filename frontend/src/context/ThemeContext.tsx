import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getColorScheme, getWebApp, isTelegram } from '@/sdk/telegram';
import { ensureStyleFonts, getShopStyle } from '@/data/shopStyles';
import type { BorderRadius, ThemeConfig } from '@/types';

const radiusMap: Record<BorderRadius, string> = {
  none: '0px',
  sm: '0.5rem',
  md: '0.75rem',
  lg: '1.125rem',
  xl: '1.5rem',
};

type Rgb = [number, number, number];

function parseHex(hex: string): Rgb | null {
  const clean = hex.trim().replace('#', '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

function toHex([r, g, b]: Rgb): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixRgb(a: Rgb, b: Rgb, weightA: number): Rgb {
  const w = Math.max(0, Math.min(1, weightA));
  return [
    a[0] * w + b[0] * (1 - w),
    a[1] * w + b[1] * (1 - w),
    a[2] * w + b[2] * (1 - w),
  ];
}

function rgbaFromHex(hex: string, alpha: number, fallback = 'rgba(16, 37, 66, 0.14)'): string {
  const rgb = parseHex(hex);
  if (!rgb) return fallback;
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

export function relativeLuminance(hex: string): number {
  const rgb = parseHex(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * WCAG 2.1 bo'yicha yorug' rang chegarasi (~0.179).
 * #FFFFFF va #09090B bilan kontrastni solishtirib aniq qaror beradi.
 */
export function isLightHex(hex: string): boolean {
  return contrastRatio(hex, '#09090B') >= contrastRatio(hex, '#FFFFFF');
}

function pickAccessibleOnColor(bgHex: string): string {
  return contrastRatio(bgHex, '#09090B') >= contrastRatio(bgHex, '#FFFFFF')
    ? '#09090B'
    : '#FFFFFF';
}

/**
 * Muted matn rangi card fonida kamida 4.5:1 WCAG AA kontrastni saqlashi uchun
 * text va card rangini mos nisbatda aralashtiradi.
 */
function computeAccessibleMuted(textHex: string, cardHex: string): string {
  const textRgb = parseHex(textHex);
  const cardRgb = parseHex(cardHex);
  if (!textRgb || !cardRgb) return textHex;

  for (const weight of [0.68, 0.75, 0.82, 0.9, 1]) {
    const candidate = toHex(mixRgb(textRgb, cardRgb, weight));
    if (contrastRatio(candidate, cardHex) >= 4.5) {
      return candidate;
    }
  }
  return textHex;
}

/**
 * Asosiy rangdagi matn (narx, havola) uchun rang. Sotuvchi och rang tanlasa, o'qiladigan
 * bo'lguncha matn rangiga yaqinlashtiriladi; tugma foni esa tanlangan rangda qoladi.
 */
function computePrimaryText(
  primary: string,
  text: string,
  surfaces: string[],
  softAlpha: number,
): string {
  const primaryRgb = parseHex(primary);
  const textRgb = parseHex(text);
  if (!primaryRgb || !textRgb) return primary;

  const backgrounds = surfaces.flatMap((hex) => {
    const rgb = parseHex(hex);
    return rgb ? [hex, toHex(mixRgb(primaryRgb, rgb, softAlpha))] : [];
  });
  for (let step = 20; step > 0; step -= 1) {
    const candidate = toHex(mixRgb(primaryRgb, textRgb, step / 20));
    if (backgrounds.every((bg) => contrastRatio(candidate, bg) >= 4.5)) return candidate;
  }
  return text;
}

function computeSurface2(textHex: string, cardHex: string, lightBg: boolean): string {
  const textRgb = parseHex(textHex);
  const cardRgb = parseHex(cardHex);
  if (!textRgb || !cardRgb) return cardHex;
  return toHex(mixRgb(textRgb, cardRgb, lightBg ? 0.05 : 0.08));
}

export type ShopCssVars = React.CSSProperties & {
  '--shop-primary'?: string;
  '--shop-on-primary'?: string;
  '--shop-primary-text'?: string;
  '--shop-primary-soft'?: string;
  '--shop-primary-glow'?: string;
  '--shop-bg'?: string;
  '--shop-card'?: string;
  '--shop-surface-2'?: string;
  '--shop-text'?: string;
  '--shop-muted'?: string;
  '--shop-border'?: string;
  '--shop-danger'?: string;
  '--shop-danger-soft'?: string;
  '--shop-success'?: string;
  '--shop-success-soft'?: string;
  '--shop-warning'?: string;
  '--shop-warning-soft'?: string;
  '--shop-radius'?: string;
  '--shop-font-heading'?: string;
  '--font-display'?: string;
  '--font-body'?: string;
  colorScheme?: 'light' | 'dark';
};

function readSystemPrefersDark(): boolean {
  if (typeof window === 'undefined') return false;
  if (isTelegram()) return getColorScheme() === 'dark';
  return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
}

function resolveEffectivePalette(theme: ThemeConfig, systemDark: boolean) {
  const t = theme.theme;
  let bg = t.background_color;
  let card = t.card_color;
  let text = t.text_color;

  const bgIsLight = isLightHex(bg);
  let targetDark: boolean | null = null;

  if (t.mode === 'light') {
    targetDark = false;
  } else if (t.mode === 'dark') {
    targetDark = true;
  } else if (t.mode === 'auto') {
    targetDark = systemDark;
  }

  if (targetDark === true && bgIsLight) {
    bg = '#0E1C2F';
    card = '#162942';
    text = '#EEF2F5';
  } else if (targetDark === false && !bgIsLight) {
    bg = '#EEF2F5';
    card = '#FFFFFF';
    text = '#102542';
  }

  const lightBg = isLightHex(bg);

  return {
    primary: t.primary_color,
    onPrimary: pickAccessibleOnColor(t.primary_color),
    bg,
    card,
    text,
    lightBg,
  };
}

export function buildCssVars(theme: ThemeConfig, systemDark = readSystemPrefersDark()): ShopCssVars {
  const p = resolveEffectivePalette(theme, systemDark);
  const fonts = getShopStyle(theme.theme.style).fonts;
  const softAlpha = p.lightBg ? 0.12 : 0.18;
  return {
    '--shop-primary': p.primary,
    '--shop-on-primary': p.onPrimary,
    '--shop-primary-text': computePrimaryText(p.primary, p.text, [p.card, p.bg], softAlpha),
    '--shop-primary-soft': rgbaFromHex(p.primary, softAlpha),
    '--shop-primary-glow': rgbaFromHex(p.primary, 0.28),
    '--shop-bg': p.bg,
    '--shop-card': p.card,
    '--shop-surface-2': computeSurface2(p.text, p.card, p.lightBg),
    '--shop-text': p.text,
    '--shop-muted': computeAccessibleMuted(p.text, p.card),
    '--shop-border': rgbaFromHex(p.text, p.lightBg ? 0.12 : 0.14),
    '--shop-danger': p.lightBg ? '#B42318' : '#FDA4AF',
    '--shop-danger-soft': p.lightBg ? 'rgba(180, 35, 24, 0.10)' : 'rgba(244, 63, 94, 0.16)',
    '--shop-success': p.lightBg ? '#157F4A' : '#6EE7B7',
    '--shop-success-soft': p.lightBg ? 'rgba(21, 127, 74, 0.12)' : 'rgba(16, 185, 129, 0.16)',
    '--shop-warning': p.lightBg ? '#9A5B13' : '#FCD34D',
    '--shop-warning-soft': p.lightBg ? 'rgba(201, 138, 44, 0.16)' : 'rgba(245, 158, 11, 0.18)',
    '--shop-radius': radiusMap[theme.theme.border_radius] ?? '1.125rem',
    ...(fonts && {
      '--font-display': fonts.display,
      '--font-body': fonts.body,
      '--shop-font-heading': fonts.display,
      fontFamily: fonts.body,
      fontVariantNumeric: 'lining-nums',
    }),
    colorScheme: p.lightBg ? 'light' : 'dark',
  };
}

interface ThemeContextValue {
  theme: ThemeConfig;
  cssVars: ShopCssVars;
  isLight: boolean;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({
  theme,
  children,
}: {
  theme: ThemeConfig;
  children: ReactNode;
}) {
  const [systemDark, setSystemDark] = useState<boolean>(readSystemPrefersDark);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const handleMediaChange = () => setSystemDark(readSystemPrefersDark());
    mq?.addEventListener?.('change', handleMediaChange);

    const wa = getWebApp() as
      | (ReturnType<typeof getWebApp> & {
          onEvent?: (event: string, cb: () => void) => void;
          offEvent?: (event: string, cb: () => void) => void;
        })
      | undefined;
    wa?.onEvent?.('themeChanged', handleMediaChange);

    return () => {
      mq?.removeEventListener?.('change', handleMediaChange);
      wa?.offEvent?.('themeChanged', handleMediaChange);
    };
  }, []);

  const styleId = theme.theme.style;
  useEffect(() => ensureStyleFonts(getShopStyle(styleId)), [styleId]);

  const cssVars = useMemo(() => buildCssVars(theme, systemDark), [theme, systemDark]);
  const isLight = cssVars.colorScheme === 'light';
  const value = useMemo(() => ({ theme, cssVars, isLight }), [theme, cssVars, isLight]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
