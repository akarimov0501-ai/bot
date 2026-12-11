import { Navigate, Route, Routes } from 'react-router-dom';
import { CartProvider } from './context/CartContext';
import Admin from './pages/Admin';
import Catalog from './pages/Catalog';
import Constructor from './pages/Constructor';
import MyOrders from './pages/MyOrders';
import Orders from './pages/Orders';
import Storefront from './pages/Storefront';

export default function App() {
  return (
    <CartProvider>
      <Routes>
        <Route path="/" element={<Navigate to="/shop/madina-tortlari" replace />} />
        <Route path="/catalog" element={<Catalog />} />
        <Route path="/my-orders" element={<MyOrders />} />
        <Route path="/shop/:slug" element={<Storefront />} />
        <Route path="/constructor" element={<Constructor />} />
        <Route path="/constructor/:slug" element={<Constructor />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/orders/:slug" element={<Orders />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<Navigate to="/shop/madina-tortlari" replace />} />
      </Routes>
    </CartProvider>
  );
}
