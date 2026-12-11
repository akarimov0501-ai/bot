import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchStorefront } from '@/api/client';
import { ThemeProvider } from '@/context/ThemeContext';
import { useCart } from '@/context/CartContext';
import { StorefrontView } from '@/components/storefront/StorefrontView';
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
import { SearchIcon, StoreIcon } from '@/components/ui/icons';
import { syncShopThemeColors } from '@/sdk/telegram';
import type { Category, Product, Shop } from '@/types';

export default function Storefront() {
  const { slug } = useParams<{ slug: string }>();
  const { setOpen, setActiveShopId } = useCart();
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const initialCatalog = slug ? loadLocalCatalog(slug) : { categories: demoCategories, products: demoProducts };
  const [shop, setShop] = useState<Shop | null>(() => (slug ? loadShop(slug) : null));
  const [categories, setCategories] = useState<Category[]>(initialCatalog.categories);
  const [products, setProducts] = useState<Product[]>(initialCatalog.products);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let active = true;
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
        const prods = res.products.map((p) => ({ ...p, price: Number(p.price) }));
        setShop(norm);
        setCategories(res.categories);
        setProducts(prods);
        saveShopConfig(norm);
        saveLocalCatalog(slug, res.categories, prods);
        setLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        if (!local) setShop(null);
        setLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!shop) return;
    setActiveShopId(shop.id);
    syncShopThemeColors(
      shop.theme_config.theme.primary_color,
      shop.theme_config.theme.background_color,
    );
    return () => {
      syncShopThemeColors('secondary_bg_color', '#09090b');
    };
  }, [shop, setActiveShopId]);

  if (!shop && loaded) {
    return (
      <div className="grid min-h-screen place-items-center bg-zinc-950 px-6 text-center text-zinc-100">
        <div className="max-w-xs">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-zinc-800 bg-zinc-900 text-zinc-400">
            <SearchIcon className="text-2xl" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold">Do'kon topilmadi</h1>
          <p className="mt-2 text-sm text-zinc-400">
            Bu havola mavjud emas yoki do'kon o'chirilgan.
          </p>
          <Link
            to="/catalog"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-rose-500"
          >
            <StoreIcon /> Katalogga o'tish
          </Link>
        </div>
      </div>
    );
  }

  if (!shop && !loaded) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0F17] px-4 pt-4">
        <div className="mx-auto max-w-[480px] md:max-w-[760px] lg:max-w-[920px] space-y-4 animate-pulse">
          <div className="h-52 rounded-2xl bg-white/[0.06]" />
          <div className="flex gap-2">
            <div className="h-8 w-24 rounded-full bg-white/[0.06]" />
            <div className="h-8 w-28 rounded-full bg-white/[0.06]" />
            <div className="h-8 w-20 rounded-full bg-white/[0.06]" />
          </div>
          <div className="h-10 rounded-full bg-white/[0.06]" />
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <div className="h-52 rounded-2xl bg-white/[0.06]" />
            <div className="h-52 rounded-2xl bg-white/[0.06]" />
            <div className="h-52 rounded-2xl bg-white/[0.06]" />
            <div className="h-52 rounded-2xl bg-white/[0.06]" />
          </div>
        </div>
      </div>
    );
  }

  if (!shop) return null;

  return (
    <ThemeProvider theme={shop.theme_config}>
      <div
        className="relative min-h-[100dvh] w-full max-w-full overflow-x-clip sm:px-4 sm:py-6"
        style={{
          background: `radial-gradient(ellipse 80% 50% at 50% 0%, color-mix(in srgb, ${shop.theme_config.theme.primary_color} 18%, transparent), transparent 65%), #06080E`,
        }}
      >
        <div className="mx-auto min-h-[100dvh] w-full max-w-[480px] overflow-x-clip sm:min-h-[calc(100dvh-3rem)] sm:max-w-[540px] md:max-w-[760px] lg:max-w-[920px] sm:rounded-[28px] sm:border sm:border-white/10 sm:shadow-[0_28px_90px_-20px_rgba(0,0,0,0.85)]">
          <StorefrontView
            shop={shop}
            categories={categories}
            products={products}
            responsiveDesktop
          />
        </div>
      </div>
      <CartButton />
      <CartSheet
        onCheckout={() => {
          setOpen(false);
          setCheckoutOpen(true);
        }}
      />
      <CheckoutModal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        shop={shop}
      />
    </ThemeProvider>
  );
}
