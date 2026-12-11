import { Navigate, Route, Routes } from 'react-router-dom';
import { CartProvider } from './context/CartContext';
import Catalog from './pages/Catalog';
import Constructor from './pages/Constructor';
import Erp from './pages/Erp';
import Liga from './pages/Liga';
import Orders from './pages/Orders';
import Storefront from './pages/Storefront';

export default function App() {
  return (
    <CartProvider>
      <Routes>
        <Route path="/" element={<Navigate to="/shop/madina-tortlari" replace />} />
        <Route path="/catalog" element={<Catalog />} />
        <Route path="/shop/:slug" element={<Storefront />} />
        <Route path="/constructor" element={<Constructor />} />
        <Route path="/constructor/:slug" element={<Constructor />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/orders/:slug" element={<Orders />} />
        <Route path="/erp" element={<Erp />} />
        <Route path="/liga" element={<Liga />} />
        <Route path="*" element={<Navigate to="/shop/madina-tortlari" replace />} />
      </Routes>
    </CartProvider>
  );
}
