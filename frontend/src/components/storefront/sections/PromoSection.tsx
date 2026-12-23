import type { PromoBanner } from '@/types';
import { ArrowRightIcon, SparkIcon } from '@/components/ui/icons';
import { EditableText, EmptyBlock, promoTitle, useEditing } from '../editing';

export function PromoSection({
  banners,
  onPromoClick,
  responsiveDesktop,
}: {
  banners: PromoBanner[];
  onPromoClick: (categoryId?: number) => void;
  responsiveDesktop: boolean;
}) {
  const editing = useEditing();
  // Tugma ichidagi matnni tahrirlab bo'lmaydi: brauzer bo'sh joy tugmasini bosish deb oladi
  const Card = editing ? 'div' : 'button';
  if (!banners?.length) {
    return editing ? <EmptyBlock>Aksiya banneri qo&apos;shing</EmptyBlock> : null;
  }

  return (
    <section className="pt-3.5">
      <div
        className={
          responsiveDesktop
            ? 'no-scrollbar scroll-x-strip flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 md:grid md:grid-cols-2 md:overflow-visible'
            : 'no-scrollbar scroll-x-strip flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-px-4 px-4 pb-1'
        }
      >
        {banners.map((b) => (
          <Card
            key={b.id}
            type={editing ? undefined : 'button'}
            onClick={() => onPromoClick(b.link_category_id)}
            className={`group relative h-[116px] shrink-0 snap-start overflow-hidden rounded-[var(--shop-radius)] border border-white/10 text-left shadow-md transition active:scale-[0.985] ${
              responsiveDesktop
                ? 'w-[78%] min-w-[244px] max-w-[300px] md:h-[124px] md:w-full md:max-w-none'
                : 'w-[78%] min-w-[240px] max-w-[272px]'
            }`}
            style={{
              background:
                'linear-gradient(135deg, var(--shop-primary), color-mix(in srgb, var(--shop-primary) 28%, #09090B))',
            }}
          >
            {b.image_url && (
              <>
                <img
                  src={b.image_url}
                  alt={b.title}
                  className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(9,9,11,0.16) 0%, rgba(9,9,11,0.52) 48%, rgba(9,9,11,0.88) 100%)',
                  }}
                />
              </>
            )}
            <div className="relative flex h-full flex-col justify-between p-3.5">
              <span className="inline-flex items-center gap-1 self-start rounded-full border border-white/15 bg-black/35 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-md">
                <SparkIcon className="text-[10px] text-amber-300" />
                Aksiya
              </span>
              <div className="flex items-end justify-between gap-2.5">
                <span className="line-clamp-2 text-sm font-extrabold leading-snug text-white drop-shadow-sm">
                  <EditableText
                    value={b.title}
                    target={promoTitle(b.id)}
                    placeholder="Aksiya nomi"
                  />
                </span>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-white/20 bg-white/15 text-white backdrop-blur-md transition group-hover:translate-x-0.5 group-hover:bg-white/25">
                  <ArrowRightIcon className="text-xs" />
                </span>
              </div>
            </div>
          </Card>
        ))}
        <span aria-hidden="true" className={`w-1 shrink-0 ${responsiveDesktop ? 'md:hidden' : ''}`} />
      </div>
    </section>
  );
}

