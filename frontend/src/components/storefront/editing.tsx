import { createContext, useContext, useLayoutEffect, useRef, type ReactNode } from 'react';
import { patchBlock } from '@/data/shopBlocks';
import { MAX_PAGE_TITLE, patchPage } from '@/data/shopPages';
import type { BenefitItem, ReviewItem, SectionId, ShopBlock, ThemeConfig } from '@/types';

/**
 * Tahrirxona vitrinani shu kontekst bilan o'raydi: matnlar bosib tahrirlanadigan bo'ladi, har bir
 * bo'lim ramkaga olinadi. Xaridor vitrinasida kontekst yo'q va hech narsa o'zgarmaydi.
 */
export interface StorefrontEditing {
  /** `key` bir xil bo'lgan ketma-ket o'zgarishlar bitta "orqaga" qadamiga birlashadi. */
  update: (change: (config: ThemeConfig) => ThemeConfig, key?: string) => void;
  frame: (section: SectionId, node: ReactNode) => ReactNode;
  /** Sahifada hali blok yo'q bo'lsa, uning o'rnida chiqadi. */
  emptyPage: ReactNode;
}

export const EditingContext = createContext<StorefrontEditing | null>(null);

export function useEditing(): StorefrontEditing | null {
  return useContext(EditingContext);
}

/** Sahifadagi bitta matn konfiguratsiyaning qayerida turishini bildiradi. */
export interface TextTarget {
  key: string;
  apply: (config: ThemeConfig, value: string) => ThemeConfig;
}

type PlainTextKey = Exclude<keyof ThemeConfig['texts'], 'faqs'>;

export const shopText = (name: PlainTextKey): TextTarget => ({
  key: `texts.${name}`,
  apply: (c, value) => ({ ...c, texts: { ...c.texts, [name]: value } }),
});

export const pageTitle = (id: string): TextTarget => ({
  key: `page.${id}.title`,
  apply: (c, title) => patchPage(c, id, { title: title.slice(0, MAX_PAGE_TITLE) }),
});

export const promoTitle = (id: number): TextTarget => ({
  key: `promo.${id}`,
  apply: (c, title) => ({
    ...c,
    branding: {
      ...c.branding,
      promo_banners: c.branding.promo_banners.map((b) => (b.id === id ? { ...b, title } : b)),
    },
  }),
});

export const blockText = (
  block: ShopBlock,
  name: 'title' | 'text' | 'button_label',
): TextTarget => ({
  key: `${block.id}.${name}`,
  apply: (c, value) => patchBlock(c, block.id, () => ({ [name]: value })),
});

export const reviewText = (
  block: ShopBlock,
  index: number,
  name: keyof Omit<ReviewItem, 'rating'>,
): TextTarget => ({
  key: `${block.id}.reviews.${index}.${name}`,
  apply: (c, value) =>
    patchBlock(c, block.id, (b) => ({
      reviews: b.reviews?.map((r, i) => (i === index ? { ...r, [name]: value } : r)),
    })),
});

export const benefitText = (
  block: ShopBlock,
  index: number,
  name: keyof Omit<BenefitItem, 'icon'>,
): TextTarget => ({
  key: `${block.id}.benefits.${index}.${name}`,
  apply: (c, value) =>
    patchBlock(c, block.id, (b) => ({
      benefits: b.benefits?.map((x, i) => (i === index ? { ...x, [name]: value } : x)),
    })),
});

interface EditableTextProps {
  value?: string;
  target: TextTarget;
  /** Matn bo'sh bo'lsa, xaridorga ham shu chiqadi. */
  fallback?: string;
  /** Matn bo'sh bo'lsa, faqat Tahrirxonada chiqadigan yo'l-yo'riq. */
  placeholder?: string;
  maxLength?: number;
  multiline?: boolean;
}

/** Vitrinada oddiy matn, Tahrirxonada bosib yozsa bo'ladigan joy. */
export function EditableText(props: EditableTextProps) {
  const editing = useEditing();
  if (!editing) return <>{props.value?.trim() ? props.value : props.fallback}</>;
  return <EditableField {...props} update={editing.update} />;
}

function EditableField({
  value = '',
  target,
  fallback,
  placeholder = 'Matn yozing',
  maxLength = 120,
  multiline = false,
  update,
}: EditableTextProps & Pick<StorefrontEditing, 'update'>) {
  const ref = useRef<HTMLSpanElement>(null);

  // Matnni React emas, brauzer boshqaradi: aks holda yozayotganda kursor sakraydi
  useLayoutEffect(() => {
    if (ref.current && ref.current.textContent !== value) ref.current.textContent = value;
  }, [value]);

  const handleInput = () => {
    const el = ref.current;
    if (!el) return;
    let next = el.textContent ?? '';
    if (!next.trim()) next = '';
    if (!multiline) next = next.replace(/\s*\n\s*/g, ' ');
    next = next.slice(0, maxLength);
    if (next !== el.textContent) {
      el.textContent = next;
      const selection = window.getSelection();
      selection?.selectAllChildren(el);
      selection?.collapseToEnd();
    }
    update((c) => target.apply(c, next), target.key);
  };

  return (
    <span
      ref={ref}
      // Rang va shriftsiz, faqat matn: boshqa joydan nusxa olinganda ham
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-label={fallback ?? placeholder}
      aria-multiline={multiline}
      spellCheck={false}
      data-placeholder={fallback ?? placeholder}
      className={`editable-text ${multiline ? 'whitespace-pre-wrap' : ''}`}
      onInput={handleInput}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || (e.key === 'Enter' && !multiline)) {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
}

/** Hali to'ldirilmagan blok o'rnida turadi: bosilsa, sozlamalari ochiladi. */
export function EmptyBlock({ children }: { children: ReactNode }) {
  return (
    <button
      type="button"
      data-open-settings
      className="mx-4 mt-3 grid min-h-[96px] w-[calc(100%-2rem)] place-items-center rounded-[var(--shop-radius)] border border-dashed border-[var(--shop-muted)] p-4 text-center text-sm font-semibold text-[var(--shop-muted)]"
    >
      {children}
    </button>
  );
}
