import { ImageUpload } from '@/components/constructor/controls';
import { PromoEditor, type UpdatePromos } from '@/components/constructor/PromoEditor';
import type { Category, ThemeConfig } from '@/types';

export interface BrandingTabProps {
  theme: ThemeConfig;
  categories: Category[];
  patchBranding: (p: Partial<ThemeConfig['branding']>) => void;
  updatePromos: UpdatePromos;
}

export function BrandingTab({
  theme,
  categories,
  patchBranding,
  updatePromos,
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

                <div className="border-t border-white/10 pt-4">
                  <PromoEditor
                    banners={theme.branding.promo_banners}
                    categories={categories}
                    onChange={updatePromos}
                  />
                </div>
    </>
  );
}
