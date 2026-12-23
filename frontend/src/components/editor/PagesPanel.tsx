import { useState } from 'react';
import { TextField } from '@/components/constructor/controls';
import {
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  HomeIcon,
  PlusIcon,
  TrashIcon,
} from '@/components/ui/icons';
import { MAX_BLOCKS, type PageId } from '@/data/shopBlocks';
import {
  HOME_TITLE,
  MAX_PAGES,
  MAX_PAGE_TITLE,
  findPage,
  hasVisibleBlocks,
  pagePresets,
  type PagePreset,
} from '@/data/shopPages';
import type { Product, ThemeConfig } from '@/types';
import { SortableList, SortableRow } from './SortableList';

const actionButton =
  'inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 px-3 text-sm font-semibold transition hover:bg-white/5 disabled:opacity-40';

/** Do'kon sahifalari: ro'yxat va menyu tartibi, ochiq sahifa sozlamasi, yangi sahifa. */
export function PagesPanel({
  config,
  products,
  pageId,
  onOpen,
  onMove,
  onToggleMenu,
  onRename,
  onDuplicate,
  onRemove,
  onCreate,
}: {
  config: ThemeConfig;
  products: Product[];
  pageId: PageId;
  onOpen: (id: PageId) => void;
  onMove: (from: number, to: number) => void;
  onToggleMenu: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onDuplicate: (id: string) => void;
  onRemove: (id: string) => void;
  onCreate: (title: string, preset?: PagePreset) => void;
}) {
  const [ownTitle, setOwnTitle] = useState('');
  const pages = config.pages ?? [];
  const page = findPage(config, pageId);
  const isFull = pages.length >= MAX_PAGES;
  const blocksLeft = MAX_BLOCKS - (config.blocks?.length ?? 0);

  return (
    <>
      <div>
        <button
          type="button"
          onClick={() => onOpen(null)}
          aria-current={page ? undefined : 'page'}
          className={`mb-1.5 flex h-[46px] w-full items-center rounded-xl border bg-zinc-950/60 text-left text-sm font-semibold ${
            page ? 'border-white/10' : 'border-[#2AA3AD]'
          }`}
        >
          <span className="grid w-11 place-items-center text-lg text-zinc-400">
            <HomeIcon />
          </span>
          {HOME_TITLE}
        </button>
        <SortableList
          onMove={onMove}
          items={pages.map((p) => ({
            id: p.id,
            label: p.title,
            selected: p.id === pageId,
            content: (
              <SortableRow
                label={p.title || 'Nomsiz sahifa'}
                issue={
                  hasVisibleBlocks(config, p, products) ? null : "To'ldirilmagan, menyuda chiqmaydi"
                }
                hidden={!p.in_menu}
                toggleLabel={`${p.title}: ${p.in_menu ? 'menyudan olish' : 'menyuda ko‘rsatish'}`}
                toggleIcon={p.in_menu ? <EyeIcon /> : <EyeOffIcon />}
                onSelect={() => onOpen(p.id)}
                onToggle={() => onToggleMenu(p.id)}
              />
            ),
          }))}
        />
        {pages.length > 0 && (
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            Ko&apos;zcha sahifani menyudan oladi, havolasi esa ishlab turadi.
          </p>
        )}
      </div>

      {page && (
        <section aria-label="Ochiq sahifa" className="space-y-3 border-t border-white/10 pt-4">
          <TextField
            label="Sahifa nomi"
            value={page.title}
            onChange={(title) => onRename(page.id, title.slice(0, MAX_PAGE_TITLE))}
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={isFull || page.sections_order.length > blocksLeft}
              onClick={() => onDuplicate(page.id)}
              className={actionButton}
            >
              <CopyIcon /> Nusxa olish
            </button>
            <button
              type="button"
              onClick={() => onRemove(page.id)}
              className={`${actionButton} text-rose-300`}
            >
              <TrashIcon /> Sahifani o&apos;chirish
            </button>
          </div>
        </section>
      )}

      <section aria-label="Yangi sahifa" className="space-y-2.5 border-t border-white/10 pt-4">
        <h3 className="text-sm font-bold">Yangi sahifa</h3>
        {isFull ? (
          <p className="text-sm text-zinc-300">Eng ko&apos;pi {MAX_PAGES} ta sahifa qo&apos;shiladi.</p>
        ) : (
          <>
            <div className="grid gap-2">
              {pagePresets.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => onCreate(preset.title, preset)}
                  className="flex min-h-[56px] items-center gap-3 rounded-xl border border-white/10 bg-zinc-950/60 px-3.5 py-2 text-left transition hover:border-[#2AA3AD]"
                >
                  <PlusIcon className="shrink-0 text-zinc-400" />
                  <span>
                    <span className="block text-sm font-bold">{preset.title}</span>
                    <span className="block text-xs text-zinc-400">{preset.hint}</span>
                  </span>
                </button>
              ))}
            </div>
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const title = ownTitle.trim();
                if (!title) return;
                onCreate(title.slice(0, MAX_PAGE_TITLE));
                setOwnTitle('');
              }}
            >
              <div className="min-w-0 flex-1">
                <TextField
                  label="Yoki o'z sahifangiz"
                  value={ownTitle}
                  onChange={setOwnTitle}
                  placeholder="Masalan: Hamkorlarga"
                />
              </div>
              <button
                type="submit"
                disabled={!ownTitle.trim()}
                className="min-h-[44px] shrink-0 rounded-xl bg-[#1A6B72] px-4 text-sm font-bold text-white disabled:opacity-40"
              >
                Yaratish
              </button>
            </form>
          </>
        )}
      </section>
    </>
  );
}
