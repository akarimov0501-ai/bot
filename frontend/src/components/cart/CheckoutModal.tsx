import { useEffect, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  ApiError,
  createOrderApi,
  fetchMeApi,
  mapApiOrderToUi,
  saveContactApi,
} from '@/api/client';
import { useTheme } from '@/context/ThemeContext';
import { useCart } from '@/context/CartContext';
import { formatPrice } from '@/data/mock';
import { saveOrder } from '@/data/shopStore';
import { getCurrentUser, haptic, requestContact } from '@/sdk/telegram';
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

interface CheckoutModalProps {
  open: boolean;
  onClose: () => void;
  shop: Shop;
}

export function CheckoutModal({ open, onClose, shop }: CheckoutModalProps) {
  const { items, totalPrice, clear } = useCart();
  const { cssVars, theme, isLight } = useTheme();

  const [pickupType, setPickupType] = useState<PickupType>('pickup');
  const [address, setAddress] = useState('');
  const [deliveryTime, setDeliveryTime] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [contactLoading, setContactLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);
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
    if (!open) return;
    const user = getCurrentUser();
    setName((prev) => prev || [user.first_name, user.last_name].filter(Boolean).join(' '));
    setStep('form');
    setPlacedOrder(null);
    setError('');
    setReceiptUrl('');
    fetchMeApi()
      .then((me) => {
        if (me.phone) setPhone((prev) => prev || me.phone || '');
        if (me.full_name) setName((prev) => prev || me.full_name);
      })
      .catch(() => {
        /* offline demo rejimda o'tkazib yuboramiz */
      });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  const cardEnabled = Boolean(shop.payment_card_enabled && shop.payment_card_number);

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

  const handleCopyCard = async () => {
    if (!shop.payment_card_number) return;
    try {
      await navigator.clipboard.writeText(shop.payment_card_number.replace(/\s/g, ''));
      setCopied(true);
      haptic('success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard mavjud bo'lmasa jim o'tkazib yuboramiz */
    }
  };

  const handleReceiptFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setReceiptUrl(String(reader.result));
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSubmit = async () => {
    if (submitting) return;
    if (!phone.trim()) {
      setError("Iltimos, telefon raqamingizni kiriting yoki ulashing.");
      return;
    }
    if (pickupType === 'delivery' && !address.trim()) {
      setError('Yetkazib berish uchun manzilni kiriting.');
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
        items: items.map((it) => ({ product_id: it.product.id, quantity: it.quantity })),
        pickup_type: pickupType,
        address: pickupType === 'delivery' ? address : undefined,
        delivery_time: deliveryTime || undefined,
        payment_method: paymentMethod,
        customer_name: name || 'Mijoz',
        customer_phone: phone,
        note: note || undefined,
        payment_receipt_url: paymentMethod === 'card' && receiptUrl ? receiptUrl : undefined,
      });
      const mapped = mapApiOrderToUi(apiOrder);
      saveOrder(mapped);
      setPlacedOrder(mapped);
      setStep('success');
      clear();
      haptic('success');
      return;
    } catch (err) {
      if (err instanceof ApiError && err.status < 500) {
        setError(err.message);
        return;
      }
      /* Backend mavjud bo'lmasa — mahalliy demo rejimida saqlaymiz */
    } finally {
      setSubmitting(false);
    }

    const order: Order = {
      id: Date.now(),
      number: Math.floor(100 + Math.random() * 900),
      shop_id: shop.id,
      items,
      total: totalPrice,
      pickup_type: pickupType,
      address: pickupType === 'delivery' ? address : undefined,
      delivery_time: deliveryTime || undefined,
      payment_method: paymentMethod,
      customer_name: name || 'Mijoz',
      customer_phone: phone,
      note: note || undefined,
      payment_receipt_url: paymentMethod === 'card' && receiptUrl ? receiptUrl : undefined,
      status: 'new',
      created_at: new Date().toISOString(),
    };
    saveOrder(order);
    setPlacedOrder(order);
    setStep('success');
    clear();
    haptic('success');
  };

  const inputClass =
    'w-full min-w-0 rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] px-3.5 py-2.5 text-[15px] sm:text-sm outline-none transition placeholder:text-xs placeholder:text-[var(--shop-muted)] focus:border-[var(--shop-primary)] focus:ring-2 focus:ring-[var(--shop-primary-soft)]';

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={step === 'success' ? 'Buyurtma qabul qilindi' : 'Buyurtmani rasmiylashtirish'}
    >
      <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />
      <div
        style={cssVars}
        className="animate-sheet-up relative flex max-h-[92dvh] w-full max-w-[460px] flex-col overflow-hidden rounded-t-3xl border-t border-[var(--shop-border)] bg-[var(--shop-bg)] text-[var(--shop-text)] shadow-2xl pb-[env(safe-area-inset-bottom)] sm:max-h-[88dvh] sm:rounded-3xl sm:border sm:pb-0"
      >
        <div className="flex justify-center pt-2.5 sm:hidden">
          <span className="h-1 w-10 rounded-full bg-[var(--shop-border)]" />
        </div>

        <div className="flex items-center justify-between px-5 pb-3 pt-3 sm:pt-4">
          <h2 className="text-lg font-extrabold tracking-tight">
            {step === 'success' ? 'Buyurtma qabul qilindi' : 'Buyurtmani rasmiylashtirish'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-full border border-[var(--shop-border)] bg-[var(--shop-card)] transition hover:border-[var(--shop-primary)] active:scale-95"
            aria-label="Yopish"
          >
            <XIcon className="text-sm" />
          </button>
        </div>

        {step === 'success' && placedOrder ? (
          <div className="overflow-y-auto px-5 pb-6">
            <div className="flex flex-col items-center py-5 text-center">
              <div className="grid h-16 w-16 place-items-center rounded-full bg-[var(--shop-primary)] text-[var(--shop-on-primary)] shadow-[0_14px_32px_-6px_var(--shop-primary-glow)]">
                <CheckIcon className="text-3xl" />
              </div>
              <p className="mt-4 font-mono text-xl font-extrabold">#{placedOrder.number}</p>
              <p className="mt-1 text-sm text-[var(--shop-muted)]">
                Buyurtmangiz sotuvchiga yuborildi. Tez orada bog&apos;lanishadi.
              </p>
              <div className="mt-5 w-full divide-y divide-[var(--shop-border)] rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] px-4 py-1 text-left text-sm">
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
            <Button block size="lg" onClick={onClose}>
              Yopish
            </Button>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5">
            <div className="space-y-4 pb-4">
              {items.length > 0 && (
                <div className="rounded-[var(--shop-radius)] border border-[var(--shop-border)] bg-[var(--shop-card)] px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--shop-muted)]">
                      Tanlangan mahsulotlar
                    </span>
                    <span className="font-extrabold tabular-nums text-[var(--shop-primary)]">
                      {items.reduce((acc, i) => acc + i.quantity, 0)} ta
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs font-medium text-[var(--shop-text)]">
                    {items.map((i) => `${i.quantity}× ${i.product.name}`).join(', ')}
                  </p>
                </div>
              )}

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
                    subtitle="Uyingizga"
                  />
                </div>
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
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                            address === addr
                              ? 'border-[var(--shop-primary)] bg-[var(--shop-primary)] text-[var(--shop-on-primary)]'
                              : 'border-[var(--shop-border)] bg-[var(--shop-card)] text-[var(--shop-muted)]'
                          }`}
                        >
                          {addr}
                        </button>
                      ))}
                    </div>
                  )}
                  <input
                    className={inputClass}
                    placeholder="Manzil (ko'cha, uy, mo'ljal)"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                  <div className="mt-2.5">
                    <label className="mb-1.5 flex items-center gap-1.5 text-xs text-[var(--shop-muted)]">
                      <ClockIcon /> Yetkazish vaqti (ixtiyoriy)
                    </label>
                    <input
                      type="datetime-local"
                      style={{ colorScheme: isLight ? 'light' : 'dark' }}
                      className={`${inputClass} ${isLight ? 'light-picker' : 'dark-picker'}`}
                      value={deliveryTime}
                      onChange={(e) => setDeliveryTime(e.target.value)}
                    />
                    {shop.min_prep_hours != null && shop.min_prep_hours > 0 && (
                      <p className="mt-1 text-[11px] text-[var(--shop-muted)]">
                        Eng kam tayyorlanish vaqti: {shop.min_prep_hours} soat
                      </p>
                    )}
                  </div>
                </Section>
              )}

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
                      <div className="min-w-0">
                        <div className="truncate font-mono text-sm font-bold tracking-wide">
                          {shop.payment_card_number}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] font-medium text-[var(--shop-muted)]">
                          {shop.payment_card_holder}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyCard}
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--shop-primary)] text-[var(--shop-on-primary)] transition active:scale-95"
                        aria-label="Nusxalash"
                      >
                        {copied ? <CheckIcon className="text-sm" /> : <CopyIcon className="text-sm" />}
                      </button>
                    </div>
                    {copied && (
                      <p className="mt-2 text-xs font-semibold text-[var(--shop-primary)]">
                        Karta raqami nusxalandi
                      </p>
                    )}
                    <div className="mt-3 border-t border-[var(--shop-border)] pt-3">
                      <p className="mb-2 text-[11px] text-[var(--shop-muted)]">
                        To&apos;lov chekini ilova qilish (ixtiyoriy)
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
                            className="text-xs font-semibold text-[var(--shop-primary)]"
                          >
                            O&apos;chirish
                          </button>
                        </div>
                      ) : (
                        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-[var(--shop-radius)] border border-dashed border-[var(--shop-border)] px-4 py-2.5 text-xs font-semibold text-[var(--shop-muted)] transition hover:border-[var(--shop-primary)] hover:text-[var(--shop-text)]">
                          <ImageIcon className="text-sm" /> Chek rasmini yuklash
                          <input
                            type="file"
                            accept="image/*"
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
                  placeholder="Ismingiz"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <div className="mt-2 flex gap-2">
                  <input
                    className={`${inputClass} flex-1`}
                    placeholder="+998 90 123-45-67"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={handleShareContact}
                    disabled={contactLoading}
                    className="flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-[var(--shop-radius)] border border-[var(--shop-primary)] bg-[var(--shop-primary-soft)] px-3 text-xs font-bold text-[var(--shop-primary)] transition hover:brightness-110 active:scale-95 disabled:opacity-50"
                  >
                    <PhoneIcon />
                    {contactLoading ? '...' : 'Ulashish'}
                  </button>
                </div>
              </Section>

              <Section title="Izoh (ixtiyoriy)">
                <textarea
                  className={`${inputClass} min-h-[68px] resize-none`}
                  placeholder="Masalan: tort ustiga 'Baxtli bo'ling' deb yozilsin"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </Section>

              {error && (
                <p className="rounded-[var(--shop-radius)] border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-400">
                  {error}
                </p>
              )}
            </div>
          </div>
        )}

        {step === 'form' && (
          <div className="border-t border-[var(--shop-border)] bg-[var(--shop-card)] px-5 py-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--shop-muted)]">
                {items.length} ta mahsulot · Jami
              </span>
              <span className="text-lg font-extrabold tabular-nums text-[var(--shop-primary)]">
                {formatPrice(totalPrice)}
              </span>
            </div>
            <Button block size="lg" disabled={submitting} onClick={handleSubmit}>
              {submitting ? 'Yuborilmoqda...' : (theme.texts.checkout_label ?? 'Buyurtma berish')}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--shop-muted)]">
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
      onClick={onClick}
      className={`flex flex-col items-start gap-1 rounded-[var(--shop-radius)] border p-3 text-left transition active:scale-[0.98] ${
        active
          ? 'border-[var(--shop-primary)] bg-[var(--shop-primary-soft)] shadow-sm'
          : 'border-[var(--shop-border)] bg-[var(--shop-card)] hover:border-[var(--shop-primary)]/40'
      }`}
    >
      <span className={`text-lg ${active ? 'text-[var(--shop-primary)]' : 'text-[var(--shop-muted)]'}`}>
        {icon}
      </span>
      <span className="text-sm font-bold leading-tight">{title}</span>
      <span className="text-[11px] text-[var(--shop-muted)]">{subtitle}</span>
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
    <div className="flex items-center justify-between gap-3 py-2.5">
      <span className="text-xs text-[var(--shop-muted)]">{label}</span>
      <span
        className={`text-right font-bold tabular-nums ${
          highlight ? 'text-[var(--shop-primary)]' : ''
        }`}
      >
        {value}
      </span>
    </div>
  );
}
