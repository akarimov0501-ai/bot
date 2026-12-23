import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CardIcon,
  ClockIcon,
  PackageIcon,
  PhoneIcon,
  ShieldCheckIcon,
  SparkIcon,
  StarIcon,
  TagIcon,
  TruckIcon,
  XIcon,
} from '@/components/ui/icons';
import { useTheme } from '@/context/ThemeContext';
import { getBlockIssue, getFeaturedProducts } from '@/data/shopBlocks';
import type { BenefitIcon, Product, ShopBlock } from '@/types';
import { ProductCard } from './ProductSection';

interface BlockProps {
  block: ShopBlock;
  products: Product[];
  addLabel?: string;
  interactive: boolean;
  responsiveDesktop: boolean;
  onInspect?: (p: Product) => void;
  onGoToProducts: (categoryId?: number) => void;
}

const CARD =
  'rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)]';

export function BlockSection(props: BlockProps) {
  const { block, products } = props;
  // To'ldirilmagan yoki muddati tugagan blok xaridorga ko'rsatilmaydi
  if (getBlockIssue(block, products)) return null;
  switch (block.type) {
    case 'featured':
      return <FeaturedBlock {...props} />;
    case 'countdown':
      return <CountdownBlock {...props} />;
    case 'benefits':
      return <BenefitsBlock {...props} />;
    case 'image_text':
      return <ImageTextBlock {...props} />;
    case 'gallery':
      return <GalleryBlock {...props} />;
    case 'reviews':
      return <ReviewsBlock {...props} />;
  }
}

function BlockShell({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="pt-6" aria-label={title}>
      {title && (
        <h2 className="shop-heading mb-3 px-4 text-base font-extrabold tracking-tight sm:text-lg">
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}

const STRIP =
  'no-scrollbar scroll-x-strip flex snap-x gap-2.5 overflow-x-auto scroll-px-4 px-4 pb-1';

function FeaturedBlock({
  block,
  products,
  addLabel,
  interactive,
  responsiveDesktop,
  onInspect,
}: BlockProps) {
  return (
    <BlockShell title={block.title}>
      <div className={STRIP}>
        {getFeaturedProducts(block, products).map((p) => (
          <div
            key={p.id}
            className={`grid w-[46%] min-w-[164px] shrink-0 snap-start ${
              responsiveDesktop ? 'max-w-[220px]' : ''
            }`}
          >
            <ProductCard
              product={p}
              layout="grid_2"
              addLabel={addLabel}
              interactive={interactive}
              onInspect={onInspect}
            />
          </div>
        ))}
      </div>
    </BlockShell>
  );
}

function CountdownBlock({ block, onGoToProducts }: BlockProps) {
  const end = Date.parse(block.ends_at ?? '');
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const left = Math.floor((end - now) / 1000);
  if (left <= 0) return null;

  const units = [
    { label: 'kun', value: Math.floor(left / 86400) },
    { label: 'soat', value: Math.floor(left / 3600) % 24 },
    { label: 'daqiqa', value: Math.floor(left / 60) % 60 },
    { label: 'soniya', value: left % 60 },
  ];

  return (
    <section className="px-4 pt-3.5" aria-label={block.title || 'Aksiya taymeri'}>
      <div className="rounded-[var(--shop-radius)] bg-[var(--shop-primary)] p-4 text-center text-[var(--shop-on-primary)]">
        {block.title && (
          <h2 className="shop-heading text-lg font-extrabold leading-tight">{block.title}</h2>
        )}
        {block.text && <p className="mt-1 text-[13px] leading-relaxed">{block.text}</p>}
        <div role="timer" className="mx-auto mt-3 grid max-w-xs grid-cols-4 gap-2">
          {units.map((u) => (
            <div
              key={u.label}
              className="rounded-[calc(var(--shop-radius)*0.6)] bg-[var(--shop-card)] py-2 text-[var(--shop-text)]"
            >
              <div className="text-xl font-extrabold leading-none tabular-nums">
                {String(u.value).padStart(2, '0')}
              </div>
              <div className="mt-1 text-[11px] text-[var(--shop-muted)]">{u.label}</div>
            </div>
          ))}
        </div>
        {block.button_label && (
          <button
            type="button"
            onClick={() => onGoToProducts(block.link_category_id)}
            className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 px-3 text-sm font-bold underline underline-offset-4"
          >
            {block.button_label}
            <ArrowRightIcon className="text-xs" />
          </button>
        )}
      </div>
    </section>
  );
}

const benefitIconMap: Record<BenefitIcon, typeof TruckIcon> = {
  truck: TruckIcon,
  shield: ShieldCheckIcon,
  clock: ClockIcon,
  card: CardIcon,
  spark: SparkIcon,
  tag: TagIcon,
  package: PackageIcon,
  phone: PhoneIcon,
};

function BenefitsBlock({ block, responsiveDesktop }: BlockProps) {
  const items = (block.benefits ?? []).filter((b) => b.title.trim());
  return (
    <BlockShell title={block.title}>
      <ul
        className={`mx-4 grid gap-x-4 gap-y-3.5 p-4 ${CARD} ${
          items.length > 1 ? 'grid-cols-2' : ''
        } ${responsiveDesktop && items.length > 2 ? 'md:grid-cols-3' : ''}`}
      >
        {items.map((b, i) => {
          const Icon = benefitIconMap[b.icon];
          return (
            <li key={i} className="flex min-w-0 items-start gap-2.5">
              <Icon className="mt-0.5 shrink-0 text-xl text-[var(--shop-primary)]" />
              <div className="min-w-0">
                <p className="break-words text-[13px] font-bold leading-snug">{b.title}</p>
                {b.text && (
                  <p className="mt-0.5 break-words text-xs leading-snug text-[var(--shop-muted)]">
                    {b.text}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </BlockShell>
  );
}

function ImageTextBlock({ block, responsiveDesktop, onGoToProducts }: BlockProps) {
  const hasText = Boolean(block.title || block.text || block.button_label);
  return (
    <section className="px-4 pt-6" aria-label={block.title}>
      <div
        className={`overflow-hidden ${CARD} ${
          responsiveDesktop && block.image_url && hasText ? 'md:grid md:grid-cols-2' : ''
        }`}
      >
        {block.image_url && (
          <img
            src={block.image_url}
            alt={hasText ? '' : 'Do‘kon surati'}
            loading="lazy"
            className="aspect-[4/3] h-full w-full object-cover"
          />
        )}
        {hasText && (
          <div className="flex flex-col items-start justify-center p-4 sm:p-5">
            {block.title && (
              <h2 className="shop-heading break-words text-lg font-extrabold leading-tight tracking-tight">
                {block.title}
              </h2>
            )}
            {block.text && (
              <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-[var(--shop-muted)]">
                {block.text}
              </p>
            )}
            {block.button_label && (
              <Button className="mt-4" onClick={() => onGoToProducts(block.link_category_id)}>
                {block.button_label}
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function GalleryBlock({ block, interactive, responsiveDesktop }: BlockProps) {
  const { cssVars } = useTheme();
  const images = block.images ?? [];
  const [open, setOpen] = useState<number | null>(null);
  // Barqaror havola: aks holda BottomSheet har rasmda fokusni qayta o'rnatadi
  const close = useCallback(() => setOpen(null), []);
  const step = (dir: number) =>
    setOpen((i) => (i === null ? null : (i + dir + images.length) % images.length));
  const navButton =
    'grid h-11 w-11 place-items-center rounded-full border border-[var(--shop-border)] bg-[var(--shop-card)]';

  return (
    <BlockShell title={block.title}>
      <div
        className={`grid gap-1.5 px-4 ${
          images.length === 1
            ? 'grid-cols-1'
            : images.length === 2 || images.length === 4
              ? 'grid-cols-2'
              : 'grid-cols-3'
        } ${responsiveDesktop && images.length === 4 ? 'md:grid-cols-4' : ''}`}
      >
        {images.map((url, i) => (
          <button
            key={`${i}-${url.slice(-24)}`}
            type="button"
            disabled={!interactive}
            onClick={() => setOpen(i)}
            aria-label={`${i + 1}-rasmni kattalashtirish`}
            className={`overflow-hidden rounded-[calc(var(--shop-radius)*0.6)] bg-[var(--shop-surface-2)] ${
              images.length === 1 ? 'aspect-[4/3]' : 'aspect-square'
            }`}
          >
            <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
          </button>
        ))}
      </div>

      <BottomSheet
        open={open !== null}
        onClose={close}
        ariaLabel={block.title || 'Galereya'}
        maxWidthClass="max-w-[640px]"
        style={cssVars}
      >
        {open !== null && (
          <>
            <img
              src={images[open]}
              alt={`${open + 1}-rasm`}
              className="max-h-[70dvh] w-full bg-[var(--shop-surface-2)] object-contain"
            />
            <div className="flex items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-2">
                {images.length > 1 && (
                  <>
                    <button type="button" onClick={() => step(-1)} className={navButton} aria-label="Oldingi rasm">
                      <ArrowLeftIcon />
                    </button>
                    <button type="button" onClick={() => step(1)} className={navButton} aria-label="Keyingi rasm">
                      <ArrowRightIcon />
                    </button>
                    <span className="px-1 text-sm tabular-nums text-[var(--shop-muted)]">
                      {open + 1} / {images.length}
                    </span>
                  </>
                )}
              </div>
              <button type="button" onClick={close} className={navButton} aria-label="Yopish">
                <XIcon />
              </button>
            </div>
          </>
        )}
      </BottomSheet>
    </BlockShell>
  );
}

function ReviewsBlock({ block, responsiveDesktop }: BlockProps) {
  const items = (block.reviews ?? []).filter((r) => r.text.trim());
  return (
    <BlockShell title={block.title}>
      <div className={STRIP}>
        {items.map((r, i) => (
          <figure
            key={i}
            className={`flex shrink-0 snap-start flex-col p-4 ${CARD} ${
              items.length === 1 ? 'w-full' : 'w-[80%]'
            } ${responsiveDesktop && items.length > 1 ? 'max-w-[320px]' : ''}`}
          >
            <div
              role="img"
              aria-label={`5 dan ${r.rating} baho`}
              className="flex gap-0.5 text-sm text-[var(--shop-primary)]"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <StarIcon key={n} fill={n <= r.rating ? 'currentColor' : 'none'} />
              ))}
            </div>
            <blockquote className="mt-2 flex-1 whitespace-pre-line break-words text-sm leading-relaxed">
              {r.text}
            </blockquote>
            <figcaption className="mt-3 text-xs font-bold text-[var(--shop-muted)]">
              {r.name.trim() || 'Xaridor'}
            </figcaption>
          </figure>
        ))}
      </div>
    </BlockShell>
  );
}
