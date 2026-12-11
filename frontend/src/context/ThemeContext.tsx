import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { getColorScheme, isTelegram } from '@/sdk/telegram';
import type { BorderRadius, ThemeConfig } from '@/types';

const radiusMap: Record<BorderRadius, string> = {
  none: '0px',
  sm: '0.5rem',
  md: '0.75rem',
  lg: '1.125rem',
  xl: '1.5rem',
};

function parseHex(hex: string): [number, number, number] | null {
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

export function isLightHex(hex: string): boolean {
  const rgb = parseHex(hex);
  if (!rgb) return false;
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.45;
}

export type ShopCssVars = React.CSSProperties & {
  '--shop-primary'?: string;
  '--shop-on-primary'?: string;
  '--shop-primary-soft'?: string;
  '--shop-primary-glow'?: string;
  '--shop-bg'?: string;
  '--shop-card'?: string;
  '--shop-surface-2'?: string;
  '--shop-text'?: string;
  '--shop-muted'?: string;
  '--shop-border'?: string;
  '--shop-radius'?: string;
  colorScheme?: 'light' | 'dark';
};

function resolveEffectivePalette(theme: ThemeConfig) {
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
    targetDark =
      typeof window !== 'undefined' &&
      (isTelegram()
        ? getColorScheme() === 'dark'
        : Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches));
  }

  if (targetDark === true && bgIsLight) {
    bg = '#0B0F17';
    card = '#151B28';
    text = '#F8FAFC';
  } else if (targetDark === false && !bgIsLight) {
    bg = '#F8FAFC';
    card = '#FFFFFF';
    text = '#0F172A';
  }

  const lightBg = isLightHex(bg);
  const lightPrimary = isLightHex(t.primary_color);

  return {
    primary: t.primary_color,
    onPrimary: lightPrimary ? '#09090B' : '#FFFFFF',
    bg,
    card,
    text,
    lightBg,
  };
}

export function buildCssVars(theme: ThemeConfig): ShopCssVars {
  const p = resolveEffectivePalette(theme);
  return {
    '--shop-primary': p.primary,
    '--shop-on-primary': p.onPrimary,
    '--shop-primary-soft': `color-mix(in srgb, ${p.primary} 14%, transparent)`,
    '--shop-primary-glow': `color-mix(in srgb, ${p.primary} 28%, transparent)`,
    '--shop-bg': p.bg,
    '--shop-card': p.card,
    '--shop-surface-2': `color-mix(in srgb, ${p.text} ${p.lightBg ? '4%' : '6%'}, ${p.card})`,
    '--shop-text': p.text,
    '--shop-muted': `color-mix(in srgb, ${p.text} 60%, transparent)`,
    '--shop-border': `color-mix(in srgb, ${p.text} ${p.lightBg ? '10%' : '11%'}, transparent)`,
    '--shop-radius': radiusMap[theme.theme.border_radius] ?? '1.125rem',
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
  const cssVars = useMemo(() => buildCssVars(theme), [theme]);
  const isLight = cssVars.colorScheme === 'light';
  const value = useMemo(() => ({ theme, cssVars, isLight }), [theme, cssVars, isLight]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
