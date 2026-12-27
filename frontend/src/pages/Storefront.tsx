import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ApiError, fetchStorefront } from '@/api/client';
import { ThemeProvider } from '@/context/ThemeContext';
import { useCart } from '@/context/CartContext';
import { StorefrontView } from '@/components/storefront/StorefrontView';
import { TelegramBackButton } from '@/components/storefront/TelegramBackButton';
import { CartButton } from '@/components/cart/CartButton';
import { CartSheet } from '@/components/cart/CartSheet';
import { CheckoutModal } from '@/components/cart/CheckoutModal';
import { demoCategories, demoProducts } from '@/data/mock';
import {
  loadLocalCatalog,
  loadShop,
  normalizeShop,
  saveLocalCatalog,
  saveShopConfig,
} from '@/data/shopStore';
import { findPage, shopPath } from '@/data/shopPages';
import type { PageId } from '@/data/shopBlocks';
import { ArrowLeftIcon, PackageIcon, SearchIcon, StoreIcon } from '@/components/ui/icons';
import { syncShopThemeColors } from '@/sdk/telegram';
import { resolveAppRole } from '@/utils/role';
import { loadLastOrder, orderTrackPath } from '@/utils/site';
import type { Category, Product, Shop } from '@/types';

export interface StorefrontProps {
  /** Sotuvchining o'z domenida: do'kon manzildan emas, domendan aniqlanadi, platformaga havolalar yo'q. */
  siteSlug?: string;
}

export default function Storefront({ siteSlug }: StorefrontProps) {
  const params = useParams<{ slug: string; page: string }>();
  const slug = siteSlug ?? params.slug;
  const pageId = params.page ?? null;
  const location = useLocation();
  const navigate = useNavigate();
  const { setOpen, setActiveShopId, refreshProducts } = useCart();

  useEffect(() => {
    resolveAppRole(location.search);
  }, [location.search]);
  // Umumiy bozordan kelgan bo'lsa: ?product= va qaytish manzili
  const linkedProductId = Number(new URLSearchParams(location.search).get('product')) || null;
  const backTo = (location.state as { marketUrl?: string } | null)?.marketUrl;
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const initialCatalog = slug ? loadLocalCatalog(slug) : { categories: demoCategories, products: demoProducts };
  const [shop, setShop] = useState<Shop | null>(() => (slug ? loadShop(slug) : null));
  const [categories, setCategories] = useState<Category[]>(initialCatalog.categories);
  const [products, setProducts] = useState<Product[]>(initialCatalog.products);
  const [loaded, setLoaded] = useState(false);
  const [inactiveMsg, setInactiveMsg] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  // Ro'yxatni pastga surib kirgan xaridor do'kon boshini ko'rsin
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [slug]);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setInactiveMsg('');
    const local = loadShop(slug);
    const localCat = loadLocalCatalog(slug);
    if (local) {
      setShop(local);
      setCategories(localCat.categories);
      setProducts(localCat.products);
    }

    fetchStorefront(slug)
      .then((res) => {
        if (!active) return;
        const norm = normalizeShop(res.shop);
        const prods = res.products.map((p) => ({
          ...p,
          price: Number(p.price),
          compare_at_price: p.compare_at_price != null ? Number(p.compare_at_price) : null,
        }));
        setShop(norm);
        setCategories(res.categories);
        setProducts(prods);
        refreshProducts(norm.id, prods);
        saveShopConfig(norm);
        saveLocalCatalog(slug, res.categories, prods);
        setLoaded(true);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 402) {
          setShop(null);
          setInactiveMsg(err.message || "Bu do'kon vaqtincha faol emas.");
        } else if (!local || (err instanceof ApiError && err.status === 404)) {
          setShop(null);
        }
        setLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [slug, reloadKey, refreshProducts]);

  useEffect(() => {
    if (!shop) return;
    setActiveShopId(shop.id);
    syncShopThemeColors(
      shop.theme_config.theme.primary_color,
      shop.theme_config.theme.background_color,
    );
    return () => {
      syncShopThemeColors('secondary_bg_color', '#EEF2F5');
    };
  }, [shop, setActiveShopId]);

  useEffect(() => {
    if (siteSlug && shop) document.title = shop.name;
  }, [siteSlug, shop]);

  if (!shop && loaded) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#EEF2F5] px-6 text-center text-[#102542]">
        <div className="max-w-xs">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-lg border border-[#102542]/15 bg-white text-[#1A6B72]">
            <SearchIcon className="text-xl" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold">
            {inactiveMsg ? "Do'kon vaqtincha faol emas" : "Do'kon topilmadi"}
          </h1>
          <p className="mt-2 text-sm text-[#465A73]">
            {inactiveMsg || "Bu havola mavjud emas yoki do'kon yopilgan."}
          </p>
          {!siteSlug && (
            <Link
              to="/catalog"
              className="mt-6 inline-flex items-center gap-2 rounded-md bg-[#102542] px-5 py-3 text-sm font-semibold text-[#EEF2F5] transition hover:bg-[#1A6B72]"
            >
              <StoreIcon /> Katalogga o'tish
            </Link>
          )}
        </div>
      </div>
    );
  }

  if (!shop && !loaded) {
    return (
      <div className="min-h-[100dvh] bg-[#EEF2F5] px-4 pt-4">
        <div className="mx-auto max-w-[480px] space-y-4 animate-pulse md:max-w-[760px] lg:max-w-[920px]">
          <div className="h-52 rounded-lg bg-[#D7E5E2]" />
          <div className="flex gap-2">
            <div className="h-8 w-24 rounded-md bg-[#D7E5E2]" />
            <div className="h-8 w-28 rounded-md bg-[#D7E5E2]" />
            <div className="h-8 w-20 rounded-md bg-[#D7E5E2]" />
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <div className="h-52 rounded-lg bg-white/80" />
            <div className="h-52 rounded-lg bg-white/80" />
            <div className="h-52 rounded-lg bg-white/80" />
            <div className="h-52 rounded-lg bg-white/80" />
          </div>
        </div>
      </div>
    );
  }

  if (!shop) return null;
  const lastOrder = siteSlug ? loadLastOrder() : null;

  // Sahifa o'chirilgan bo'lsa, eski havola do'konning o'zini ochadi
  if (loaded && pageId && !findPage(shop.theme_config, pageId)) {
    return <Navigate to={shopPath(shop.slug)} replace state={location.state} />;
  }

  const openPage = (id: PageId) => {
    // Holat saqlanadi: "Bozorga qaytish" ichki sahifada ham ishlasin
    navigate(shopPath(shop.slug, id), { state: location.state });
    window.scrollTo(0, 0);
  };

  return (
    <ThemeProvider theme={shop.theme_config}>
      <div className="relative min-h-[100dvh] w-full max-w-full overflow-x-clip bg-[#D7E5E2]/65 sm:px-4 sm:py-6">
        <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-[480px] flex-col overflow-x-clip sm:min-h-[calc(100dvh-3rem)] sm:max-w-[540px] md:max-w-[760px] lg:max-w-[920px] sm:rounded-xl sm:border sm:border-[#102542]/12">
          {!siteSlug && (
            <div className="flex items-center justify-between gap-2 border-b border-[#102542]/10 bg-white/90 px-3 py-2 text-xs backdrop-blur-sm">
              {backTo ? (
                <Link
                  to={backTo}
                  className="inline-flex items-center gap-1.5 font-semibold text-[#465A73] transition hover:text-[#102542]"
                >
                  <ArrowLeftIcon className="text-xs" /> Bozorga qaytish
                </Link>
              ) : shop.is_public ? (
                <Link
                  to="/catalog"
                  className="inline-flex items-center gap-1.5 font-semibold text-[#465A73] transition hover:text-[#102542]"
                >
                  <StoreIcon className="text-xs" /> Katalog
                </Link>
              ) : (
                <span className="truncate font-semibold text-[#465A73]">{shop.name}</span>
              )}
              <Link
                to="/my-orders"
                className="inline-flex items-center gap-1.5 rounded-md border border-[#102542]/15 bg-[#EEF2F5] px-2.5 py-1 font-semibold text-[#102542] transition hover:border-[#1A6B72] hover:text-[#1A6B72]"
              >
                <PackageIcon className="text-xs" /> Mening buyurtmalarim
              </Link>
            </div>
          )}
          {lastOrder && (
            <Link
              to={orderTrackPath(lastOrder.token)}
              className="flex min-h-[44px] items-center justify-center gap-2 border-b border-[#102542]/10 bg-white/90 px-3 text-xs font-semibold text-[#102542] hover:text-[#1A6B72]"
            >
              <PackageIcon className="text-xs" /> Buyurtmangiz #{lastOrder.number} holati
            </Link>
          )}
          <StorefrontView
            shop={shop}
            categories={categories}
            products={products}
            responsiveDesktop
            openProductId={loaded ? linkedProductId : null}
            pageId={pageId}
            onOpenPage={openPage}
          />
        </div>
      </div>
      <TelegramBackButton />
      <CartButton />
      <CartSheet
        shop={shop}
        onCheckout={() => {
          setOpen(false);
          setCheckoutOpen(true);
        }}
      />
      <CheckoutModal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        onPriceChanged={() => setReloadKey((k) => k + 1)}
        shop={shop}
      />
    </ThemeProvider>
  );
}
