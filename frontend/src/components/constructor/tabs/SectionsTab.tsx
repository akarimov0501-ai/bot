import { useState } from 'react';
import { BlockEditor, type PatchBlock } from '@/components/constructor/BlockEditor';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  EyeIcon,
  EyeOffIcon,
  PlusIcon,
  SlidersIcon,
  TrashIcon,
} from '@/components/ui/icons';
import { MAX_BLOCKS, blockTypeByKey, blockTypes, findBlock, getBlockIssue } from '@/data/shopBlocks';
import type {
  BlockType,
  Category,
  Product,
  SectionId,
  SectionKey,
  ThemeConfig,
} from '@/types';

const sectionLabels: Record<SectionKey, string> = {
  hero: 'Sarlavha (Hero)',
  announcement: "E'lon",
  promos: 'Aksiyalar',
  categories: 'Kategoriyalar',
  products: 'Mahsulotlar',
  info: "Ma'lumotnoma",
  footer: 'Footer',
};

const iconButton =
  'grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 text-zinc-300 transition hover:bg-white/5 disabled:opacity-25';

export interface SectionsTabProps {
  theme: ThemeConfig;
  categories: Category[];
  products: Product[];
  toggleSection: (key: SectionId) => void;
  moveSection: (idx: number, dir: -1 | 1) => void;
  /** Yangi blok qo'shadi va uning id sini qaytaradi. */
  addBlock: (type: BlockType) => string;
  patchBlock: (id: string, update: Parameters<PatchBlock>[0]) => void;
  removeBlock: (id: string) => void;
}

export function SectionsTab({
  theme,
  categories,
  products,
  toggleSection,
  moveSection,
  addBlock,
  patchBlock,
  removeBlock,
}: SectionsTabProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const blocks = theme.blocks ?? [];
  const isFull = blocks.length >= MAX_BLOCKS;

  const handleAdd = (type: BlockType) => {
    const id = addBlock(type);
    setPicking(false);
    setConfirmId(null);
    setOpenId(id);
    requestAnimationFrame(() =>
      document.getElementById(`block-row-${id}`)?.scrollIntoView({ block: 'start' }),
    );
  };

  return (
    <>
      <p className="text-xs leading-relaxed text-zinc-400">
        Bo&apos;limlarni yoqing, o&apos;chiring, joyini almashtiring yoki yangi blok qo&apos;shing.
      </p>

      {picking ? (
        <div className="rounded-xl border border-[#2AA3AD]/50 bg-zinc-950/60 p-3">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-sm font-bold">Qaysi blokni qo&apos;shamiz?</span>
            <button
              type="button"
              onClick={() => setPicking(false)}
              className="min-h-[36px] rounded-lg px-3 text-xs font-semibold text-zinc-300 hover:bg-white/5"
            >
              Bekor qilish
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {blockTypes.map((t) => (
              <button
                key={t.type}
                type="button"
                onClick={() => handleAdd(t.type)}
                className="rounded-xl border border-white/10 bg-zinc-900 p-3 text-left transition hover:border-[#2AA3AD]"
              >
                <span className="block text-sm font-bold leading-snug text-zinc-100">{t.name}</span>
                <span className="mt-1 block text-xs leading-snug text-zinc-400">{t.hint}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={isFull}
          onClick={() => setPicking(true)}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1A6B72] px-4 text-sm font-bold text-white transition hover:brightness-110 disabled:opacity-50"
        >
          <PlusIcon /> {isFull ? `Eng ko'pi ${MAX_BLOCKS} ta blok` : "Blok qo'shish"}
        </button>
      )}

      <div className="space-y-2">
        {theme.sections_order.map((key, i) => {
          const isHidden = (theme.sections_hidden ?? []).includes(key);
          const block = findBlock(blocks, key);
          const typeName = block && blockTypeByKey.get(block.type)?.name;
          const label = block ? block.title?.trim() || typeName : sectionLabels[key as SectionKey];
          const issue = block && getBlockIssue(block, products);
          const isOpen = Boolean(block) && openId === block?.id;
          return (
            <div
              key={key}
              id={block ? `block-row-${block.id}` : undefined}
              className={`rounded-xl border bg-zinc-950/60 ${
                isOpen ? 'border-[#2AA3AD]/60' : 'border-white/10'
              }`}
            >
              <div className="flex items-center gap-2 px-3 py-2.5">
                <div className={`min-w-0 flex-1 ${isHidden ? 'opacity-50' : ''}`}>
                  <div className="truncate text-sm font-semibold">{label}</div>
                  {block && (
                    <div className={`text-xs ${issue ? 'text-amber-300' : 'truncate text-zinc-400'}`}>
                      {issue ? `Ko'rinmaydi: ${issue}` : typeName}
                    </div>
                  )}
                </div>
                {block && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenId(isOpen ? null : block.id);
                      setConfirmId(null);
                    }}
                    aria-expanded={isOpen}
                    aria-label={`${label}: tahrirlash`}
                    className={`${iconButton} ${isOpen ? 'bg-[#1A6B72] text-white' : ''}`}
                  >
                    <SlidersIcon className="text-sm" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => toggleSection(key)}
                  className={`${iconButton} ${isHidden ? 'text-zinc-500' : 'text-emerald-400'}`}
                  aria-label={`${label}: ${isHidden ? 'yoqish' : "o'chirib qo'yish"}`}
                >
                  {isHidden ? <EyeOffIcon className="text-sm" /> : <EyeIcon className="text-sm" />}
                </button>
                <button
                  type="button"
                  onClick={() => moveSection(i, -1)}
                  disabled={i === 0}
                  className={iconButton}
                  aria-label={`${label}: yuqoriga`}
                >
                  <ChevronUpIcon className="text-sm" />
                </button>
                <button
                  type="button"
                  onClick={() => moveSection(i, 1)}
                  disabled={i === theme.sections_order.length - 1}
                  className={iconButton}
                  aria-label={`${label}: pastga`}
                >
                  <ChevronDownIcon className="text-sm" />
                </button>
              </div>

              {block && isOpen && (
                <div className="space-y-4 border-t border-white/10 p-3.5">
                  <BlockEditor
                    block={block}
                    patch={(update) => patchBlock(block.id, update)}
                    categories={categories}
                    products={products}
                  />
                  {confirmId === block.id ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="mr-auto">Blok o&apos;chirilsinmi?</span>
                      <button
                        type="button"
                        onClick={() => setConfirmId(null)}
                        className="min-h-[40px] rounded-lg border border-white/10 px-3 text-xs font-semibold"
                      >
                        Yo&apos;q
                      </button>
                      <button
                        type="button"
                        onClick={() => removeBlock(block.id)}
                        className="min-h-[40px] rounded-lg bg-rose-600 px-3 text-xs font-bold text-white"
                      >
                        Ha, o&apos;chirish
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmId(block.id)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-semibold text-rose-300 hover:text-rose-200"
                    >
                      <TrashIcon /> Blokni o&apos;chirish
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
