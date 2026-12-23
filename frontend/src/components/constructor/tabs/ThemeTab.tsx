import { useEffect, useState } from 'react';
import { ColorField, Field, SegmentedControl } from '@/components/constructor/controls';
import { CheckIcon } from '@/components/ui/icons';
import { isLightHex } from '@/context/ThemeContext';
import { ensureStyleFonts, getShopStyle, shopStyles, type ShopStyleDef } from '@/data/shopStyles';
import { getTemplateFor, shopTemplates, type ShopTemplate } from '@/data/shopTemplates';
import type { ShopStyle, ThemeConfig, ThemeMode } from '@/types';

const themePresets: {
  name: string;
  mode: ThemeMode;
  primary_color: string;
  background_color: string;
  card_color: string;
  text_color: string;
}[] = [
  { name: 'Rose Patisserie', mode: 'dark', primary_color: '#E11D48', background_color: '#0B0F17', card_color: '#151B28', text_color: '#F8FAFC' },
  { name: 'Xurmo Fresh', mode: 'light', primary_color: '#228B3B', background_color: '#F7FAF5', card_color: '#FFFFFF', text_color: '#112217' },
  { name: 'Ocean Light', mode: 'light', primary_color: '#0284C7', background_color: '#F1F5F9', card_color: '#FFFFFF', text_color: '#0F172A' },
  { name: 'Amber Espresso', mode: 'dark', primary_color: '#F59E0B', background_color: '#14110F', card_color: '#211C18', text_color: '#FAFAF9' },
  { name: 'Mint Fresh', mode: 'light', primary_color: '#059669', background_color: '#ECFDF5', card_color: '#FFFFFF', text_color: '#064E3B' },
  { name: 'Violet Velvet', mode: 'dark', primary_color: '#8B5CF6', background_color: '#131129', card_color: '#1E1B42', text_color: '#EDE9FE' },
  { name: 'Noir Studio', mode: 'dark', primary_color: '#FAFAFA', background_color: '#09090B', card_color: '#141418', text_color: '#FAFAFA' },
];

const colorPresets = [
  '#E11D48', '#F97316', '#F59E0B', '#10B981', '#06B6D4',
  '#0EA5E9', '#6366F1', '#8B5CF6', '#EC4899', '#FAFAFA',
];

/** Uslubning kichik sxemasi: hero va ikkita kartochka. */
function StyleThumb({ def }: { def: ShopStyleDef }) {
  const { primary_color: primary, background_color: bg, card_color: card, text_color: text } =
    def.theme;
  const line = (w: string, color = text, h = 3) => (
    <span className="block rounded-full" style={{ width: w, height: h, background: color }} />
  );
  const photo = `color-mix(in srgb, ${primary} 35%, ${card})`;

  const heroes: Record<ShopStyle, JSX.Element> = {
    classic: (
      <div className="m-1.5 flex h-9 items-end rounded p-1.5" style={{ background: primary }}>
        {line('55%', '#FFFFFF')}
      </div>
    ),
    minimal: (
      <div className="space-y-1 px-1.5 pb-1.5 pt-2">
        {line('70%', text, 5)}
        <div className="h-5 rounded-sm" style={{ background: photo }} />
      </div>
    ),
    sweet: (
      <div className="flex flex-col items-center pb-1.5">
        <div className="h-5 w-full rounded-b-xl" style={{ background: photo }} />
        <span
          className="-mt-2.5 mb-1 h-5 w-5 rounded-full border-2"
          style={{ background: card, borderColor: bg }}
        />
        {line('50%', primary, 4)}
      </div>
    ),
    premium: (
      <div
        className="mb-1.5 flex h-11 flex-col items-center justify-end gap-1 pb-1.5"
        style={{ background: `linear-gradient(${photo}, ${bg})` }}
      >
        {line('55%')}
        {line('15%', primary, 1)}
      </div>
    ),
    bazaar: (
      <div className="mb-1.5 flex h-5 items-center gap-1 px-1.5" style={{ background: primary }}>
        <span className="h-3 w-3 rounded-sm" style={{ background: card }} />
        {line('45%', '#FFFFFF')}
      </div>
    ),
  };
  const photoHeight = def.id === 'premium' ? 30 : def.id === 'classic' ? 18 : 24;
  const boxed = def.id !== 'minimal' && def.id !== 'premium';

  return (
    <div aria-hidden="true" className="h-[104px] overflow-hidden" style={{ background: bg }}>
      {heroes[def.id]}
      <div className="grid grid-cols-2 gap-1.5 px-1.5">
        {[0, 1].map((i) => (
          <div
            key={i}
            className={`overflow-hidden ${def.id === 'sweet' ? 'rounded-lg' : 'rounded-sm'}`}
            style={{ background: boxed ? card : 'transparent' }}
          >
            <div style={{ height: photoHeight, background: photo }} />
            <div
              className={`space-y-1 p-1 ${def.id === 'sweet' ? 'flex flex-col items-center' : ''}`}
            >
              {line('70%')}
              {def.id === 'sweet' || def.id === 'bazaar'
                ? line('100%', primary, 6)
                : line('40%', primary)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function TemplatePicker({
  categoryType,
  applied,
  onApply,
  onUndo,
}: {
  categoryType: string;
  applied: string | null;
  onApply: (template: ShopTemplate) => void;
  onUndo: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const own = getTemplateFor(categoryType);
  const appliedTemplate = shopTemplates.find((t) => t.categoryType === applied);

  return (
    <section
      aria-label="Soha shabloni"
      className="space-y-3 rounded-xl border border-[#2AA3AD]/50 bg-[#1A6B72]/15 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <div className="text-sm font-bold text-zinc-100">
            {appliedTemplate ? `"${appliedTemplate.name}" qo'yildi` : `"${own.name}" shabloni`}
          </div>
          <p className="mt-0.5 text-xs leading-relaxed text-zinc-300">
            {appliedTemplate
              ? "Endi \"Bloklar\" bo'limida rasm va matnlarni to'ldiring, so'ng saqlang."
              : "Sohangizga mos uslub va bloklarni birdan qo'yadi. Yozgan matnlaringiz saqlanadi."}
          </p>
        </div>
        {appliedTemplate ? (
          <button
            type="button"
            onClick={onUndo}
            className="min-h-[44px] rounded-xl border border-white/20 px-4 text-xs font-bold text-zinc-100 transition hover:bg-white/5"
          >
            Shablonni bekor qilish
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onApply(own)}
            className="min-h-[44px] rounded-xl bg-[#1A6B72] px-4 text-xs font-bold text-white transition hover:brightness-110"
          >
            Shablonni qo&apos;yish
          </button>
        )}
      </div>
      <button
        type="button"
        aria-expanded={showAll}
        onClick={() => setShowAll((v) => !v)}
        className="min-h-[36px] text-xs font-semibold text-zinc-200 underline underline-offset-4"
      >
        {showAll ? 'Yopish' : 'Boshqa soha shablonlari'}
      </button>
      {showAll && (
        <div className="grid grid-cols-2 gap-2">
          {shopTemplates.map((t) => (
            <button
              key={t.categoryType}
              type="button"
              aria-pressed={t.categoryType === applied}
              onClick={() => onApply(t)}
              className={`flex min-h-[52px] items-center gap-2.5 rounded-xl border bg-zinc-950/60 px-3 py-2 text-left transition ${
                t.categoryType === applied
                  ? 'border-[#2AA3AD] ring-2 ring-[#2AA3AD]/30'
                  : 'border-white/10 hover:border-white/30'
              }`}
            >
              <span
                aria-hidden="true"
                className="h-4 w-4 shrink-0 rounded-full"
                style={{
                  background: t.theme?.primary_color ?? getShopStyle(t.style).theme.primary_color,
                }}
              />
              <span className="min-w-0">
                <span className="block text-xs font-bold leading-snug text-zinc-100">{t.name}</span>
                <span className="block text-xs text-zinc-400">{getShopStyle(t.style).name}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

export interface ThemeTabProps {
  theme: ThemeConfig;
  categoryType: string;
  /** Hozirgina qo'llangan va hali tahrirlanmagan shablon sohasi. */
  appliedTemplate: string | null;
  onApplyTemplate: (template: ShopTemplate) => void;
  onUndoTemplate: () => void;
  patchTheme: (p: Partial<ThemeConfig['theme']>) => void;
  /** Uslub va shablonlar Tahrirxona funksiyasi bilan birga ochiladi. */
  stylesEnabled: boolean;
}

export function ThemeTab({
  theme,
  categoryType,
  appliedTemplate,
  onApplyTemplate,
  onUndoTemplate,
  patchTheme,
  stylesEnabled,
}: ThemeTabProps) {
  const patch = { theme: patchTheme };
  const currentStyle = theme.theme.style;
  /** Uslub almashtirishdan oldingi ko'rinish — sotuvchi o'z ranglarini yo'qotmasligi uchun. */
  const [previousLook, setPreviousLook] = useState<ThemeConfig['theme'] | null>(null);

  useEffect(() => {
    if (stylesEnabled) shopStyles.forEach(ensureStyleFonts);
  }, [stylesEnabled]);

  const applyStyle = (def: ShopStyleDef) => {
    if (def.id === currentStyle) return;
    setPreviousLook((prev) => prev ?? theme.theme);
    patchTheme({ ...def.theme, style: def.id });
  };

  const handleModeChange = (mode: ThemeMode) => {
    const bgIsLight = isLightHex(theme.theme.background_color);
    if (mode === 'light' && !bgIsLight) {
      patchTheme({
        mode,
        background_color: '#F8FAFC',
        card_color: '#FFFFFF',
        text_color: '#0F172A',
      });
    } else if (mode === 'dark' && bgIsLight) {
      patchTheme({
        mode,
        background_color: '#0B0F17',
        card_color: '#151B28',
        text_color: '#F8FAFC',
      });
    } else {
      patchTheme({ mode });
    }
  };

  const handleBackgroundColorChange = (background_color: string) => {
    if (theme.theme.mode !== 'auto' && /^#[0-9A-Fa-f]{6}$/.test(background_color)) {
      patchTheme({
        background_color,
        mode: isLightHex(background_color) ? 'light' : 'dark',
      });
    } else {
      patchTheme({ background_color });
    }
  };

  return (
    <>
                {stylesEnabled && (
                  <>
                    <TemplatePicker
                      categoryType={categoryType}
                      applied={appliedTemplate}
                      onApply={onApplyTemplate}
                      onUndo={onUndoTemplate}
                    />

                    <div role="group" aria-label="Vitrina uslubi">
                      <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-zinc-300">
                        Vitrina uslubi
                      </div>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                        {shopStyles.map((def) => {
                          const isActive = def.id === currentStyle;
                          return (
                            <button
                              key={def.id}
                              type="button"
                              aria-pressed={isActive}
                              onClick={() => applyStyle(def)}
                              className={`relative overflow-hidden rounded-xl border bg-zinc-950 text-left transition ${
                                isActive
                                  ? 'border-indigo-400 ring-2 ring-indigo-500/30'
                                  : 'border-white/10 hover:border-white/25'
                              }`}
                            >
                              <StyleThumb def={def} />
                              <div className="px-3 py-2">
                                <div
                                  className="truncate text-sm font-bold text-zinc-100"
                                  style={{ fontFamily: def.fonts?.display ?? 'var(--font-display)' }}
                                >
                                  {def.name}
                                </div>
                                <div className="truncate text-xs text-zinc-400">{def.hint}</div>
                              </div>
                              {isActive && (
                                <span className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-indigo-500 text-[10px] text-white ring-2 ring-white">
                                  <CheckIcon />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                        Uslub shrift, sarlavha, kartochka va ranglarni birga almashtiradi. Ranglarni keyin
                        pastda o'zingizga moslang.
                      </p>
                      {previousLook && (
                        <button
                          type="button"
                          onClick={() => {
                            patchTheme(previousLook);
                            setPreviousLook(null);
                          }}
                          className="mt-2 min-h-[40px] rounded-lg border border-white/10 px-3 text-xs font-semibold text-zinc-200 transition hover:bg-white/5"
                        >
                          Avvalgi ko'rinishga qaytarish
                        </button>
                      )}
                    </div>
                  </>
                )}

                <Field label="Rang palitrasi">
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {themePresets.map((p) => {
                      const isActive =
                        theme.theme.primary_color.toUpperCase() === p.primary_color.toUpperCase() &&
                        theme.theme.background_color.toUpperCase() === p.background_color.toUpperCase();
                      return (
                        <button
                          key={p.name}
                          type="button"
                          onClick={() =>
                            patch.theme({
                              mode: p.mode,
                              primary_color: p.primary_color,
                              background_color: p.background_color,
                              card_color: p.card_color,
                              text_color: p.text_color,
                            })
                          }
                          className={`relative overflow-hidden rounded-xl border p-3 text-left transition ${
                            isActive
                              ? 'border-indigo-400 ring-2 ring-indigo-500/30'
                              : 'border-white/10 hover:border-white/25'
                          }`}
                          style={{ background: p.background_color }}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="h-3.5 w-3.5 rounded-full ring-1 ring-black/20"
                                style={{ background: p.primary_color }}
                              />
                              <span
                                className="h-3.5 w-3.5 rounded-full ring-1 ring-black/20"
                                style={{ background: p.card_color }}
                              />
                            </div>
                            {isActive && (
                              <span className="grid h-4 w-4 place-items-center rounded-full bg-indigo-500 text-[9px] text-white">
                                <CheckIcon />
                              </span>
                            )}
                          </div>
                          <div
                            className="mt-2 truncate text-xs font-bold"
                            style={{ color: p.text_color }}
                          >
                            {p.name}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <SegmentedControl
                    label="Rejim"
                    value={theme.theme.mode}
                    options={[
                      { value: 'light', label: "Yorug'" },
                      { value: 'dark', label: 'Tungi' },
                      { value: 'auto', label: 'Avto' },
                    ]}
                    onChange={handleModeChange}
                  />

                  <SegmentedControl
                    label="Mahsulotlar ko'rinishi"
                    value={theme.theme.layout}
                    options={[
                      { value: 'grid_2', label: '2 ustun' },
                      { value: 'list_1', label: "Ro'yxat" },
                      { value: 'banner', label: 'Katta' },
                    ]}
                    onChange={(layout) => patch.theme({ layout })}
                  />
                </div>

                <ColorField
                  label="Asosiy urg'u rangi"
                  value={theme.theme.primary_color}
                  onChange={(primary_color) => patch.theme({ primary_color })}
                  presets={colorPresets}
                />

                <div className="grid gap-4 sm:grid-cols-3">
                  <ColorField
                    label="Fon"
                    value={theme.theme.background_color}
                    onChange={handleBackgroundColorChange}
                  />
                  <ColorField
                    label="Karta foni"
                    value={theme.theme.card_color}
                    onChange={(card_color) => patch.theme({ card_color })}
                  />
                  <ColorField
                    label="Matn"
                    value={theme.theme.text_color}
                    onChange={(text_color) => patch.theme({ text_color })}
                  />
                </div>

                <SegmentedControl
                  label="Burchak yumaloqligi"
                  value={theme.theme.border_radius}
                  options={[
                    { value: 'none', label: "Yo'q" },
                    { value: 'sm', label: 'Kichik' },
                    { value: 'md', label: "O'rta" },
                    { value: 'lg', label: 'Katta' },
                    { value: 'xl', label: 'XL' },
                  ]}
                  onChange={(border_radius) => patch.theme({ border_radius })}
                />
    </>
  );
}
