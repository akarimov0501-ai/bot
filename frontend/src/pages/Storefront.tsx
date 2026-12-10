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
import { loadShop } from '@/data/shopStore';
import { SearchIcon, StoreIcon } from '@/components/ui/icons';
import { syncShopThemeColors } from '@/sdk/telegram';
import type { Category, Product, Shop } from '@/types';

export default function Storefront() {
  const { slug } = useParams<{ slug: string }>();
  const { setOpen } = useCart();
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const [shop, setShop] = useState<Shop | null>(() => (slug ? loadShop(slug) : null));
  const [categories, setCategories] = useState<Category[]>(demoCategories);
  const [products, setProducts] = useState<Product[]>(demoProducts);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    const local = loadShop(slug);
    if (local) {
      setShop(local);
      setCategories(demoCategories);
      setProducts(demoProducts);
    }

    fetchStorefront(slug)
      .then((res) => {
        if (!active) return;
        setShop(res.shop);
        setCategories(res.categories);
        setProducts(res.products.map((p) => ({ ...p, price: Number(p.price) })));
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
    syncShopThemeColors(
      shop.theme_config.theme.primary_color,
      shop.theme_config.theme.background_color,
    );
    return () => {
      syncShopThemeColors('secondary_bg_color', '#09090b');
    };
  }, [shop]);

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

  if (!shop) return null;

  return (
    <ThemeProvider theme={shop.theme_config}>
      <div className="min-h-screen bg-[#06080E] sm:py-4">
        <div className="mx-auto min-h-screen w-full max-w-[440px] overflow-x-hidden sm:min-h-[calc(100vh-2rem)] sm:rounded-[28px] sm:border sm:border-white/10 sm:shadow-[0_24px_80px_-20px_rgba(0,0,0,0.85)]">
          <StorefrontView
            shop={shop}
            categories={categories}
            products={products}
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
