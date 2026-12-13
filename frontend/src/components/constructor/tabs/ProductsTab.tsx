import { ImageUpload } from '@/components/constructor/controls';
import { formatPrice } from '@/data/mock';
import { CheckIcon, PlusIcon, SearchIcon, XIcon } from '@/components/ui/icons';
import type { Category, Product } from '@/types';

export interface ProductsTabProps {
  effectivePlan: string;
  categories: Category[];
  products: Product[];
  catName: string;
  catEmoji: string;
  catSaving: boolean;
  setCatName: (v: string) => void;
  setCatEmoji: (v: string) => void;
  handleAddCategory: () => void;
  handleDeleteCategory: (id: number) => void;
  editingProductId: number | null;
  prodName: string;
  prodPrice: string;
  prodComparePrice: string;
  prodUnit: string;
  prodDesc: string;
  prodImg: string;
  prodCatId: number | null;
  prodSaving: boolean;
  prodMsg: string;
  prodSearch: string;
  prodFilterCat: number | 'all' | 'none';
  setProdName: (v: string) => void;
  setProdPrice: (v: string) => void;
  setProdComparePrice: (v: string) => void;
  setProdUnit: (v: string) => void;
  setProdDesc: (v: string) => void;
  setProdImg: (v: string) => void;
  setProdCatId: (v: number | null) => void;
  setProdSearch: (v: string) => void;
  setProdFilterCat: (v: number | 'all' | 'none') => void;
  resetProductForm: () => void;
  startEditProduct: (p: Product) => void;
  handleSaveProduct: () => void;
  handleToggleProductAvail: (p: Product) => void;
  handleDeleteProduct: (id: number) => void;
  onGoToPlanTab: () => void;
}

export function ProductsTab(props: ProductsTabProps) {
  const {
    effectivePlan,
    categories,
    products,
    catName,
    catEmoji,
    catSaving,
    setCatName,
    setCatEmoji,
    handleAddCategory,
    handleDeleteCategory,
    editingProductId,
    prodName,
    prodPrice,
    prodComparePrice,
    prodUnit,
    prodDesc,
    prodImg,
    prodCatId,
    prodSaving,
    prodMsg,
    prodSearch,
    prodFilterCat,
    setProdName,
    setProdPrice,
    setProdComparePrice,
    setProdUnit,
    setProdDesc,
    setProdImg,
    setProdCatId,
    setProdSearch,
    setProdFilterCat,
    resetProductForm,
    startEditProduct,
    handleSaveProduct,
    handleToggleProductAvail,
    handleDeleteProduct,
    onGoToPlanTab,
  } = props;
  const setTab = (_t: string) => onGoToPlanTab();
  const q = prodSearch.trim().toLowerCase();
  const filteredProducts = products.filter((p) => {
    if (prodFilterCat === 'none' && p.category_id != null) return false;
    if (typeof prodFilterCat === 'number' && p.category_id !== prodFilterCat) return false;
    if (q && !`${p.name} ${p.description ?? ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
  return (
    <>
                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-zinc-950/60 px-3.5 py-2.5 text-xs">
                  <span>
                    Holat: <strong className="uppercase text-indigo-400">{effectivePlan}</strong>
                  </span>
                  <span className="text-zinc-400 tabular-nums">
                    Mahsulotlar: <strong className="text-white">{products.length}</strong>
                    {effectivePlan === 'free' ? ' / 10 (bepul)' : ' (cheksiz)'}
                  </span>
                </div>

                {prodMsg && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                    <span>{prodMsg}</span>
                    {prodMsg.toLowerCase().includes('pro') && (
                      <button
                        type="button"
                        onClick={() => setTab('bot')}
                        className="rounded-lg bg-indigo-500 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-400"
                      >
                        PRO ga o'tish
                      </button>
                    )}
                  </div>
                )}

                {/* Kategoriyalar boshqaruvi */}
                <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/50 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Kategoriyalar ({categories.length})
                  </p>
                  {categories.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {categories.map((c) => (
                        <span
                          key={c.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-zinc-900 px-3 py-1 text-xs font-semibold text-zinc-200"
                        >
                          <span>
                            {c.emoji ? `${c.emoji} ` : ''}
                            {c.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(c.id)}
                            className="text-zinc-400 transition hover:text-rose-400"
                            aria-label={`${c.name} kategoriyasini o'chirish`}
                          >
                            <XIcon className="text-[11px]" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      value={catEmoji}
                      onChange={(e) => setCatEmoji(e.target.value)}
                      placeholder="🎂"
                      maxLength={4}
                      className="w-12 rounded-xl border border-white/10 bg-zinc-900 px-2 py-2 text-center text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <input
                      value={catName}
                      onChange={(e) => setCatName(e.target.value)}
                      placeholder="Yangi kategoriya nomi"
                      className="flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <button
                      type="button"
                      disabled={!catName.trim() || catSaving}
                      onClick={handleAddCategory}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-zinc-800 px-3 py-2 text-xs font-bold text-white transition hover:bg-zinc-700 disabled:opacity-40"
                    >
                      <PlusIcon className="text-xs" /> Qo'shish
                    </button>
                  </div>
                </div>

                {/* Mahsulot qo'shish / tahrirlash */}
                <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/50 p-3.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      {editingProductId !== null ? 'Mahsulotni tahrirlash' : "Yangi mahsulot qo'shish"}
                    </p>
                    {editingProductId !== null && (
                      <button
                        type="button"
                        onClick={resetProductForm}
                        className="text-xs font-semibold text-zinc-400 hover:text-white"
                      >
                        Bekor qilish
                      </button>
                    )}
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <input
                      value={prodName}
                      onChange={(e) => setProdName(e.target.value)}
                      placeholder="Nomi (masalan, Medovik 1.5 kg)"
                      className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <input
                      type="number"
                      min={1}
                      value={prodPrice}
                      onChange={(e) => setProdPrice(e.target.value)}
                      placeholder="Narxi (so'm)"
                      className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <input
                      type="number"
                      min={1}
                      value={prodComparePrice}
                      onChange={(e) => setProdComparePrice(e.target.value)}
                      placeholder="Eski narx (chegirma, ixtiyoriy)"
                      className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <input
                      value={prodUnit}
                      onChange={(e) => setProdUnit(e.target.value)}
                      placeholder="Birlik (1 kg, 1 dona)"
                      className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <select
                      value={prodCatId ?? ''}
                      onChange={(e) =>
                        setProdCatId(e.target.value ? Number(e.target.value) : null)
                      }
                      className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    >
                      <option value="">— Kategoriyasiz —</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.emoji ? `${c.emoji} ` : ''}
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    value={prodDesc}
                    onChange={(e) => setProdDesc(e.target.value)}
                    rows={2}
                    placeholder="Qisqa tavsif (ixtiyoriy)"
                    className="w-full resize-none rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                  />
                  <ImageUpload
                    label="Mahsulot rasmi (WebP ≤ 150 KB)"
                    value={prodImg}
                    onChange={setProdImg}
                  />
                  <button
                    type="button"
                    disabled={prodSaving}
                    onClick={handleSaveProduct}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-400 disabled:opacity-50"
                  >
                    {editingProductId !== null ? (
                      <>
                        <CheckIcon className="text-xs" /> O'zgarishni saqlash
                      </>
                    ) : (
                      <>
                        <PlusIcon className="text-xs" /> Mahsulot qo'shish
                      </>
                    )}
                  </button>
                </div>

                <div className="space-y-2.5">
                  {products.length > 0 && (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <div className="relative flex-1">
                        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-zinc-500" />
                        <input
                          type="search"
                          value={prodSearch}
                          onChange={(e) => setProdSearch(e.target.value)}
                          placeholder="Mahsulotlardan qidirish..."
                          className="w-full rounded-xl border border-white/10 bg-zinc-950/70 py-2 pl-8 pr-3 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-indigo-400"
                        />
                      </div>
                      <select
                        value={String(prodFilterCat)}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === 'all' || v === 'none') setProdFilterCat(v);
                          else setProdFilterCat(Number(v));
                        }}
                        className="rounded-xl border border-white/10 bg-zinc-950/70 px-3 py-2 text-xs text-zinc-200 outline-none focus:border-indigo-400"
                      >
                        <option value="all">Barcha kategoriyalar ({products.length})</option>
                        <option value="none">Kategoriyasiz</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.emoji ? `${c.emoji} ` : ''}
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {filteredProducts.length === 0 && (
                    <p className="rounded-xl border border-dashed border-white/10 py-6 text-center text-xs text-zinc-500">
                      {products.length === 0
                        ? "Hozircha mahsulot qo'shilmagan."
                        : "Qidiruv bo'yicha mahsulot topilmadi."}
                    </p>
                  )}

                  {filteredProducts.map((p) => {
                    const cat = categories.find((c) => c.id === p.category_id);
                    return (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between gap-2.5 rounded-xl border bg-zinc-950/60 px-3 py-2.5 ${
                          editingProductId === p.id ? 'border-indigo-500' : 'border-white/10'
                        }`}
                      >
                        <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/10 bg-zinc-900">
                          {p.image_url ? (
                            <img src={p.image_url} alt={p.name} className="h-full w-full object-cover" />
                          ) : (
                            <span className="text-sm">{p.emoji || '🛍️'}</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-xs font-bold text-white">{p.name}</p>
                            {cat && (
                              <span className="shrink-0 rounded-md bg-white/5 px-1.5 py-0.5 text-[10px] text-zinc-400">
                                {cat.name}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400 tabular-nums">
                            {formatPrice(p.price)}
                            {p.compare_at_price != null && Number(p.compare_at_price) > p.price && (
                              <span className="ml-1.5 line-through text-zinc-500">
                                {formatPrice(Number(p.compare_at_price))}
                              </span>
                            )}{' '}
                            {p.unit ? `· ${p.unit}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => startEditProduct(p)}
                          className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] font-semibold text-zinc-300 transition hover:border-indigo-400 hover:text-white"
                        >
                          Tahrir
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleProductAvail(p)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                            p.is_available
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {p.is_available ? 'Mavjud' : 'Tugadi'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(p.id)}
                          className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300"
                          aria-label="O'chirish"
                        >
                          <XIcon className="text-xs" />
                        </button>
                      </div>
                    );
                  })}
                </div>
    </>
  );
}
