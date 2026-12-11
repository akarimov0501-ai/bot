import { Field, ImageUpload, TextField } from '@/components/constructor/controls';
import { ChevronDownIcon, ChevronUpIcon, PlusIcon, XIcon } from '@/components/ui/icons';
import type { Category, PromoBanner, ThemeConfig } from '@/types';

const MAX_PROMOS = 5;

export interface BrandingTabProps {
  theme: ThemeConfig;
  categories: Category[];
  patchBranding: (p: Partial<ThemeConfig['branding']>) => void;
  addPromo: () => void;
  patchPromo: (id: number, p: Partial<PromoBanner>) => void;
  movePromo: (idx: number, dir: -1 | 1) => void;
  removePromo: (id: number) => void;
}

export function BrandingTab({
  theme,
  categories,
  patchBranding,
  addPromo,
  patchPromo,
  movePromo,
  removePromo,
}: BrandingTabProps) {
  const patch = { branding: patchBranding };
  return (
    <>
                <div className="grid gap-5 sm:grid-cols-2">
                  <ImageUpload
                    label="Logo"
                    rounded
                    value={theme.branding.logo_url ?? ''}
                    onChange={(logo_url) => patch.branding({ logo_url: logo_url || undefined })}
                    hint="Kvadrat rasm (512×512)"
                  />
                  <ImageUpload
                    label="Hero banner"
                    value={theme.branding.hero_banner_url ?? ''}
                    onChange={(hero_banner_url) =>
                      patch.branding({ hero_banner_url: hero_banner_url || undefined })
                    }
                    hint="Keng muqova (1200×620). Bo'sh bo'lsa gradient ko'rinadi"
                  />
                </div>

                <div className="space-y-3 border-t border-white/10 pt-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Aksiya bannerlari ({theme.branding.promo_banners.length}/{MAX_PROMOS})
                    </span>
                    <button
                      type="button"
                      disabled={theme.branding.promo_banners.length >= MAX_PROMOS}
                      onClick={addPromo}
                      className="inline-flex items-center gap-1 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-indigo-400 disabled:opacity-40"
                    >
                      <PlusIcon className="text-xs" /> Qo'shish
                    </button>
                  </div>
                  {theme.branding.promo_banners.length === 0 && (
                    <p className="text-xs text-zinc-500">Hozircha aksiya bannerlari yo'q.</p>
                  )}
                  {theme.branding.promo_banners.map((b, idx) => (
                    <div
                      key={b.id}
                      className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/60 p-3.5"
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex-1 space-y-3">
                          <TextField
                            label="Sarlavha"
                            value={b.title}
                            onChange={(title) => patchPromo(b.id, { title })}
                            placeholder="Masalan: 20% chegirma"
                          />
                          <Field label="Kategoriya havolasi">
                            <select
                              value={b.link_category_id ?? ''}
                              onChange={(e) =>
                                patchPromo(b.id, {
                                  link_category_id: e.target.value ? Number(e.target.value) : undefined,
                                })
                              }
                              className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                            >
                              <option value="">— Havolasiz —</option>
                              {categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.emoji ? `${c.emoji} ` : ''}
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </Field>
                        </div>
                        <div className="mt-6 flex flex-col gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => movePromo(idx, -1)}
                            className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-zinc-400 transition hover:text-white disabled:opacity-25"
                            aria-label="Yuqoriga"
                          >
                            <ChevronUpIcon className="text-xs" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === theme.branding.promo_banners.length - 1}
                            onClick={() => movePromo(idx, 1)}
                            className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-zinc-400 transition hover:text-white disabled:opacity-25"
                            aria-label="Pastga"
                          >
                            <ChevronDownIcon className="text-xs" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removePromo(b.id)}
                            className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-zinc-400 transition hover:border-rose-500/50 hover:text-rose-400"
                            aria-label="O'chirish"
                          >
                            <XIcon className="text-xs" />
                          </button>
                        </div>
                      </div>
                      <ImageUpload
                        label="Banner rasmi (ixtiyoriy)"
                        value={b.image_url ?? ''}
                        onChange={(image_url) =>
                          patchPromo(b.id, { image_url: image_url || undefined })
                        }
                      />
                    </div>
                  ))}
                </div>
    </>
  );
}
