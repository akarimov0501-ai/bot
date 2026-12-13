import { TextAreaField, TextField } from '@/components/constructor/controls';
import { FaqEditor } from '@/components/constructor/FaqEditor';
import type { Shop, ThemeConfig } from '@/types';

export interface TextsTabProps {
  shop: Shop;
  theme: ThemeConfig;
  patchTexts: (p: Partial<ThemeConfig['texts']>) => void;
}

export function TextsTab({ shop, theme, patchTexts }: TextsTabProps) {
  const patch = { texts: patchTexts };
  return (
    <>
                <TextField
                  label="Hero sarlavha"
                  value={theme.texts.hero_title ?? ''}
                  onChange={(hero_title) => patch.texts({ hero_title })}
                  placeholder={shop.name}
                />
                <TextAreaField
                  label="Hero tagmatn"
                  value={theme.texts.hero_subtitle ?? ''}
                  onChange={(hero_subtitle) => patch.texts({ hero_subtitle })}
                  placeholder="Masalan: Har kuni yangi pishiriqlar"
                />
                <TextAreaField
                  label="E'lon matni"
                  value={theme.texts.announcement ?? ''}
                  onChange={(announcement) => patch.texts({ announcement })}
                  placeholder="Bo'sh qoldirsangiz bo'lim ko'rinmaydi"
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    label="Savatga tugma matni"
                    value={theme.texts.add_to_cart_label ?? ''}
                    onChange={(add_to_cart_label) => patch.texts({ add_to_cart_label })}
                  />
                  <TextField
                    label="Buyurtma tugma matni"
                    value={theme.texts.checkout_label ?? ''}
                    onChange={(checkout_label) => patch.texts({ checkout_label })}
                  />
                </div>
                <TextAreaField
                  label="Do'kon haqida (Ma'lumotnoma)"
                  value={theme.texts.about_text ?? ''}
                  onChange={(about_text) => patch.texts({ about_text })}
                  placeholder="Do'koningiz, kafolat va yetkazib berish haqida qisqacha yozing"
                />
                <TextField
                  label="Footer manzili"
                  value={theme.texts.footer_note ?? ''}
                  onChange={(footer_note) => patch.texts({ footer_note })}
                />
                <div className="grid gap-4 sm:grid-cols-3">
                  <TextField
                    label="Aloqa telefoni"
                    value={theme.texts.contact_phone ?? ''}
                    onChange={(contact_phone) => patch.texts({ contact_phone })}
                    placeholder="+998 90 123-45-67"
                  />
                  <TextField
                    label="Telegram"
                    value={theme.texts.telegram_url ?? ''}
                    onChange={(telegram_url) => patch.texts({ telegram_url })}
                    placeholder="@username"
                  />
                  <TextField
                    label="Instagram"
                    value={theme.texts.instagram_url ?? ''}
                    onChange={(instagram_url) => patch.texts({ instagram_url })}
                    placeholder="@instagram"
                  />
                </div>
                <FaqEditor
                  shop={shop}
                  faqs={theme.texts.faqs ?? []}
                  onChange={(faqs) => patch.texts({ faqs })}
                />
    </>
  );
}
