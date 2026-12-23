import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ApiError, fetchStorefront } from '@/api/client';
import { BlockPicker } from '@/components/constructor/BlockPicker';
import { ThemeTab } from '@/components/constructor/tabs/ThemeTab';
import { PagesPanel } from '@/components/editor/PagesPanel';
import { SectionFrame } from '@/components/editor/SectionFrame';
import { SectionOrder } from '@/components/editor/SectionOrder';
import { SectionSettings } from '@/components/editor/SectionSettings';
import { usePageDraft } from '@/components/editor/usePageDraft';
import { EditingContext, type StorefrontEditing } from '@/components/storefront/editing';
import { StorefrontView } from '@/components/storefront/StorefrontView';
import { BottomSheet } from '@/components/ui/BottomSheet';
import {
  ArrowLeftIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  LayersIcon,
  PagesIcon,
  PaletteIcon,
  PencilIcon,
  PlusIcon,
  RedoIcon,
  SlidersIcon,
  TrashIcon,
  UndoIcon,
  XIcon,
} from '@/components/ui/icons';
import { ThemeProvider } from '@/context/ThemeContext';
import {
  MAX_BLOCKS,
  addBlocks,
  blockSectionId,
  createBlock,
  findBlock,
  getBlockIssue,
  getLayout,
  getSectionLabel,
  insertBlockAt,
  moveItem,
  moveSection,
  removeBlock,
  toggleSection,
  type PageId,
} from '@/data/shopBlocks';
import {
  HOME_TITLE,
  addPage,
  createPageId,
  duplicatePage,
  findPage,
  patchPage,
  removePage,
  shopPath,
  type PagePreset,
} from '@/data/shopPages';
import { normalizeShop } from '@/data/shopStore';
import { applyTemplate } from '@/data/shopTemplates';
import { resolveAppRole } from '@/utils/role';
import type { BlockType, Category, Product, SectionId, Shop, ShopBlock } from '@/types';

type Panel = 'settings' | 'pages' | 'order' | 'design' | 'add';
type Device = 'phone' | 'desktop';

interface Toast {
  text: string;
  action?: { label: string; onClick: () => void };
  link?: { label: string; to: string };
}

/** Dizaynlardan birini tanlamasdan oynani yopib bo'lmaydi. */
const ignoreClose = () => {};

const darkSheet = {
  '--shop-bg': '#18181B',
  '--shop-text': '#F4F4F5',
  '--shop-border': 'rgba(255, 255, 255, 0.1)',
} as React.CSSProperties;

const headerButton =
  'grid h-11 w-11 shrink-0 place-items-center rounded-xl text-lg text-zinc-200 transition hover:bg-white/10 disabled:opacity-30';

function BarButton({
  icon,
  label,
  onClick,
  disabled = false,
  active = false,
  danger = false,
  compact = false,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  danger?: boolean;
  /** Faqat belgi: telefon ekraniga hamma amallar sig'ishi uchun. */
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active || undefined}
      className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-xl text-lg transition hover:bg-white/10 disabled:opacity-30 ${
        compact ? 'w-11 shrink-0' : 'min-w-0 flex-1'
      } ${
        danger ? 'text-rose-300' : active ? 'bg-[#1A6B72] text-white' : 'text-zinc-200'
      }`}
    >
      {icon}
      <span
        className={
          compact ? 'sr-only' : 'max-w-full truncate text-xs font-semibold leading-snug'
        }
      >
        {label}
      </span>
    </button>
  );
}

interface Catalog {
  shop: Shop;
  categories: Category[];
  products: Product[];
}

function useCatalog(slug: string) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setError('');
    fetchStorefront(slug)
      .then((res) => {
        if (!active) return;
        setCatalog({
          shop: normalizeShop(res.shop),
          categories: res.categories,
          products: res.products.map((p) => ({
            ...p,
            price: Number(p.price),
            compare_at_price: p.compare_at_price != null ? Number(p.compare_at_price) : null,
          })),
        });
      })
      .catch((e) => {
        if (active) setError(e instanceof ApiError ? e.message : "Internetga ulanib bo'lmadi");
      });
    return () => {
      active = false;
    };
  }, [slug, attempt]);

  return { catalog, error, retry: () => setAttempt((n) => n + 1) };
}

export default function PageEditor() {
  const { slug = '' } = useParams<{ slug: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { catalog, error: catalogError, retry: retryCatalog } = useCatalog(slug);
  const page = usePageDraft(slug);
  const { config, update } = page;

  const [openPageId, setOpenPageId] = useState<PageId>(null);
  const [selected, setSelected] = useState<SectionId | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [insertAt, setInsertAt] = useState<number | null>(null);
  const [device, setDevice] = useState<Device>('phone');
  const [previewing, setPreviewing] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [leaving, setLeaving] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLElement>(null);

  useEffect(() => {
    resolveAppRole(location.search, 'seller');
  }, [location.search]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const products = useMemo(() => catalog?.products ?? [], [catalog]);
  const blocks = config.blocks ?? [];
  const isFull = blocks.length >= MAX_BLOCKS;
  // "Orqaga" bosilganda ochiq sahifa yoki tanlangan blok yo'qolgan bo'lishi mumkin
  const openedPage = findPage(config, openPageId);
  const pageId: PageId = openedPage?.id ?? null;
  const layout = getLayout(config, pageId);
  const current = selected && layout.order.includes(selected) ? selected : null;
  const currentIndex = current ? layout.order.indexOf(current) : -1;
  const currentBlock = current ? findBlock(blocks, current) : undefined;
  const currentHidden = Boolean(current && layout.hidden.includes(current));
  const currentLabel = current ? getSectionLabel(current, currentBlock) : '';
  const activePanel = panel === 'settings' && !current ? null : panel;
  /** Kompyuterda yon panel doim ochiq turadi. */
  const shownPanel: Panel = activePanel ?? (current ? 'settings' : 'order');

  useEffect(() => {
    panelRef.current?.scrollTo(0, 0);
  }, [shownPanel, current]);

  const scrollToSection = (id: SectionId, focusText = false) =>
    requestAnimationFrame(() => {
      const el = document.getElementById(`section-${id}`);
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      if (focusText) el?.querySelector<HTMLElement>('.editable-text')?.focus({ preventScroll: true });
    });

  const select = (id: SectionId | null) => {
    setSelected(id);
    setPanel((p) => (p === 'settings' && id ? p : null));
  };

  const openPage = (id: PageId) => {
    if (id === pageId) return;
    setOpenPageId(id);
    setSelected(null);
    setInsertAt(null);
    canvasRef.current?.scrollTo(0, 0);
  };

  const showNewPage = (id: string) => {
    openPage(id);
    setPanel(null);
  };

  const createPage = (title: string, preset?: PagePreset) => {
    const id = createPageId(title, config.pages ?? []);
    update((c) => addPage(c, id, title, preset));
    showNewPage(id);
  };

  const copyPage = (id: string) => {
    const newId = createPageId(id, config.pages ?? []);
    update((c) => duplicatePage(c, id, newId));
    showNewPage(newId);
  };

  const deletePage = (id: string) => {
    update((c) => removePage(c, id));
    openPage(null);
    setToast({
      text: "Sahifa o'chirildi",
      action: {
        label: 'Qaytarish',
        onClick: () => {
          page.undo();
          setOpenPageId(id);
          setToast(null);
        },
      },
    });
  };

  const openPanel = (next: Panel) => {
    if (next === 'add') setInsertAt(null);
    setPanel((p) => (p === next ? null : next));
    if (next === 'settings' && current) scrollToSection(current);
  };

  const addBlock = (type: BlockType) => {
    const block = createBlock(type, blocks);
    const id = blockSectionId(block.id);
    update((c) =>
      insertAt === null && pageId === null
        ? addBlocks(c, [block])
        : insertBlockAt(c, block, insertAt ?? layout.order.length, pageId),
    );
    const writable = type === 'text' || type === 'button';
    setSelected(id);
    setPanel(writable ? null : 'settings');
    scrollToSection(id, writable);
  };

  const move = (from: number, to: number) => {
    const id = layout.order[from];
    update((c) => moveSection(c, from, to, pageId));
    if (id === current) scrollToSection(id);
  };

  const duplicate = (block: ShopBlock) => {
    const copy: ShopBlock = { ...structuredClone(block), id: createBlock(block.type, blocks).id };
    update((c) => insertBlockAt(c, copy, currentIndex + 1, pageId));
    setSelected(blockSectionId(copy.id));
    scrollToSection(blockSectionId(copy.id));
  };

  const remove = (block: ShopBlock) => {
    update((c) => removeBlock(c, block.id, pageId));
    select(null);
    setToast({
      text: "Blok o'chirildi",
      action: {
        label: 'Qaytarish',
        onClick: () => {
          page.undo();
          setToast(null);
        },
      },
    });
  };

  const handlePublish = async () => {
    if (!(await page.publish())) return;
    const hiddenSections = new Set(
      [config, ...(config.pages ?? [])].flatMap((p) => p.sections_hidden ?? []),
    );
    const incomplete = blocks.filter(
      (b) =>
        !hiddenSections.has(blockSectionId(b.id)) && getBlockIssue(b, products),
    ).length;
    setToast({
      text: incomplete
        ? `Chop etildi. ${incomplete} ta blok to'ldirilmagan, xaridorga ko'rinmaydi`
        : 'Chop etildi',
      link: { label: "Do'konni ko'rish", to: shopPath(slug, pageId) },
    });
  };

  const handleBack = async () => {
    setLeaving(true);
    const saved = await page.flush();
    setLeaving(false);
    const leave = () => navigate(`/constructor/${slug}`);
    if (saved) leave();
    else {
      setToast({
        text: "Oxirgi o'zgarishlar saqlanmadi",
        action: { label: 'Baribir chiqish', onClick: leave },
      });
    }
  };

  const { undo, redo } = page;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      // Matn yozilayotganda brauzerning o'z "orqaga"si ishlaydi
      if (el.isContentEditable || el.closest?.('input, textarea, select')) return;
      if (e.key === 'Escape') setSelected(null);
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo]);

  const loadError = page.loadError || catalogError;
  if (loadError || !page.loaded || !catalog) {
    return (
      <div className="grid min-h-[100dvh] place-items-center bg-[#09090B] px-6 text-center text-zinc-100">
        {loadError ? (
          <div className="max-w-xs">
            <h1 className="text-lg font-extrabold">Tahrirxona ochilmadi</h1>
            <p role="alert" className="mt-2 text-sm text-zinc-300">
              {loadError}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Link
                to={`/constructor/${slug}`}
                className="inline-flex min-h-[44px] items-center rounded-xl border border-white/20 px-4 text-sm font-semibold"
              >
                Konstruktorga
              </Link>
              <button
                type="button"
                onClick={() => {
                  if (page.loadError) page.retryLoad();
                  if (catalogError) retryCatalog();
                }}
                className="min-h-[44px] rounded-xl bg-[#1A6B72] px-4 text-sm font-bold text-white"
              >
                Qayta urinish
              </button>
            </div>
          </div>
        ) : (
          <p role="status" className="text-sm text-zinc-400">
            Yuklanmoqda...
          </p>
        )}
      </div>
    );
  }

  const { shop, categories } = catalog;

  const editing: StorefrontEditing = {
    update,
    frame: (id, node) => {
      const block = findBlock(blocks, id);
      const index = layout.order.indexOf(id);
      return (
        <SectionFrame
          id={id}
          label={getSectionLabel(id, block)}
          selected={current === id}
          hidden={layout.hidden.includes(id)}
          issue={block ? getBlockIssue(block, products) : null}
          canInsert={!isFull}
          onSelect={() => select(id)}
          onOpenSettings={() => setPanel('settings')}
          onInsert={(offset) => {
            setInsertAt(index + offset);
            setPanel('add');
          }}
        >
          {node}
        </SectionFrame>
      );
    },
    emptyPage: (
      <div className="px-4 pt-6">
        <button
          type="button"
          onClick={() => openPanel('add')}
          className="grid min-h-[140px] w-full place-items-center rounded-[var(--shop-radius)] border border-dashed border-[var(--shop-muted)] p-4 text-center text-sm font-semibold text-[var(--shop-muted)]"
        >
          Sahifa hali bo&apos;sh. Birinchi blokni qo&apos;shing
        </button>
      </div>
    ),
  };

  const canvas = (
    <ThemeProvider theme={config}>
      <StorefrontView
        shop={shop}
        categories={categories}
        products={products}
        interactive={false}
        responsiveDesktop={device === 'desktop'}
        pageId={pageId}
        onOpenPage={openPage}
      />
    </ThemeProvider>
  );

  const actions = current && (
    <>
      <BarButton
        icon={<SlidersIcon />}
        label="Sozlash"
        active={activePanel === 'settings'}
        onClick={() => openPanel('settings')}
      />
      <BarButton
        compact
        icon={<ChevronUpIcon />}
        label="Tepaga"
        disabled={currentIndex === 0}
        onClick={() => move(currentIndex, currentIndex - 1)}
      />
      <BarButton
        compact
        icon={<ChevronDownIcon />}
        label="Pastga"
        disabled={currentIndex === layout.order.length - 1}
        onClick={() => move(currentIndex, currentIndex + 1)}
      />
      {currentBlock && (
        <BarButton
          icon={<CopyIcon />}
          label="Nusxa"
          disabled={isFull}
          onClick={() => duplicate(currentBlock)}
        />
      )}
      <BarButton
        icon={currentHidden ? <EyeIcon /> : <EyeOffIcon />}
        label={currentHidden ? "Ko'rsatish" : 'Yashirish'}
        onClick={() => update((c) => toggleSection(c, current, pageId))}
      />
      {currentBlock && (
        <BarButton
          icon={<TrashIcon />}
          label="O'chirish"
          danger
          onClick={() => remove(currentBlock)}
        />
      )}
    </>
  );

  const panelTitle: Record<Panel, string> = {
    settings: currentLabel,
    pages: 'Sahifalar',
    order: "Bo'limlar tartibi",
    design: 'Dizayn',
    add: 'Qaysi blokni qo‘shamiz?',
  };

  const status = page.saveError
    ? 'Saqlanmadi'
    : page.saveState === 'saving'
      ? 'Saqlanmoqda...'
      : page.hasChanges
        ? 'Qoralama saqlandi'
        : 'Chop etilgan';

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#09090B] text-zinc-100">
      <header className="flex shrink-0 items-center gap-1 border-b border-white/10 px-2 py-1.5 lg:gap-2 lg:px-4">
        <button
          type="button"
          onClick={handleBack}
          disabled={leaving}
          aria-label="Konstruktorga qaytish"
          className={headerButton}
        >
          <ArrowLeftIcon />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-extrabold">
            <span className="sr-only">Tahrirxona: </span>
            {openedPage ? openedPage.title || 'Nomsiz sahifa' : HOME_TITLE}
          </h1>
          <p
            role="status"
            className={`truncate text-xs ${page.saveError ? 'text-rose-300' : 'text-zinc-400'}`}
          >
            {status}
          </p>
        </div>
        <div role="group" aria-label="Qurilma" className="mr-2 hidden gap-1 lg:flex">
          {(['phone', 'desktop'] as const).map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={device === d}
              onClick={() => setDevice(d)}
              className={`min-h-[44px] rounded-xl px-3.5 text-sm font-semibold transition ${
                device === d ? 'bg-white/15 text-white' : 'text-zinc-300 hover:bg-white/5'
              }`}
            >
              {d === 'phone' ? 'Telefon' : 'Kompyuter'}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setPreviewing((v) => !v)}
          aria-pressed={previewing}
          className="mr-2 hidden min-h-[44px] items-center gap-2 rounded-xl px-3.5 text-sm font-semibold text-zinc-200 hover:bg-white/10 lg:inline-flex"
        >
          {previewing ? <PencilIcon /> : <EyeIcon />}
          {previewing ? 'Tahrirlash' : "Ko'rish"}
        </button>
        <button
          type="button"
          onClick={page.undo}
          disabled={!page.canUndo}
          aria-label="Orqaga qaytarish"
          className={headerButton}
        >
          <UndoIcon />
        </button>
        <button
          type="button"
          onClick={page.redo}
          disabled={!page.canRedo}
          aria-label="Oldinga qaytarish"
          className={headerButton}
        >
          <RedoIcon />
        </button>
        <button
          type="button"
          onClick={handlePublish}
          disabled={!page.hasChanges || page.publishing}
          className="min-h-[44px] shrink-0 rounded-xl bg-[#1A6B72] px-3.5 text-sm font-bold text-white transition hover:bg-[#22838B] disabled:bg-zinc-800 disabled:text-zinc-400"
        >
          {page.publishing ? 'Chop etilmoqda' : 'Chop etish'}
        </button>
      </header>

      {page.saveError && !page.conflict && (
        <div
          role="alert"
          className="flex shrink-0 items-center justify-between gap-3 bg-rose-950 px-4 py-2 text-sm text-rose-100"
        >
          <span>O&apos;zgarishlar saqlanmadi: {page.saveError}</span>
          <button
            type="button"
            onClick={page.flush}
            className="min-h-[40px] shrink-0 rounded-lg border border-rose-300/50 px-3 text-xs font-bold"
          >
            Qayta urinish
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <main
          ref={canvasRef}
          className="editor-canvas min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-zinc-900 lg:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) select(null);
          }}
        >
          <div
            className={`mx-auto flex min-h-full w-full flex-col lg:min-h-0 lg:overflow-hidden lg:rounded-2xl ${
              device === 'desktop' ? 'lg:max-w-[920px]' : 'lg:max-w-[400px]'
            }`}
          >
            {previewing ? (
              // React 18 turlarida `inert` yo'q, brauzerlar esa qo'llaydi
              <div className="flex grow flex-col" {...{ inert: '' }}>
                {canvas}
              </div>
            ) : (
              <EditingContext.Provider value={editing}>{canvas}</EditingContext.Provider>
            )}
          </div>
        </main>

        {!previewing && (
          <aside
            aria-label={panelTitle[shownPanel]}
            className={`${
              activePanel ? 'flex h-[54dvh]' : 'hidden'
            } shrink-0 flex-col border-t border-white/10 bg-zinc-900 lg:flex lg:h-auto lg:w-[400px] lg:border-l lg:border-t-0`}
          >
            <div className="hidden shrink-0 gap-1 border-b border-white/10 p-2 lg:flex">
              <BarButton
                icon={<PagesIcon />}
                label="Sahifalar"
                active={shownPanel === 'pages'}
                onClick={() => setPanel('pages')}
              />
              <BarButton
                icon={<LayersIcon />}
                label="Tartib"
                active={shownPanel === 'order'}
                onClick={() => setPanel('order')}
              />
              <BarButton
                icon={<PlusIcon />}
                label="Blok qo'shish"
                active={shownPanel === 'add'}
                disabled={isFull}
                onClick={() => openPanel('add')}
              />
              <BarButton
                icon={<PaletteIcon />}
                label="Dizayn"
                active={shownPanel === 'design'}
                onClick={() => setPanel('design')}
              />
            </div>
            <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-3">
              <h2 className="truncate text-base font-extrabold">{panelTitle[shownPanel]}</h2>
              <button
                type="button"
                onClick={() => setPanel(null)}
                aria-label="Panelni yopish"
                className={`${headerButton} -mr-2 lg:hidden`}
              >
                <XIcon />
              </button>
            </div>
            {shownPanel === 'settings' && (
              <div className="hidden shrink-0 gap-1 border-b border-white/10 px-2 py-2 lg:flex">
                {actions}
              </div>
            )}
            <div
              ref={panelRef}
              className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pb-6 pt-3"
            >
              {shownPanel === 'settings' && current && (
                <SectionSettings
                  section={current}
                  config={config}
                  shop={shop}
                  categories={categories}
                  products={products}
                  update={update}
                />
              )}
              {shownPanel === 'pages' && (
                <PagesPanel
                  config={config}
                  products={products}
                  pageId={pageId}
                  onOpen={openPage}
                  onMove={(from, to) =>
                    update((c) => ({ ...c, pages: moveItem(c.pages ?? [], from, to) }))
                  }
                  onToggleMenu={(id) =>
                    update((c) => patchPage(c, id, { in_menu: !findPage(c, id)?.in_menu }))
                  }
                  onRename={(id, title) =>
                    update((c) => patchPage(c, id, { title }), `page.${id}.title`)
                  }
                  onDuplicate={copyPage}
                  onRemove={deletePage}
                  onCreate={createPage}
                />
              )}
              {shownPanel === 'order' && (
                <>
                  <p className="text-sm text-zinc-300">
                    {layout.order.length
                      ? "Chap tomonidagi nuqtalardan ushlab suring. Ko'zcha bo'limni xaridordan yashiradi."
                      : "Bu sahifada hali blok yo'q."}
                  </p>
                  <SectionOrder
                    layout={layout}
                    blocks={blocks}
                    products={products}
                    selected={current}
                    onSelect={(id) => {
                      select(id);
                      scrollToSection(id);
                    }}
                    onMove={move}
                    onToggle={(id) => update((c) => toggleSection(c, id, pageId))}
                  />
                  {page.hasChanges && (
                    <button
                      type="button"
                      onClick={() => {
                        page.revertToPublished();
                        select(null);
                        setToast({
                          text: 'Chop etilgan holat qaytdi',
                          action: {
                            label: 'Bekor qilish',
                            onClick: () => {
                              page.undo();
                              setToast(null);
                            },
                          },
                        });
                      }}
                      className="min-h-[44px] w-full rounded-xl border border-white/15 text-sm font-semibold text-zinc-200 hover:bg-white/5"
                    >
                      Qoralamani tashlab, chop etilganiga qaytish
                    </button>
                  )}
                </>
              )}
              {shownPanel === 'design' && (
                <ThemeTab
                  theme={config}
                  categoryType={shop.category_type}
                  appliedTemplate={null}
                  onApplyTemplate={(template) => {
                    const next = applyTemplate(config, template, products);
                    update(() => next);
                  }}
                  onUndoTemplate={page.undo}
                  patchTheme={(change) =>
                    update((c) => ({ ...c, theme: { ...c.theme, ...change } }), 'theme')
                  }
                  stylesEnabled
                />
              )}
              {shownPanel === 'add' && <BlockPicker onPick={addBlock} />}
            </div>
          </aside>
        )}

        {activePanel === null && (
          <nav
            aria-label="Tahrirlash amallari"
            className="flex shrink-0 gap-0.5 border-t border-white/10 bg-zinc-900 px-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] pt-1.5 lg:hidden"
          >
            {previewing ? (
              <BarButton
                icon={<PencilIcon />}
                label="Tahrirlashga qaytish"
                onClick={() => setPreviewing(false)}
              />
            ) : (
              (actions ? (
                <>
                  {actions}
                  <BarButton
                    compact
                    icon={<XIcon />}
                    label="Tanlovni bekor qilish"
                    onClick={() => select(null)}
                  />
                </>
              ) : (
                <>
                  <BarButton
                    icon={<PagesIcon />}
                    label="Sahifalar"
                    onClick={() => openPanel('pages')}
                  />
                  <BarButton
                    icon={<PlusIcon />}
                    label="Blok"
                    disabled={isFull}
                    onClick={() => openPanel('add')}
                  />
                  <BarButton
                    icon={<LayersIcon />}
                    label="Tartib"
                    onClick={() => openPanel('order')}
                  />
                  <BarButton
                    icon={<PaletteIcon />}
                    label="Dizayn"
                    onClick={() => openPanel('design')}
                  />
                  <BarButton
                    icon={<EyeIcon />}
                    label="Ko'rish"
                    onClick={() => setPreviewing(true)}
                  />
                </>
              ))
            )}
          </nav>
        )}
      </div>

      {toast && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-900 shadow-2xl lg:bottom-8"
        >
          <span>{toast.text}</span>
          {toast.action && (
            <button
              type="button"
              onClick={toast.action.onClick}
              className="min-h-[44px] shrink-0 font-bold text-[#1A6B72] underline underline-offset-4"
            >
              {toast.action.label}
            </button>
          )}
          {toast.link && (
            <Link
              to={toast.link.to}
              className="inline-flex min-h-[44px] shrink-0 items-center font-bold text-[#1A6B72] underline underline-offset-4"
            >
              {toast.link.label}
            </Link>
          )}
        </div>
      )}

      <BottomSheet
        open={page.conflict}
        onClose={ignoreClose}
        ariaLabelledBy="conflict-title"
        style={darkSheet}
      >
        <div className="space-y-3 p-5">
          <h2 id="conflict-title" className="text-lg font-extrabold">
            Dizayn boshqa joyda o&apos;zgargan
          </h2>
          <p className="text-sm leading-relaxed text-zinc-300">
            Do&apos;kon dizayni Konstruktorda yoki boshqa qurilmada saqlangan. Qaysi biri bilan davom
            etasiz?
          </p>
          {page.saveError && (
            <p role="alert" className="text-sm text-rose-300">
              {page.saveError}
            </p>
          )}
          <button
            type="button"
            onClick={() => page.resolveConflict('published')}
            className="min-h-[48px] w-full rounded-xl bg-[#1A6B72] px-4 text-sm font-bold text-white"
          >
            Do&apos;kondagi yangi dizayn
          </button>
          <button
            type="button"
            onClick={() => page.resolveConflict('mine')}
            className="min-h-[48px] w-full rounded-xl border border-white/20 px-4 text-sm font-semibold"
          >
            Mening qoralamam
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}
