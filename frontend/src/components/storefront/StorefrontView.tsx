import { Fragment, useEffect, useMemo, useState } from 'react';
import type { Category, Product, Shop } from '@/types';
import { useTheme } from '@/context/ThemeContext';
import { useCart } from '@/context/CartContext';
import { findBlock } from '@/data/shopBlocks';
import { AnnouncementSection, HeroSection } from './sections/HeroSection';
import { PromoSection } from './sections/PromoSection';
import { CategorySection } from './sections/CategorySection';
import { isDeal } from './DealInfo';
import { DealsSection } from './sections/DealsSection';
import { ProductSection } from './sections/ProductSection';
import { ProductDetailSheet } from './sections/ProductDetailSheet';
import { BlockSection } from './sections/BlockSections';
import { FooterSection, InfoSection } from './sections/FooterSection';

interface StorefrontViewProps {
  shop: Shop;
  categories: Category[];
  products: Product[];
  interactive?: boolean;
  responsiveDesktop?: boolean;
  /** Umumiy bozordan kelganda shu mahsulot oynasi ochiladi. */
  openProductId?: number | null;
}

export function StorefrontView({
  shop,
  categories,
  products,
  interactive = true,
  responsiveDesktop = false,
  openProductId = null,
}: StorefrontViewProps) {
  const { theme, cssVars } = useTheme();
  const { totalItems } = useCart();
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

  const goToProducts = (categoryId?: number) => {
    // O'chirilgan kategoriyaga havola qolgan bo'lsa — hamma mahsulot ko'rinadi
    setActiveCategory(categories.some((c) => c.id === categoryId) ? categoryId! : null);
    document
      .getElementById('products-section')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const resetFilters = () => {
    setActiveCategory(null);
    setSearchQuery('');
  };

  return (
    <div
      style={cssVars}
      className={`relative min-h-full w-full max-w-full overflow-x-clip bg-[var(--shop-bg)] text-[var(--shop-text)] transition-colors duration-200 ${
        interactive && totalItems > 0
          ? 'pb-[calc(7rem+env(safe-area-inset-bottom))]'
          : 'pb-[calc(2rem+env(safe-area-inset-bottom))]'
      }`}
    >
      {theme.sections_order
        .filter((section) => !(theme.sections_hidden ?? []).includes(section))
        .map((section) => {
          switch (section) {
            case 'hero':
              return (
                <HeroSection
                  key="hero"
                  shop={shop}
                  responsiveDesktop={responsiveDesktop}
                />
              );
            case 'announcement':
              return (
                <AnnouncementSection key="announcement" text={texts.announcement} />
              );
            case 'promos':
              return (
                <PromoSection
                  key="promos"
                  banners={theme.branding.promo_banners}
                  onPromoClick={handlePromoClick}
                  responsiveDesktop={responsiveDesktop}
                />
              );
            case 'categories':
              return (
                <CategorySection
                  key="categories"
                  categories={categories}
                  active={activeCategory}
                  onSelect={setActiveCategory}
                  searchQuery={searchQuery}
                  onSearchChange={setSearchQuery}
                  interactive={interactive}
                />
              );
            case 'products':
              return (
                <Fragment key="products">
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
                </Fragment>
              );
            case 'info':
              return (
                <InfoSection
                  key="info"
                  shop={shop}
                  responsiveDesktop={responsiveDesktop}
                />
              );
            case 'footer':
              return (
                <FooterSection
                  key="footer"
                  shop={shop}
                  note={texts.footer_note}
                />
              );
            default: {
              const block = findBlock(theme.blocks, section);
              return block ? (
                <BlockSection
                  key={section}
                  block={block}
                  products={products}
                  addLabel={texts.add_to_cart_label}
                  interactive={interactive}
                  responsiveDesktop={responsiveDesktop}
                  onInspect={interactive ? setSelectedProduct : undefined}
                  onGoToProducts={goToProducts}
                />
              ) : null;
            }
          }
        })}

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
