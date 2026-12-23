import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BlockEditor } from '@/components/constructor/BlockEditor';
import { FaqEditor } from '@/components/constructor/FaqEditor';
import { PromoEditor } from '@/components/constructor/PromoEditor';
import {
  ImageUpload,
  SegmentedControl,
  TextAreaField,
  TextField,
} from '@/components/constructor/controls';
import { findBlock, patchBlock } from '@/data/shopBlocks';
import type { Category, Product, SectionId, Shop, ThemeConfig } from '@/types';
import type { UpdateConfig } from './usePageDraft';

type Texts = ThemeConfig['texts'];
type TextKey = Exclude<keyof Texts, 'faqs'>;

function CatalogLink({ slug, children }: { slug: string; children: ReactNode }) {
  return (
    <div className="space-y-3 text-sm leading-relaxed text-zinc-300">
      <p>{children}</p>
      <Link
        to={`/constructor/${slug}?tab=products`}
        className="inline-flex min-h-[44px] items-center rounded-xl border border-white/20 px-4 text-sm font-semibold text-zinc-100 hover:border-[#2AA3AD]"
      >
        Mahsulotlarni ochish
      </Link>
    </div>
  );
}

/** Tanlangan bo'limning sozlamalari. */
export function SectionSettings({
  section,
  config,
  shop,
  categories,
  products,
  update,
}: {
  section: SectionId;
  config: ThemeConfig;
  shop: Shop;
  categories: Category[];
  products: Product[];
  update: UpdateConfig;
}) {
  const { texts, branding, theme } = config;
  const setTexts = (change: Partial<Texts>, key?: string) =>
    update((c) => ({ ...c, texts: { ...c.texts, ...change } }), key);
  const setBranding = (change: Partial<ThemeConfig['branding']>) =>
    update((c) => ({ ...c, branding: { ...c.branding, ...change } }));
  const field = (name: TextKey) => ({
    value: texts[name] ?? '',
    onChange: (value: string) => setTexts({ [name]: value }, `texts.${name}`),
  });

  switch (section) {
    case 'hero':
      return (
        <>
          <ImageUpload
            label="Muqova"
            value={branding.hero_banner_url ?? ''}
            onChange={(url) => setBranding({ hero_banner_url: url || undefined })}
            hint="Keng rasm (1200×620)"
          />
          <ImageUpload
            label="Logo"
            rounded
            value={branding.logo_url ?? ''}
            onChange={(url) => setBranding({ logo_url: url || undefined })}
            hint="Kvadrat rasm (512×512)"
          />
          <TextField label="Sarlavha" placeholder={shop.name} {...field('hero_title')} />
          <TextField label="Qisqa shior" {...field('hero_subtitle')} />
        </>
      );
    case 'announcement':
      return <TextAreaField label="E'lon matni" {...field('announcement')} />;
    case 'promos':
      return (
        <PromoEditor
          banners={branding.promo_banners}
          categories={categories}
          onChange={(change) =>
            update((c) => ({
              ...c,
              branding: { ...c.branding, promo_banners: change(c.branding.promo_banners) },
            }))
          }
        />
      );
    case 'categories':
      return (
        <CatalogLink slug={shop.slug}>
          Kategoriyalar do&apos;kon katalogidan olinadi. Qo&apos;shish va o&apos;chirish
          Konstruktorning Mahsulotlar bo&apos;limida.
        </CatalogLink>
      );
    case 'products':
      return (
        <>
          <SegmentedControl
            label="Mahsulotlar ko'rinishi"
            value={theme.layout}
            options={[
              { value: 'grid_2', label: '2 ustun' },
              { value: 'list_1', label: "Ro'yxat" },
              { value: 'banner', label: 'Katta' },
            ]}
            onChange={(layout) => update((c) => ({ ...c, theme: { ...c.theme, layout } }))}
          />
          <TextField label="Savat tugmasi matni" {...field('add_to_cart_label')} />
          <CatalogLink slug={shop.slug}>
            Mahsulot nomi, narxi va rasmi Konstruktorda o&apos;zgartiriladi.
          </CatalogLink>
        </>
      );
    case 'info':
      return (
        <>
          <TextAreaField label="Do'kon haqida" rows={5} {...field('about_text')} />
          <FaqEditor shop={shop} faqs={texts.faqs ?? []} onChange={(faqs) => setTexts({ faqs })} />
        </>
      );
    case 'footer':
      return (
        <>
          <TextField label="Manzil" {...field('footer_note')} />
          <TextField label="Telefon" placeholder="+998901234567" {...field('contact_phone')} />
          <TextField label="Telegram" placeholder="@username" {...field('telegram_url')} />
          <TextField label="Instagram" placeholder="@username" {...field('instagram_url')} />
        </>
      );
    default: {
      const block = findBlock(config.blocks, section);
      return block ? (
        <BlockEditor
          key={block.id}
          block={block}
          patch={(change) => update((c) => patchBlock(c, block.id, change), `panel.${block.id}`)}
          categories={categories}
          products={products}
          pages={config.pages ?? []}
        />
      ) : null;
    }
  }
}
