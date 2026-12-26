import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { buttonClass } from '@/components/ui/Button';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CardIcon,
  ClockIcon,
  MapPinIcon,
  PackageIcon,
  PhoneIcon,
  PlayIcon,
  ShieldCheckIcon,
  SparkIcon,
  StarIcon,
  TagIcon,
  TruckIcon,
  XIcon,
} from '@/components/ui/icons';
import { useTheme } from '@/context/ThemeContext';
import { getBlockIssue, getFeaturedProducts } from '@/data/shopBlocks';
import { normalizeLink, parseVideo } from '@/data/shopLinks';
import { findPage } from '@/data/shopPages';
import type { BenefitIcon, Product, ShopBlock } from '@/types';
import { useOverlayBack } from '@/utils/overlayBack';
import {
  EditableText,
  EmptyBlock,
  benefitText,
  blockText,
  reviewText,
  useEditing,
} from '../editing';
import { ProductCard } from './ProductSection';
import { PageLink, type PageLinkProps } from './SiteHeader';

interface BlockProps {
  block: ShopBlock;
  products: Product[];
  addLabel?: string;
  interactive: boolean;
  responsiveDesktop: boolean;
  onInspect?: (p: Product) => void;
  onGoToProducts: (categoryId?: number) => void;
  pageLink: PageLinkProps;
}

const CARD =
  'rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)]';

export function BlockSection(props: BlockProps) {
  const { block, products } = props;
  const editing = useEditing();
  // To'ldirilmagan yoki muddati tugagan blok xaridorga ko'rsatilmaydi
  if (!editing && getBlockIssue(block, products)) return null;
  const body = <BlockBody {...props} />;
  return block.bg ? (
    <div
      className={`mt-6 pb-6 ${
        block.bg === 'card' ? 'bg-[var(--shop-card)]' : 'bg-[var(--shop-primary-soft)]'
      }`}
    >
      {body}
    </div>
  ) : (
    body
  );
}

function BlockBody(props: BlockProps) {
  switch (props.block.type) {
    case 'text':
      return <TextBlock {...props} />;
    case 'button':
      return <ButtonBlock {...props} />;
    case 'video':
      return <VideoBlock {...props} />;
    case 'map':
      return <MapBlock {...props} />;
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

function BlockTitle({ block }: { block: ShopBlock }) {
  return (
    <EditableText
      value={block.title}
      target={blockText(block, 'title')}
      placeholder="Sarlavha yozing"
    />
  );
}

function BlockShell({ block, children }: { block: ShopBlock; children?: ReactNode }) {
  const editing = useEditing();
  return (
    <section className="pt-6" aria-label={block.title}>
      {(block.title || editing) && (
        <h2
          className={`shop-heading mb-3 px-4 text-base font-extrabold tracking-tight sm:text-lg ${
            block.align === 'center' ? 'text-center' : ''
          }`}
        >
          <BlockTitle block={block} />
        </h2>
      )}
      {children}
    </section>
  );
}

/** Blok tugmasi: kategoriyaga, sahifaga, saytga yoki telefonga olib boradi. */
function BlockAction({
  block,
  className,
  onGoToProducts,
  pageLink,
}: Pick<BlockProps, 'block' | 'onGoToProducts' | 'pageLink'> & { className: string }) {
  const editing = useEditing();
  const { theme } = useTheme();
  if (editing) {
    return (
      <span className={className}>
        <EditableText
          value={block.button_label}
          target={blockText(block, 'button_label')}
          placeholder="Tugma matni"
          maxLength={40}
        />
      </span>
    );
  }
  if (!block.button_label?.trim()) return null;
  const link = normalizeLink(block.link_url);
  if (link) {
    const external = link.startsWith('http');
    return (
      <a
        href={link}
        target={external ? '_blank' : undefined}
        rel={external ? 'noreferrer' : undefined}
        className={className}
      >
        {block.button_label}
      </a>
    );
  }
  const page = findPage(theme, block.link_page_id ?? null);
  if (page) {
    return (
      <PageLink {...pageLink} pageId={page.id} className={className}>
        {block.button_label}
      </PageLink>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onGoToProducts(block.link_category_id)}
      className={className}
    >
      {block.button_label}
    </button>
  );
}

function TextBlock({ block }: BlockProps) {
  const editing = useEditing();
  return (
    <section
      className={`px-4 pt-6 ${block.align === 'center' ? 'text-center' : ''}`}
      aria-label={block.title}
    >
      {(block.title || editing) && (
        <h2 className="shop-heading break-words text-xl font-extrabold leading-tight tracking-tight">
          <BlockTitle block={block} />
        </h2>
      )}
      {(block.text || editing) && (
        <p
          className={`max-w-prose whitespace-pre-line break-words text-[15px] leading-relaxed ${
            block.align === 'center' ? 'mx-auto' : ''
          } ${block.title || editing ? 'mt-2' : ''}`}
        >
          <EditableText
            value={block.text}
            target={blockText(block, 'text')}
            placeholder="Matn yozing"
            maxLength={4000}
            multiline
          />
        </p>
      )}
    </section>
  );
}

function ButtonBlock({ block, onGoToProducts, pageLink }: BlockProps) {
  return (
    <section className={`px-4 pt-6 ${block.align === 'center' ? 'text-center' : ''}`}>
      <BlockAction
        block={block}
        className={buttonClass()}
        onGoToProducts={onGoToProducts}
        pageLink={pageLink}
      />
    </section>
  );
}

function VideoBlock({ block }: BlockProps) {
  const [playing, setPlaying] = useState(false);
  const video = parseVideo(block.video_url);
  if (!video) {
    return (
      <BlockShell block={block}>
        <EmptyBlock>YouTube havolasini qo&apos;ying</EmptyBlock>
      </BlockShell>
    );
  }
  const label = block.title || 'Video';
  return (
    <BlockShell block={block}>
      <div className="px-4">
        <div
          className={`relative overflow-hidden rounded-[var(--shop-radius)] bg-black ${
            video.vertical ? 'mx-auto aspect-[9/16] max-w-[280px]' : 'aspect-video'
          }`}
        >
          {/* YouTube faqat xaridor bosgandagina yuklanadi: sahifa sekinlashmaydi */}
          {playing ? (
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&playsinline=1&rel=0`}
              title={label}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
              className="absolute inset-0 h-full w-full border-0"
            />
          ) : (
            <button
              type="button"
              onClick={() => setPlaying(true)}
              aria-label={`${label}: ko'rish`}
              className="absolute inset-0 grid place-items-center"
            >
              <img
                src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`}
                alt=""
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover"
              />
              <span className="relative grid h-16 w-16 place-items-center rounded-full bg-black/70 text-2xl text-white">
                <PlayIcon />
              </span>
            </button>
          )}
        </div>
      </div>
    </BlockShell>
  );
}

function MapBlock({ block }: BlockProps) {
  const editing = useEditing();
  const { lat, lng } = block;
  if (lat === undefined || lng === undefined) {
    return (
      <BlockShell block={block}>
        <EmptyBlock>Do&apos;kon joylashuvini belgilang</EmptyBlock>
      </BlockShell>
    );
  }
  return (
    <BlockShell block={block}>
      <div className={`mx-4 overflow-hidden ${CARD}`}>
        <iframe
          src={`https://yandex.uz/map-widget/v1/?ll=${lng},${lat}&z=16&pt=${lng},${lat},pm2rdm`}
          title={block.title || 'Xarita'}
          loading="lazy"
          className="block h-56 w-full border-0"
        />
        <div className="flex items-center justify-between gap-3 p-3.5">
          <p className="flex min-w-0 items-start gap-2 text-[13px] font-semibold leading-snug">
            <MapPinIcon className="mt-0.5 shrink-0 text-[var(--shop-primary-text)]" />
            {(block.text || editing) && (
              <span className="min-w-0 whitespace-pre-line break-words">
                <EditableText
                  value={block.text}
                  target={blockText(block, 'text')}
                  placeholder="Manzil va mo'ljal"
                  maxLength={300}
                  multiline
                />
              </span>
            )}
          </p>
          <a
            href={`https://yandex.uz/maps/?rtext=~${lat},${lng}&rtt=auto`}
            target="_blank"
            rel="noreferrer"
            className={buttonClass({ variant: 'soft', className: 'shrink-0' })}
          >
            Yo&apos;l ko&apos;rsatish
          </a>
        </div>
      </div>
    </BlockShell>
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
  const featured = getFeaturedProducts(block, products);
  if (!featured.length) {
    return (
      <BlockShell block={block}>
        <EmptyBlock>Mahsulotlarni tanlang</EmptyBlock>
      </BlockShell>
    );
  }
  return (
    <BlockShell block={block}>
      <div className={STRIP}>
        {featured.map((p) => (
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

function CountdownBlock({ block, onGoToProducts, pageLink }: BlockProps) {
  const editing = useEditing();
  const end = Date.parse(block.ends_at ?? '');
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const left = Math.max(0, Math.floor((end - now) / 1000) || 0);
  if (!left && !editing) return null;

  const units = [
    { label: 'kun', value: Math.floor(left / 86400) },
    { label: 'soat', value: Math.floor(left / 3600) % 24 },
    { label: 'daqiqa', value: Math.floor(left / 60) % 60 },
    { label: 'soniya', value: left % 60 },
  ];

  return (
    <section className="px-4 pt-3.5" aria-label={block.title || 'Aksiya taymeri'}>
      <div className="rounded-[var(--shop-radius)] bg-[var(--shop-primary)] p-4 text-center text-[var(--shop-on-primary)]">
        {(block.title || editing) && (
          <h2 className="shop-heading text-lg font-extrabold leading-tight">
            <BlockTitle block={block} />
          </h2>
        )}
        {(block.text || editing) && (
          <p className="mt-1 text-[13px] leading-relaxed">
            <EditableText
              value={block.text}
              target={blockText(block, 'text')}
              placeholder="Aksiya sharti"
              maxLength={1000}
            />
          </p>
        )}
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
        {(block.button_label || editing) && (
          <BlockAction
            block={block}
            className="mt-3 inline-flex min-h-[44px] items-center px-3 text-sm font-bold underline underline-offset-4"
            onGoToProducts={onGoToProducts}
            pageLink={pageLink}
          />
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
  const editing = useEditing();
  // Tartib raqami saqlanadi: sahifada yozilgan matn aynan o'sha qatorga tushadi
  const items = (block.benefits ?? [])
    .map((b, index) => ({ ...b, index }))
    .filter((b) => editing || b.title.trim());
  if (!items.length) {
    return (
      <BlockShell block={block}>
        <EmptyBlock>Afzalliklarni yozing</EmptyBlock>
      </BlockShell>
    );
  }
  return (
    <BlockShell block={block}>
      <ul
        className={`mx-4 grid gap-x-4 gap-y-3.5 p-4 ${CARD} ${
          items.length > 1 ? 'grid-cols-2' : ''
        } ${responsiveDesktop && items.length > 2 ? 'md:grid-cols-3' : ''}`}
      >
        {items.map((b) => {
          const Icon = benefitIconMap[b.icon];
          return (
            <li key={b.index} className="flex min-w-0 items-start gap-2.5">
              <Icon className="mt-0.5 shrink-0 text-xl text-[var(--shop-primary-text)]" />
              <div className="min-w-0">
                <p className="break-words text-[13px] font-bold leading-snug">
                  <EditableText
                    value={b.title}
                    target={benefitText(block, b.index, 'title')}
                    placeholder="Afzallik nomi"
                    maxLength={60}
                  />
                </p>
                {(b.text || editing) && (
                  <p className="mt-0.5 break-words text-xs leading-snug text-[var(--shop-muted)]">
                    <EditableText
                      value={b.text}
                      target={benefitText(block, b.index, 'text')}
                      placeholder="Qisqa izoh"
                      maxLength={160}
                    />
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

function ImageTextBlock({ block, responsiveDesktop, onGoToProducts, pageLink }: BlockProps) {
  const editing = useEditing();
  const hasText = Boolean(block.title || block.text || block.button_label || editing);
  return (
    <section className="px-4 pt-6" aria-label={block.title}>
      <div
        className={`overflow-hidden ${CARD} ${
          responsiveDesktop && block.image_url && hasText ? 'md:grid md:grid-cols-2' : ''
        }`}
      >
        {!block.image_url && editing && (
          <div className="pb-3">
            <EmptyBlock>Rasm qo&apos;shing</EmptyBlock>
          </div>
        )}
        {block.image_url && (
          <img
            src={block.image_url}
            alt={hasText ? '' : 'Do‘kon surati'}
            loading="lazy"
            className="aspect-[4/3] h-full w-full object-cover"
          />
        )}
        {hasText && (
          <div
            className={`flex flex-col justify-center p-4 sm:p-5 ${
              block.align === 'center' ? 'items-center text-center' : 'items-start'
            }`}
          >
            {(block.title || editing) && (
              <h2 className="shop-heading break-words text-lg font-extrabold leading-tight tracking-tight">
                <BlockTitle block={block} />
              </h2>
            )}
            {(block.text || editing) && (
              <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-[var(--shop-muted)]">
                <EditableText
                  value={block.text}
                  target={blockText(block, 'text')}
                  placeholder="Matn yozing"
                  maxLength={1000}
                  multiline
                />
              </p>
            )}
            {(block.button_label || editing) && (
              <BlockAction
                block={block}
                className={buttonClass({ className: 'mt-4' })}
                onGoToProducts={onGoToProducts}
                pageLink={pageLink}
              />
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
  useOverlayBack(open !== null, close);
  const step = (dir: number) =>
    setOpen((i) => (i === null ? null : (i + dir + images.length) % images.length));
  const navButton =
    'grid h-11 w-11 place-items-center rounded-full border border-[var(--shop-border)] bg-[var(--shop-card)]';

  if (!images.length) {
    return (
      <BlockShell block={block}>
        <EmptyBlock>Rasmlarni qo&apos;shing</EmptyBlock>
      </BlockShell>
    );
  }
  return (
    <BlockShell block={block}>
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
  const editing = useEditing();
  const items = (block.reviews ?? [])
    .map((r, index) => ({ ...r, index }))
    .filter((r) => editing || r.text.trim());
  if (!items.length) {
    return (
      <BlockShell block={block}>
        <EmptyBlock>Mijozlar fikrini qo&apos;shing</EmptyBlock>
      </BlockShell>
    );
  }
  return (
    <BlockShell block={block}>
      <div className={STRIP}>
        {items.map((r) => (
          <figure
            key={r.index}
            className={`flex shrink-0 snap-start flex-col p-4 ${CARD} ${
              items.length === 1 ? 'w-full' : 'w-[80%]'
            } ${responsiveDesktop && items.length > 1 ? 'max-w-[320px]' : ''}`}
          >
            <div
              role="img"
              aria-label={`5 dan ${r.rating} baho`}
              className="flex gap-0.5 text-sm text-[var(--shop-primary-text)]"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <StarIcon key={n} fill={n <= r.rating ? 'currentColor' : 'none'} />
              ))}
            </div>
            <blockquote className="mt-2 flex-1 whitespace-pre-line break-words text-sm leading-relaxed">
              <EditableText
                value={r.text}
                target={reviewText(block, r.index, 'text')}
                placeholder="Mijoz yozgan fikr"
                maxLength={600}
                multiline
              />
            </blockquote>
            <figcaption className="mt-3 text-xs font-bold text-[var(--shop-muted)]">
              <EditableText
                value={r.name}
                target={reviewText(block, r.index, 'name')}
                fallback="Xaridor"
                maxLength={60}
              />
            </figcaption>
          </figure>
        ))}
      </div>
    </BlockShell>
  );
}
