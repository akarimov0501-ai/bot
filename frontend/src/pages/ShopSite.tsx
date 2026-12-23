import { Route, Routes } from 'react-router-dom';
import { SITE_ERROR, SITE_SLUG } from '@/utils/site';
import OrderTrack from './OrderTrack';
import Storefront from './Storefront';

/** Sotuvchining o'z domenida ochiladigan sayt: domenga ulangan bitta do'kon. */
export default function ShopSite() {
  if (!SITE_SLUG) {
    return (
      <div className="grid min-h-[100dvh] place-items-center bg-[#EEF2F5] px-6 text-center text-[#102542]">
        <p role="alert" className="max-w-xs text-sm">
          {SITE_ERROR || 'Sayt vaqtincha ishlamayapti.'}
        </p>
      </div>
    );
  }
  return (
    <Routes>
      <Route path="/buyurtma/:token" element={<OrderTrack />} />
      <Route path="*" element={<Storefront siteSlug={SITE_SLUG} />} />
    </Routes>
  );
}
