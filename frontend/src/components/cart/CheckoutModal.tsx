import { useEffect, useState, type ChangeEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  ApiError,
  createOrderApi,
  fetchMeApi,
  mapApiOrderToUi,
  saveContactApi,
  uploadMediaApi,
  validatePromocodeApi,
  type PromocodeValidateResult,
} from '@/api/client';
import { useTheme } from '@/context/ThemeContext';
import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/data/mock';
import { saveOrder } from '@/data/shopStore';
import { orderTrackPath, saveLastOrder } from '@/utils/site';
import { getTelegramUser, haptic, isTelegram, requestContact } from '@/sdk/telegram';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import {
  CardIcon,
  CashIcon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  ImageIcon,
  MapPinIcon,
  PhoneIcon,
  StoreIcon,
  XIcon,
} from '@/components/ui/icons';
import type { Order, PaymentMethod, PickupType, Shop } from '@/types';
import { useOverlayBack } from '@/utils/overlayBack';
import { getShopOpenStatus } from '@/utils/workHours';
import { ClosedNotice } from './ClosedNotice';

interface CheckoutModalProps {
  open: boolean;
  onClose: () => void;
  /** Server narx o'zgarganini aytganda: vitrina va savat yangilanadi. */
  onPriceChanged: () => void;
  shop: Shop;
}

async function compressReceiptLocally(file: File, maxDim = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Faylni o'qib bo'lmadi"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const webp = canvas.toDataURL('image/webp', 0.76);
        resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.76));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function CheckoutModal({ open, onClose, onPriceChanged, shop }: CheckoutModalProps) {
  const { items, totalPrice, clear } = useCart();
  const { cssVars, theme } = useTheme();
  useOverlayBack(open, onClose);

  const cardEnabled = Boolean(shop.payment_card_enabled && shop.payment_card_number);

  const [pickupType, setPickupType] = useState<PickupType>('pickup');
  const [address, setAddress] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locLoading, setLocLoading] = useState(false);
  const [deliveryTime, setDeliveryTime] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() =>
    shop.payment_cash_enabled ? 'cash' : cardEnabled ? 'card' : 'cash',
  );
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [promoInput, setPromoInput] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoResult, setPromoResult] = useState<PromocodeValidateResult | null>(null);
  const [receiptUrl, setReceiptUrl] = useState('');
  const [receiptUploading, setReceiptUploading] = useState(false);
  const [contactLoading, setContactLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);
  const [trackToken, setTrackToken] = useState('');
  const [step, setStep] = useState<'form' | 'success'>('form');
  const [savedAddresses, setSavedAddresses] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('ecotizim-saved-addresses');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (open) {
      const user = getTelegramUser();
      setName((prev) => prev || [user?.first_name, user?.last_name].filter(Boolean).join(' '));
      setStep('form');
      setPlacedOrder(null);
      setError('');
      setReceiptUrl('');
      setPromoInput('');
      setPromoResult(null);
      setSubmitting(false);
      setPaymentMethod(shop.payment_cash_enabled ? 'cash' : cardEnabled ? 'card' : 'cash');
      fetchMeApi()
        .then((me) => {
          if (me.phone) setPhone((prev) => prev || me.phone || '');
          if (me.full_name) setName((prev) => prev || me.full_name);
        })
        .catch(() => {
          /* offline demo rejimda o'tkazib yuboramiz */
        });
    }
  }, [open, shop.payment_cash_enabled, cardEnabled]);

  if (!open) return null;

  const openStatus = getShopOpenStatus(shop.work_hours_json);

  const handleShareContact = async () => {
    setContactLoading(true);
    try {
      const contact = await requestContact();
      if (contact) {
        setPhone(contact.phone);
        setName((prev) => prev || contact.name);
        saveContactApi(contact.phone, contact.name).catch(() => {});
        haptic('success');
      }
    } finally {
      setContactLoading(false);
    }
  };

  const handleGetLocation = () => {
    if (!navigator.geolocation) {
      setError("Brauzerda geolokatsiya qo'llab-quvvatlanmaydi");
      return;
    }
    setLocLoading(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setLocLoading(false);
        haptic('success');
      },
      () => {
        setLocLoading(false);
        setError("Lokatsiyani olib bo'lmadi, manzilni qo'lda kiriting.");
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleCopyCard = async () => {
    if (!shop.payment_card_number) return;
    try {
      await navigator.clipboard.writeText(shop.payment_card_number.replace(/\s/g, ''));
      setCopied(true);
      haptic('success');
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard mavjud bo'lmasa jim o'tkazib yuboramiz */
    }
  };

  const handleReceiptFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setReceiptUploading(true);
    setError('');
    try {
      const res = await uploadMediaApi(file, 'receipts');
      setReceiptUrl(res.url);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (import.meta.env.PROD) {
        setError("Chek rasmini yuklab bo'lmadi. Internetingizni tekshirib qayta urinib ko'ring.");
      } else {
        try {
          const dataUrl = await compressReceiptLocally(file);
          setReceiptUrl(dataUrl);
        } catch {
          setError("Chek rasmini yuklab bo'lmadi");
        }
      }
    } finally {
      setReceiptUploading(false);
    }
  };

  const shopDeliveryFee = Number(shop.delivery_fee ?? 0);
  const freeThreshold = Number(shop.free_delivery_threshold ?? 0);
  const computedDeliveryFee =
    pickupType === 'delivery' && shopDeliveryFee > 0
      ? freeThreshold > 0 && totalPrice >= freeThreshold
        ? 0
        : shopDeliveryFee
      : 0;
  const remainingForFree =
    pickupType === 'delivery' && shopDeliveryFee > 0 && freeThreshold > 0
      ? Math.max(0, freeThreshold - totalPrice)
      : 0;
  const discountAmount = promoResult?.valid ? Number(promoResult.discount_amount) : 0;
  const finalTotal = Math.max(0, totalPrice - discountAmount + computedDeliveryFee);

  const handleApplyPromo = async () => {
    const code = promoInput.trim();
    if (!code) return;
    setPromoLoading(true);
    setError('');
    try {
      const res = await validatePromocodeApi(shop.slug, code, totalPrice);
      setPromoResult(res);
      if (res.valid) {
        setPromoInput(res.code);
        haptic('success');
      } else {
        haptic('warning');
      }
    } catch (err) {
      setPromoResult({
        valid: false,
        code: code.toUpperCase(),
        discount_amount: 0,
        message: err instanceof ApiError ? err.message : "Promo-kodni tekshirib bo'lmadi",
      });
    } finally {
      setPromoLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (submitting || items.length === 0) return;
    if (!phone.trim() || phone.replace(/\D/g, '').length < 7) {
      setError("Iltimos, to'g'ri telefon raqamingizni kiriting yoki ulashing.");
      return;
    }
    if (pickupType === 'delivery' && !address.trim() && !coords) {
      setError('Yetkazib berish uchun manzilni kiriting yoki lokatsiya yuboring.');
      return;
    }
    if (!shop.payment_cash_enabled && !cardEnabled) {
      setError("Bu do'konda to'lov usuli sozlanmagan.");
      return;
    }
    if (pickupType === 'delivery' && address.trim()) {
      const trimmed = address.trim();
      const nextAddrs = [trimmed, ...savedAddresses.filter((a) => a !== trimmed)].slice(0, 4);
      setSavedAddresses(nextAddrs);
      try {
        localStorage.setItem('ecotizim-saved-addresses', JSON.stringify(nextAddrs));
      } catch {
        /* ignore */
      }
    }
    setError('');
    setSubmitting(true);
    try {
      const apiOrder = await createOrderApi(shop.slug, {
        items: items.map((it) => ({
          product_id: it.product.id,
          quantity: it.quantity,
          expected_price: it.product.price,
        })),
        pickup_type: pickupType,
        address: pickupType === 'delivery' ? address.trim() || undefined : undefined,
        latitude: pickupType === 'delivery' ? coords?.lat : undefined,
        longitude: pickupType === 'delivery' ? coords?.lng : undefined,
        delivery_time: deliveryTime || undefined,
        payment_method: paymentMethod,
        customer_name: name.trim() || 'Mijoz',
        customer_phone: phone.trim(),
        note: note.trim() || undefined,
        payment_receipt_url: paymentMethod === 'card' && receiptUrl ? receiptUrl : undefined,
        promocode: promoResult?.valid ? promoResult.code : undefined,
      });
      const mapped = mapApiOrderToUi(apiOrder);
      saveOrder(mapped, shop.slug);
      setTrackToken(apiOrder.public_token ?? '');
      if (apiOrder.public_token) {
        saveLastOrder({ number: apiOrder.order_number, token: apiOrder.public_token });
      }
      setPlacedOrder(mapped);
      setStep('success');
      clear();
      haptic('success');
      return;
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.status === 409) onPriceChanged();
        return;
      }
      if (import.meta.env.PROD) {
        setError("Server bilan bog'lanib bo'lmadi. Internetingizni tekshirib qayta urinib ko'ring.");
        return;
      }
      /* Faqat mahalliy DEV rejimida backend ishlamayotganda demo saqlash */
    } finally {
      setSubmitting(false);
    }

    const order: Order = {
      id: Date.now(),
      number: Math.floor(100 + Math.random() * 900),
      shop_id: shop.id,
      items,
      subtotal_amount: totalPrice,
      delivery_fee: computedDeliveryFee,
      discount_amount: discountAmount,
      promocode_code: promoResult?.valid ? promoResult.code : undefined,
      total: finalTotal,
      pickup_type: pickupType,
      address: pickupType === 'delivery' ? address.trim() || undefined : undefined,
      latitude: pickupType === 'delivery' ? coords?.lat : undefined,
      longitude: pickupType === 'delivery' ? coords?.lng : undefined,
      delivery_time: deliveryTime || undefined,
      payment_method: paymentMethod,
      customer_name: name.trim() || 'Mijoz',
      customer_phone: phone.trim(),
      note: note.trim() || undefined,
      payment_receipt_url: paymentMethod === 'card' && receiptUrl ? receiptUrl : undefined,
      status: 'new',
      created_at: new Date().toISOString(),
    };
    saveOrder(order, shop.slug);
    setPlacedOrder(order);
    setStep('success');
    clear();
    haptic('success');
  };

  const inputClass =
    'w-full min-w-0 min-h-[44px] rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] px-3.5 py-2.5 text-base sm:text-sm placeholder:text-[var(--shop-muted)] focus:border-[var(--shop-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--shop-primary-soft)]';

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      ariaLabelledBy="checkout-modal-title"
      zIndexClass="z-[60]"
      maxWidthClass="max-w-[460px]"
      style={cssVars}
    >
      <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
        <span className="h-1 w-10 rounded-full bg-[var(--shop-border)]" />
      </div>

      <div className="flex items-center justify-between px-5 pb-3 pt-2.5 sm:pt-4">
        <h2 id="checkout-modal-title" className="text-lg font-extrabold">
          {step === 'success' ? 'Buyurtma qabul qilindi' : 'Buyurtmani rasmiylashtirish'}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="grid h-11 w-11 place-items-center rounded-full border border-[var(--shop-border)] bg-[var(--shop-card)] transition hover:border-[var(--shop-primary)] active:scale-95"
          aria-label="Yopish"
        >
          <XIcon className="text-sm" />
        </button>
      </div>

        {step === 'success' && placedOrder ? (
          <div className="overflow-y-auto px-5 pb-6">
            <div className="flex flex-col items-center py-6 text-center">
              <div className="grid h-16 w-16 place-items-center rounded-full bg-[var(--shop-primary)] text-[var(--shop-on-primary)] shadow-[0_12px_28px_-6px_var(--shop-primary-glow)]">
                <CheckIcon className="text-3xl" />
              </div>
              <p className="mt-4 font-mono text-xl font-extrabold">#{placedOrder.number}</p>
              <p className="mt-1 text-sm text-[var(--shop-muted)]">
                Buyurtmangiz sotuvchiga yuborildi.{' '}
                {openStatus && !openStatus.isOpen && openStatus.opensLabel
                  ? `Do'kon hozir yopiq, ish vaqti ${openStatus.opensLabel} boshlanadi.`
                  : "Tez orada bog'lanishadi."}
              </p>
              <div className="mt-5 w-full divide-y divide-[var(--shop-border)] rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] px-4 py-1 text-left text-sm">
                {(placedOrder.discount_amount ?? 0) > 0 && (
                  <Row
                    label={`Chegirma${placedOrder.promocode_code ? ` (${placedOrder.promocode_code})` : ''}`}
                    value={`-${formatPrice(placedOrder.discount_amount ?? 0)}`}
                  />
                )}
                {(placedOrder.delivery_fee ?? 0) > 0 && (
                  <Row
                    label="Yetkazib berish"
                    value={`+${formatPrice(placedOrder.delivery_fee ?? 0)}`}
                  />
                )}
                <Row label="Jami summa" value={formatPrice(placedOrder.total)} highlight />
                <Row
                  label="Qabul turi"
                  value={placedOrder.pickup_type === 'pickup' ? 'Olib ketish' : 'Yetkazib berish'}
                />
                <Row
                  label="To'lov"
                  value={placedOrder.payment_method === 'cash' ? 'Naqd pul' : "Kartaga o'tkazma"}
                />
                <Row label="Telefon" value={placedOrder.customer_phone} />
              </div>
            </div>
            {trackToken && (
              <Link
                to={orderTrackPath(trackToken)}
                className="mb-2.5 flex min-h-[48px] items-center justify-center rounded-[var(--shop-radius)] border border-[var(--shop-primary)] bg-[var(--shop-primary-soft)] px-4 text-sm font-bold text-[var(--shop-primary-text)]"
              >
                Buyurtma holatini kuzatish
              </Link>
            )}
            <Button block size="lg" onClick={onClose}>
              Yopish
            </Button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5">
            <div className="space-y-4 pb-4">
              <ClosedNotice shop={shop} />
              <Section title="Qabul turi">
                <div className="grid grid-cols-2 gap-2.5">
                  <OptionCard
                    active={pickupType === 'pickup'}
                    onClick={() => setPickupType('pickup')}
                    icon={<StoreIcon />}
                    title="Olib ketish"
                    subtitle="Do'kondan"
                  />
                  <OptionCard
                    active={pickupType === 'delivery'}
                    onClick={() => setPickupType('delivery')}
                    icon={<MapPinIcon />}
                    title="Yetkazib berish"
                    subtitle={
                      shopDeliveryFee > 0
                        ? freeThreshold > 0 && totalPrice >= freeThreshold
                          ? 'Bepul'
                          : `+${formatPrice(shopDeliveryFee)}`
                        : 'Uyingizga'
                    }
                  />
                </div>
                {pickupType === 'delivery' && shopDeliveryFee > 0 && freeThreshold > 0 && (
                  <p className="mt-2 rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] px-3 py-2 text-[11px] font-semibold text-[var(--shop-muted)]">
                    {remainingForFree > 0 ? (
                      <>
                        🚚 Bepul yetkazib berish uchun yana{' '}
                        <span className="font-extrabold text-[var(--shop-primary-text)]">
                          {formatPrice(remainingForFree)}
                        </span>{' '}
                        qo&apos;shing
                      </>
                    ) : (
                      <span className="text-[var(--shop-primary-text)]">
                        🎉 Buyurtmangiz bepul yetkazib beriladi!
                      </span>
                    )}
                  </p>
                )}
              </Section>

              {pickupType === 'delivery' && (
                <Section title="Yetkazib berish manzili">
                  {savedAddresses.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {savedAddresses.map((addr) => (
                        <button
                          key={addr}
                          type="button"
                          onClick={() => setAddress(addr)}
                          className={`inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                            address === addr
                              ? 'border-[var(--shop-primary)] bg-[var(--shop-primary)] text-[var(--shop-on-primary)]'
                              : 'border-[var(--shop-border)] bg-[var(--shop-card)] text-[var(--shop-muted)]'
                          }`}
                        >
                          <MapPinIcon className="shrink-0 text-xs" />
                          <span>{addr}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      className={inputClass}
                      aria-label="Yetkazib berish manzili"
                      placeholder="Manzil (ko'cha, uy, mo'ljal)"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={handleGetLocation}
                      disabled={locLoading}
                      className={`flex min-h-[44px] shrink-0 items-center gap-1 rounded-[var(--shop-radius)] border px-3 text-xs font-bold transition ${
                        coords
                          ? 'border-[var(--shop-success)] bg-[var(--shop-success-soft)] text-[var(--shop-success)]'
                          : 'border-[var(--shop-border)] bg-[var(--shop-card)] text-[var(--shop-muted)] hover:border-[var(--shop-primary)] hover:text-[var(--shop-text)]'
                      }`}
                      title="GPS lokatsiyani biriktirish"
                    >
                      <MapPinIcon />
                      {locLoading ? '...' : coords ? 'GPS' : 'GPS'}
                      {coords && <CheckIcon className="text-xs" />}
                    </button>
                  </div>
                </Section>
              )}

              <Section
                title={
                  pickupType === 'delivery'
                    ? 'Yetkazish vaqti (ixtiyoriy)'
                    : 'Olib ketish vaqti (ixtiyoriy)'
                }
              >
                <div className="relative flex items-center">
                  <ClockIcon className="pointer-events-none absolute left-3.5 text-sm text-[var(--shop-muted)]" />
                  <input
                    type="datetime-local"
                    min={(() => {
                      const d = new Date(Date.now() + Math.max(0, shop.min_prep_hours ?? 0) * 3600 * 1000);
                      const pad = (n: number) => String(n).padStart(2, '0');
                      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
                    })()}
                    className={`${inputClass} pl-10`}
                    value={deliveryTime}
                    onChange={(e) => setDeliveryTime(e.target.value)}
                  />
                </div>
                {shop.min_prep_hours != null && shop.min_prep_hours > 0 && (
                  <p className="mt-1.5 text-[11px] text-[var(--shop-muted)]">
                    Eng kam tayyorlanish vaqti: {shop.min_prep_hours} soat oldin
                  </p>
                )}
              </Section>

              <Section title="To'lov usuli">
                <div className="grid grid-cols-2 gap-2.5">
                  {shop.payment_cash_enabled && (
                    <OptionCard
                      active={paymentMethod === 'cash'}
                      onClick={() => setPaymentMethod('cash')}
                      icon={<CashIcon />}
                      title="Naqd pul"
                      subtitle="Qo'lida to'lash"
                    />
                  )}
                  {cardEnabled && (
                    <OptionCard
                      active={paymentMethod === 'card'}
                      onClick={() => setPaymentMethod('card')}
                      icon={<CardIcon />}
                      title="Kartaga"
                      subtitle="P2P o'tkazma"
                    />
                  )}
                </div>
                {paymentMethod === 'card' && cardEnabled && (
                  <div className="mt-3 rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-mono text-sm font-bold tracking-wide">
                          {shop.payment_card_number}
                        </div>
                        <div className="mt-0.5 text-[11px] font-medium text-[var(--shop-muted)]">
                          {shop.payment_card_holder}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyCard}
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--shop-primary)] text-[var(--shop-on-primary)]"
                        aria-label="Nusxalash"
                      >
                        {copied ? <CheckIcon className="text-sm" /> : <CopyIcon className="text-sm" />}
                      </button>
                    </div>
                    {copied && (
                      <p className="mt-2 text-xs font-semibold text-[var(--shop-primary-text)]">
                        Karta raqami nusxalandi
                      </p>
                    )}
                    <div className="mt-3 border-t border-[var(--shop-border)] pt-3">
                      <p className="mb-2 text-[11px] text-[var(--shop-muted)]">
                        To'lov chekini ilova qilish (ixtiyoriy)
                      </p>
                      {receiptUrl ? (
                        <div className="flex items-center gap-3">
                          <img
                            src={receiptUrl}
                            alt="To'lov cheki"
                            className="h-14 w-14 rounded-lg border border-[var(--shop-border)] object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => setReceiptUrl('')}
                            className="text-xs font-semibold text-[var(--shop-primary-text)]"
                          >
                            O'chirish
                          </button>
                        </div>
                      ) : (
                        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-[var(--shop-radius)] border border-dashed border-[var(--shop-border)] px-4 py-2.5 text-xs font-semibold text-[var(--shop-muted)] hover:border-[var(--shop-primary)] hover:text-[var(--shop-text)]">
                          <ImageIcon className="text-sm" />
                          {receiptUploading ? 'Yuklanmoqda...' : 'Chek rasmini yuklash'}
                          <input
                            type="file"
                            accept="image/*"
                            disabled={receiptUploading}
                            className="hidden"
                            onChange={handleReceiptFile}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                )}
              </Section>

              <Section title="Aloqa ma'lumotlari">
                <input
                  className={inputClass}
                  aria-label="Ismingiz"
                  placeholder="Ismingiz"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <div className="mt-2 flex gap-2">
                  <input
                    className={inputClass}
                    aria-label="Telefon raqamingiz"
                    placeholder="+998 90 123-45-67"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                  {isTelegram() && (
                    <button
                      type="button"
                      onClick={handleShareContact}
                      disabled={contactLoading}
                      className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[var(--shop-radius)] border border-[var(--shop-primary)] bg-[var(--shop-primary-soft)] px-3.5 text-xs font-bold text-[var(--shop-primary-text)] disabled:opacity-50"
                    >
                      <PhoneIcon />
                      {contactLoading ? '...' : 'Ulashish'}
                    </button>
                  )}
                </div>
              </Section>

              <Section title="Promo-kod (ixtiyoriy)">
                <div className="flex gap-2">
                  <input
                    className={`${inputClass} uppercase`}
                    aria-label="Promo-kod"
                    placeholder="Masalan: SALE10"
                    value={promoInput}
                    onChange={(e) => {
                      setPromoInput(e.target.value.toUpperCase());
                      if (promoResult) setPromoResult(null);
                    }}
                  />
                  {promoResult?.valid ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPromoResult(null);
                        setPromoInput('');
                      }}
                      className="min-h-[44px] shrink-0 rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] px-3.5 text-xs font-bold text-[var(--shop-muted)]"
                    >
                      Bekor
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleApplyPromo}
                      disabled={promoLoading || !promoInput.trim()}
                      className="min-h-[44px] shrink-0 rounded-[var(--shop-radius)] bg-[var(--shop-primary)] px-4 text-xs font-bold text-[var(--shop-on-primary)] disabled:opacity-50"
                    >
                      {promoLoading ? '...' : "Qo'llash"}
                    </button>
                  )}
                </div>
                {promoResult && (
                  <p
                    className={`mt-1.5 text-xs font-semibold ${
                      promoResult.valid ? 'text-[var(--shop-primary-text)]' : 'text-[var(--shop-danger)]'
                    }`}
                  >
                    {promoResult.message}
                  </p>
                )}
              </Section>

              <Section title="Izoh (ixtiyoriy)">
                <textarea
                  className={`${inputClass} min-h-[76px] resize-none`}
                  aria-label="Buyurtma uchun izoh"
                  placeholder="Masalan: tort ustiga 'Baxtli bo'ling' deb yozilsin"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </Section>

            </div>
          </div>
        )}

        {step === 'form' && (
          <div className="border-t border-[var(--shop-border)] bg-[var(--shop-card)] px-5 py-4">
            {(computedDeliveryFee > 0 || discountAmount > 0) && (
              <div className="mb-2 space-y-1 border-b border-[var(--shop-border)] pb-2 text-xs">
                <div className="flex items-center justify-between text-[var(--shop-muted)]">
                  <span>Mahsulotlar</span>
                  <span className="tabular-nums">{formatPrice(totalPrice)}</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex items-center justify-between font-semibold text-[var(--shop-primary-text)]">
                    <span>Chegirma ({promoResult?.code})</span>
                    <span className="tabular-nums">-{formatPrice(discountAmount)}</span>
                  </div>
                )}
                {computedDeliveryFee > 0 && (
                  <div className="flex items-center justify-between text-[var(--shop-muted)]">
                    <span>Yetkazib berish</span>
                    <span className="tabular-nums">+{formatPrice(computedDeliveryFee)}</span>
                  </div>
                )}
              </div>
            )}
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--shop-muted)]">
                {items.length} ta mahsulot · Jami
              </span>
              <span className="text-lg font-extrabold tabular-nums text-[var(--shop-primary-text)]">
                {formatPrice(finalTotal)}
              </span>
            </div>
            {/* Tugma yonida: uzun formaning oxirida xabar ko'rinmay qolardi */}
            {error && (
              <p
                role="alert"
                className="mb-3 rounded-[var(--shop-radius)] border border-[var(--shop-danger)] bg-[var(--shop-danger-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--shop-danger)]"
              >
                {error}
              </p>
            )}
            <Button
              block
              size="lg"
              disabled={submitting || receiptUploading || items.length === 0}
              onClick={handleSubmit}
            >
              {submitting
                ? 'Yuborilmoqda...'
                : theme.texts.checkout_label ?? 'Buyurtma berish'}
            </Button>
          </div>
        )}
    </BottomSheet>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--shop-muted)]">
        {title}
      </h3>
      {children}
    </div>
  );
}

function OptionCard({
  active,
  onClick,
  icon,
  title,
  subtitle,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex min-h-[44px] flex-col items-start gap-1 rounded-[var(--shop-radius)] border p-3 text-left transition ${
        active
          ? 'border-[var(--shop-primary)] bg-[var(--shop-primary-soft)]'
          : 'border-[var(--shop-border)] bg-[var(--shop-card)]'
      }`}
    >
      <span className={`text-lg ${active ? 'text-[var(--shop-primary-text)]' : 'text-[var(--shop-muted)]'}`}>
        {icon}
      </span>
      <span className="text-sm font-bold leading-tight">{title}</span>
      <span className="text-xs text-[var(--shop-muted)]">{subtitle}</span>
    </button>
  );
}

function Row({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <span className="text-xs text-[var(--shop-muted)]">{label}</span>
      <span
        className={`font-bold tabular-nums ${
          highlight ? 'text-[var(--shop-primary-text)]' : ''
        }`}
      >
        {value}
      </span>
    </div>
  );
}
