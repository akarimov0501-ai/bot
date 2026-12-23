/**
 * Sahifa sotuvchining o'z domenida ochilganmi. Belgini nginx qo'yadi (deploy/nginx/shop_site.conf):
 * bunda platforma sahifalari yo'q, faqat shu domenga ulangan do'kon ko'rinadi.
 */
export const IS_SHOP_SITE = document.querySelector('meta[name="shop-site"]') !== null;
