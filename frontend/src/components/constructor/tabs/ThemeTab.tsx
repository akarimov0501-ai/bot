import { ColorField, Field, SegmentedControl } from '@/components/constructor/controls';
import { CheckIcon } from '@/components/ui/icons';
import type { ThemeConfig, ThemeMode } from '@/types';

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

export interface ThemeTabProps {
  theme: ThemeConfig;
  patchTheme: (p: Partial<ThemeConfig['theme']>) => void;
  onModeChange: (mode: ThemeMode) => void;
  onBackgroundColorChange: (bg: string) => void;
}

export function ThemeTab({
  theme,
  patchTheme,
  onModeChange,
  onBackgroundColorChange,
}: ThemeTabProps) {
  const patch = { theme: patchTheme };
  const handleModeChange = onModeChange;
  const handleBackgroundColorChange = onBackgroundColorChange;
  return (
    <>
                <Field label="Tayyor uslublar">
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
