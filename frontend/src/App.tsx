import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { CartProvider } from './context/CartContext';
import Admin from './pages/Admin';
import Catalog from './pages/Catalog';
import Constructor from './pages/Constructor';
import Debts from './pages/Debts';
import Market from './pages/Market';
import MyOrders from './pages/MyOrders';
import Orders from './pages/Orders';
import ShopSite from './pages/ShopSite';
import Storefront from './pages/Storefront';
import { getStartParam } from './sdk/telegram';
import { IS_SHOP_SITE } from './utils/site';

// Faqat sotuvchiga kerak: xaridor vitrinasi bilan birga yuklanmaydi
const PageEditor = lazy(() => import('./pages/PageEditor'));

function resolveStartAppTarget(): string | null {
  const startParam = getStartParam();
  if (startParam.startsWith('shop_')) {
    const slug = startParam.slice('shop_'.length).trim();
    if (slug) {
      return `/shop/${encodeURIComponent(slug)}?role=buyer`;
    }
  }
  return null;
}

function StartParamHandler() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const target = resolveStartAppTarget();
    if (!target) return;
    try {
      if (sessionStorage.getItem('ecotizim_start_param_handled') === target) {
        return;
      }
      sessionStorage.setItem('ecotizim_start_param_handled', target);
    } catch {
      /* ignore */
    }
    if (location.pathname === '/' || location.pathname === '/catalog') {
      navigate(target, { replace: true });
    }
  }, [location.pathname, navigate]);

  return null;
}

function RootRedirect() {
  const target = resolveStartAppTarget();
  return <Navigate to={target ?? '/catalog'} replace />;
}

export default function App() {
  if (IS_SHOP_SITE) {
    return (
      <CartProvider>
        <ShopSite />
      </CartProvider>
    );
  }
  return (
    <CartProvider>
      <StartParamHandler />
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/catalog" element={<Catalog />} />
        <Route path="/market" element={<Market />} />
        <Route path="/my-orders" element={<MyOrders />} />
        <Route path="/shop/:slug/:page?" element={<Storefront />} />
        <Route path="/constructor" element={<Constructor />} />
        <Route path="/constructor/:slug" element={<Constructor />} />
        <Route
          path="/editor/:slug"
          element={
            <Suspense fallback={<div className="min-h-[100dvh] bg-[#09090B]" />}>
              <PageEditor />
            </Suspense>
          }
        />
        <Route path="/orders" element={<Orders />} />
        <Route path="/orders/:slug" element={<Orders />} />
        <Route path="/debts/:slug" element={<Debts />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<RootRedirect />} />
      </Routes>
    </CartProvider>
  );
}
