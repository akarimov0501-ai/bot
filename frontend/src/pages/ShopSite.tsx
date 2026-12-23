import { useEffect, useState } from 'react';
import { ApiError, fetchSiteApi } from '@/api/client';
import Storefront from './Storefront';

/** Sotuvchining o'z domenida ochiladigan sayt: domenga ulangan bitta do'kon vitrinasi. */
export default function ShopSite() {
  const [slug, setSlug] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchSiteApi()
      .then((site) => active && setSlug(site.slug))
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError && err.status < 500
            ? err.message
            : "Sayt ochilmadi. Internetingizni tekshirib, sahifani yangilang.",
        );
      });
    return () => {
      active = false;
    };
  }, []);

  if (slug) return <Storefront siteSlug={slug} />;
  return (
    <div className="grid min-h-[100dvh] place-items-center bg-[#EEF2F5] px-6 text-center text-[#102542]">
      <p role={error ? 'alert' : 'status'} className="max-w-xs text-sm">
        {error || 'Yuklanmoqda...'}
      </p>
    </div>
  );
}
