import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { Category, Product, SectionId, Shop } from '@/types';
import { useTheme } from '@/context/ThemeContext';
import { useCart } from '@/context/CartContext';
import { findBlock, getLayout, type PageId } from '@/data/shopBlocks';
import { MAX_PAGE_TITLE, findPage, getMenuPages } from '@/data/shopPages';
import { AnnouncementSection, HeroSection } from './sections/HeroSection';
import { PromoSection } from './sections/PromoSection';
import { CategorySection } from './sections/CategorySection';
import { isDeal } from './DealInfo';
import { DealsSection } from './sections/DealsSection';
import { ProductSection } from './sections/ProductSection';
import { ProductDetailSheet } from './sections/ProductDetailSheet';
import { BlockSection } from './sections/BlockSections';
import { FooterSection, InfoSection } from './sections/FooterSection';
import { SiteHeader } from './sections/SiteHeader';
import { EditableText, EditingContext, pageTitle, useEditing } from './editing';

interface StorefrontViewProps {
  shop: Shop;
  categories: Category[];
  products: Product[];
  interactive?: boolean;
  responsiveDesktop?: boolean;
  /** Umumiy bozordan kelganda shu mahsulot oynasi ochiladi. */
  openProductId?: number | null;
  /** Ochiq sahifa; `null` — bosh sahifa. */
  pageId?: PageId;
  onOpenPage: (pageId: PageId) => void;
}

export function StorefrontView({
  shop,
  categories,
  products,
  interactive = true,
  responsiveDesktop = false,
  openProductId = null,
  pageId = null,
  onOpenPage,
}: StorefrontViewProps) {
  const { theme, cssVars } = useTheme();
  const { totalItems } = useCart();
  const editing = useEditing();
  const texts = theme.texts;
  const layout = theme.theme.layout;
  const [activeCategory, setActiveCategory] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  useEffect(() => {
    if (openProductId === null) return;
    setSelectedProduct(products.find((p) => p.id === openProductId) ?? null);
    // Faqat bir marta: mahsulotlar qayta yuklansa, yopilgan oyna yana ochilmasin
  }, [openProductId]);

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (activeCategory !== null && p.category_id !== activeCategory) return false;
      if (q) {
        const hay = `${p.name} ${p.description ?? ''}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [products, activeCategory, searchQuery]);

  const page = findPage(theme, pageId);
  const pageLayout = getLayout(theme, page?.id ?? null);
  const menuPages = editing
    ? (theme.pages ?? []).filter((p) => p.in_menu)
    : getMenuPages(theme, products);
  const pageLink = { shopSlug: shop.slug, onOpenPage };

  const hasFilter = activeCategory !== null || searchQuery.trim().length > 0;
  // Filtr yoqilganda bo'lim yashirinadi: xaridor aniq narsa qidiryapti
  const deals = useMemo(() => (hasFilter ? [] : products.filter(isDeal)), [products, hasFilter]);

  const activeCategoryObj = useMemo(
    () => categories.find((c) => c.id === activeCategory) ?? null,
    [categories, activeCategory],
  );

  const selectedProductCategory = useMemo(
    () =>
      selectedProduct
        ? categories.find((c) => c.id === selectedProduct.category_id) ?? null
        : null,
    [categories, selectedProduct],
  );

  const handlePromoClick = (categoryId?: number) => {
    if (categoryId == null) return;
    goToProducts(categoryId);
  };

  const scrollToProducts = () =>
    document
      .getElementById('products-section')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const goToProducts = (categoryId?: number) => {
    // O'chirilgan kategoriyaga havola qolgan bo'lsa — hamma mahsulot ko'rinadi
    setActiveCategory(categories.some((c) => c.id === categoryId) ? categoryId! : null);
    if (page) {
      // Mahsulotlar bosh sahifada: avval u ochiladi, keyin ro'yxatga suriladi
      scrollAfterOpen.current = true;
      onOpenPage(null);
    } else {
      scrollToProducts();
    }
  };

  const scrollAfterOpen = useRef(false);
  useEffect(() => {
    if (!page && scrollAfterOpen.current) {
      scrollAfterOpen.current = false;
      scrollToProducts();
    }
  }, [page]);

  // Pastga tushib filtr almashtirilganda yangi ro'yxat boshidan ko'rinsin
  const alignAfterFilter = useRef(false);
  const selectCategory = (id: number | null) => {
    alignAfterFilter.current = true;
    setActiveCategory(id);
  };
  const changeSearch = (query: string) => {
    alignAfterFilter.current = true;
    setSearchQuery(query);
  };
  useEffect(() => {
    if (!alignAfterFilter.current) return;
    alignAfterFilter.current = false;
    if (!interactive) return;
    const list = document.getElementById('products-section');
    const filters = document.getElementById('shop-filters');
    if (!list || !filters) return;
    if (list.getBoundingClientRect().top < filters.getBoundingClientRect().bottom) {
      list.scrollIntoView({ block: 'start' });
    }
  }, [activeCategory, searchQuery, interactive]);

  const resetFilters = () => {
    alignAfterFilter.current = true;
    setActiveCategory(null);
    setSearchQuery('');
  };

  const renderSection = (section: SectionId) => {
    switch (section) {
      case 'hero':
        return (
          <HeroSection
            shop={shop}
            responsiveDesktop={responsiveDesktop}
          />
        );
      case 'announcement':
        return (
          <AnnouncementSection text={texts.announcement} />
        );
      case 'promos':
        return (
          <PromoSection
            banners={theme.branding.promo_banners}
            onPromoClick={handlePromoClick}
            responsiveDesktop={responsiveDesktop}
          />
        );
      case 'categories':
        return (
          <CategorySection
            categories={categories}
            productCount={products.length}
            active={activeCategory}
            onSelect={selectCategory}
            searchQuery={searchQuery}
            onSearchChange={changeSearch}
            interactive={interactive}
          />
        );
      case 'products':
        return (
          <>
            <DealsSection
              products={deals}
              addLabel={texts.add_to_cart_label}
              interactive={interactive}
              onInspect={interactive ? setSelectedProduct : undefined}
            />
            <ProductSection
              products={visibleProducts}
              layout={layout}
              addLabel={texts.add_to_cart_label}
              interactive={interactive}
              responsiveDesktop={responsiveDesktop}
              activeCategory={activeCategoryObj}
              hasFilter={hasFilter}
              onResetFilters={resetFilters}
              onInspect={interactive ? setSelectedProduct : undefined}
            />
          </>
        );
      case 'info':
        return (
          <InfoSection
            shop={shop}
            responsiveDesktop={responsiveDesktop}
          />
        );
      case 'footer':
        return (
          <FooterSection
            shop={shop}
            note={texts.footer_note}
          />
        );
      default: {
        const block = findBlock(theme.blocks, section);
        return block ? (
          <BlockSection
            block={block}
            products={products}
            addLabel={texts.add_to_cart_label}
            interactive={interactive}
            responsiveDesktop={responsiveDesktop}
            onInspect={interactive ? setSelectedProduct : undefined}
            onGoToProducts={goToProducts}
            pageLink={pageLink}
          />
        ) : null;
      }
    }
  };

  return (
    <div
      style={cssVars}
      className={`relative min-h-full w-full grow max-w-full overflow-x-clip bg-[var(--shop-bg)] text-[var(--shop-text)] transition-colors duration-200 ${
        interactive && totalItems > 0
          ? 'pb-[calc(7rem+env(safe-area-inset-bottom))]'
          : 'pb-[calc(2rem+env(safe-area-inset-bottom))]'
      }`}
    >
      {(page || menuPages.length > 0) && (
        <SiteHeader shop={shop} pages={menuPages} current={page?.id ?? null} {...pageLink} />
      )}
      {page && (
        <h1 className="shop-heading break-words px-4 pt-6 text-2xl font-extrabold leading-tight tracking-tight md:text-3xl">
          <EditableText
            value={page.title}
            target={pageTitle(page.id)}
            placeholder="Sahifa nomi"
            maxLength={MAX_PAGE_TITLE}
          />
        </h1>
      )}
      {page && editing && !pageLayout.order.length && editing.emptyPage}
      {pageLayout.order
        // Tahrirxonada yashirilgan bo'lim ham ko'rinadi, aks holda uni qayta yoqib bo'lmaydi
        .filter((section) => editing || !pageLayout.hidden.includes(section))
        .map((section) => (
          <Fragment key={section}>
            {editing ? editing.frame(section, renderSection(section)) : renderSection(section)}
          </Fragment>
        ))}

      {/* Footer hamma sahifada bitta, bosh sahifada tahrirlanadi */}
      {page && !theme.sections_hidden?.includes('footer') && (
        <EditingContext.Provider value={null}>
          <div className={editing ? 'pointer-events-none' : undefined}>
            <FooterSection shop={shop} note={texts.footer_note} />
          </div>
        </EditingContext.Provider>
      )}

      {interactive && selectedProduct && (
        <ProductDetailSheet
          product={selectedProduct}
          category={selectedProductCategory}
          addLabel={texts.add_to_cart_label}
          onClose={() => setSelectedProduct(null)}
        />
      )}
    </div>
  );
}
