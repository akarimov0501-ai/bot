import { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  addShopStaffApi,
  createPromocodeApi,
  deletePromocodeApi,
  fetchPromocodesApi,
  fetchShopCustomersApi,
  fetchShopStaffApi,
  removeShopStaffApi,
  sendShopBroadcastApi,
  updatePromocodeApi,
  type PromocodeItem,
  type ShopCustomerItem,
  type ShopStaffItem,
} from '@/api/client';
import { formatPrice } from '@/data/mock';

interface MarketingPanelProps {
  slug: string;
  effectivePlan: string;
  onStatus?: (msg: string) => void;
}

export function MarketingPanel({ slug, effectivePlan, onStatus }: MarketingPanelProps) {
  const [promos, setPromos] = useState<PromocodeItem[]>([]);
  const [customers, setCustomers] = useState<ShopCustomerItem[]>([]);
  const [staff, setStaff] = useState<ShopStaffItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Promocode form
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
  const [discountValue, setDiscountValue] = useState('10');
  const [minOrder, setMinOrder] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [savingPromo, setSavingPromo] = useState(false);

  // Broadcast form
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [broadcastResult, setBroadcastResult] = useState('');

  // Staff form
  const [staffTgId, setStaffTgId] = useState('');
  const [staffRole, setStaffRole] = useState<'operator' | 'manager'>('operator');
  const [savingStaff, setSavingStaff] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [p, c, s] = await Promise.all([
        fetchPromocodesApi(slug).catch(() => []),
        fetchShopCustomersApi(slug).catch(() => []),
        fetchShopStaffApi(slug).catch(() => []),
      ]);
      setPromos(p);
      setCustomers(c);
      setStaff(s);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreatePromo = async () => {
    const cleanCode = code.trim().toUpperCase();
    const val = Number(discountValue);
    if (!cleanCode || !val || val <= 0) {
      setError("Promo-kod va chegirma qiymatini to'g'ri kiriting");
      return;
    }
    setSavingPromo(true);
    setError('');
    try {
      const created = await createPromocodeApi(slug, {
        code: cleanCode,
        discount_type: discountType,
        discount_value: val,
        min_order_amount: minOrder ? Number(minOrder) : 0,
        max_uses: maxUses ? Number(maxUses) : null,
      });
      setPromos((prev) => [created, ...prev]);
      setCode('');
      setMinOrder('');
      setMaxUses('');
      onStatus?.(`Promo-kod ${created.code} yaratildi`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Promo-kod yaratib bo'lmadi");
    } finally {
      setSavingPromo(false);
    }
  };

  const handleTogglePromo = async (promo: PromocodeItem) => {
    setError('');
    try {
      const updated = await updatePromocodeApi(slug, promo.id, { is_active: !promo.is_active });
      setPromos((prev) => prev.map((p) => (p.id === promo.id ? updated : p)));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Yangilab bo'lmadi");
    }
  };

  const handleDeletePromo = async (promoId: number) => {
    setError('');
    try {
      await deletePromocodeApi(slug, promoId);
      setPromos((prev) => prev.filter((p) => p.id !== promoId));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "O'chirib bo'lmadi");
    }
  };

  const handleBroadcast = async () => {
    if (broadcastMsg.trim().length < 3) {
      setError("Xabar kamida 3 ta belgidan iborat bo'lishi kerak");
      return;
    }
    setSendingBroadcast(true);
    setError('');
    setBroadcastResult('');
    try {
      const res = await sendShopBroadcastApi(slug, broadcastMsg.trim());
      setBroadcastResult(
        `Yuborildi: ${res.sent_count} / ${res.total_recipients} ta mijoz (xato: ${res.failed_count})`,
      );
      setBroadcastMsg('');
      onStatus?.('Xabarnoma yuborildi');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Xabarnoma yuborib bo'lmadi");
    } finally {
      setSendingBroadcast(false);
    }
  };

  const handleAddStaff = async () => {
    const tgId = Number(staffTgId.trim());
    if (!tgId || tgId <= 0) {
      setError("Xodimning Telegram ID raqamini to'g'ri kiriting");
      return;
    }
    setSavingStaff(true);
    setError('');
    try {
      const added = await addShopStaffApi(slug, tgId, staffRole);
      setStaff((prev) => [added, ...prev.filter((x) => x.id !== added.id)]);
      setStaffTgId('');
      onStatus?.(`${added.full_name} xodim sifatida qo'shildi`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Xodim qo'shib bo'lmadi");
    } finally {
      setSavingStaff(false);
    }
  };

  const handleRemoveStaff = async (staffId: number) => {
    setError('');
    try {
      await removeShopStaffApi(slug, staffId);
      setStaff((prev) => prev.filter((x) => x.id !== staffId));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Xodimni o'chirib bo'lmadi");
    }
  };

  const inputClass =
    'w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-indigo-400';

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-200">
          {error}
        </div>
      )}

      {/* 1. Promo-kodlar */}
      <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/40 p-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
              Promo-kodlar
            </h3>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              Mijozlar checkoutda kiritib chegirma olishi mumkin.
            </p>
          </div>
          {loading && <span className="text-[11px] text-zinc-400">...</span>}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <input
            className={`${inputClass} uppercase`}
            placeholder="Kod (masalan: SALE15)"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <select
            className={inputClass}
            value={discountType}
            onChange={(e) => setDiscountType(e.target.value as 'percent' | 'fixed')}
          >
            <option value="percent">Foiz (%)</option>
            <option value="fixed">Summa (so&apos;m)</option>
          </select>
          <input
            type="number"
            min={1}
            className={inputClass}
            placeholder={discountType === 'percent' ? 'Foiz (1-100)' : "Summa (so'm)"}
            value={discountValue}
            onChange={(e) => setDiscountValue(e.target.value)}
          />
          <input
            type="number"
            min={0}
            className={inputClass}
            placeholder="Min buyurtma (ixtiyoriy)"
            value={minOrder}
            onChange={(e) => setMinOrder(e.target.value)}
          />
          <input
            type="number"
            min={1}
            className={inputClass}
            placeholder="Max foydalanish (ixtiyoriy)"
            value={maxUses}
            onChange={(e) => setMaxUses(e.target.value)}
          />
          <button
            type="button"
            disabled={savingPromo}
            onClick={handleCreatePromo}
            className="rounded-xl bg-indigo-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-50"
          >
            {savingPromo ? 'Saqlanmoqda...' : "+ Qo'shish"}
          </button>
        </div>

        {promos.length > 0 && (
          <div className="divide-y divide-white/10 pt-1">
            {promos.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-bold text-white">{p.code}</span>
                    <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                      {p.discount_type === 'percent'
                        ? `-${Number(p.discount_value)}%`
                        : `-${formatPrice(Number(p.discount_value))}`}
                    </span>
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    Ishlatildi: {p.uses_count}
                    {p.max_uses ? ` / ${p.max_uses}` : ''}
                    {Number(p.min_order_amount) > 0
                      ? ` · min ${formatPrice(Number(p.min_order_amount))}`
                      : ''}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleTogglePromo(p)}
                    className={`rounded-lg px-2 py-1 text-[10px] font-semibold ${
                      p.is_active
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-white/5 text-zinc-400'
                    }`}
                  >
                    {p.is_active ? 'Faol' : "O'chiq"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePromo(p.id)}
                    className="rounded-lg px-2 py-1 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/15"
                  >
                    O&apos;chirish
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Mijozlar va Xabarnoma (Broadcast — PRO) */}
      <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/40 p-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
              Mijozlarga Xabarnoma (Broadcast)
            </h3>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              Bazadagi mijozlar: <b className="text-zinc-200">{customers.length} ta</b> (Telegram
              xabar oladiganlar:{' '}
              <b className="text-zinc-200">{customers.filter((c) => c.can_message).length} ta</b>)
            </p>
          </div>
          {effectivePlan === 'free' && (
            <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
              PRO
            </span>
          )}
        </div>

        <textarea
          rows={3}
          className={inputClass}
          placeholder="Masalan: Assalomu alaykum! Bugun barcha tortlarga 15% chegirma — promo-kod: SALE15"
          value={broadcastMsg}
          onChange={(e) => setBroadcastMsg(e.target.value)}
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] text-zinc-400">
            Har 10 daqiqada 1 marta yuborish mumkin.
          </span>
          <button
            type="button"
            disabled={sendingBroadcast || effectivePlan === 'free'}
            onClick={handleBroadcast}
            className="rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-50"
          >
            {sendingBroadcast ? 'Yuborilmoqda...' : 'Yuborish'}
          </button>
        </div>
        {broadcastResult && (
          <p className="rounded-lg bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200">
            {broadcastResult}
          </p>
        )}
      </div>

      {/* 3. Xodimlar (Staff) */}
      <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/40 p-4">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-200">
            Xodimlar (Staff)
          </h3>
          <p className="mt-0.5 text-[11px] text-zinc-400">
            Operator buyurtma statusini va stop-listni boshqara oladi; Menejer analitika va
            mahsulotlarni ham ko&apos;radi.
          </p>
        </div>
        <div className="flex gap-2">
          <input
            type="number"
            className={inputClass}
            placeholder="Xodim Telegram ID raqami"
            value={staffTgId}
            onChange={(e) => setStaffTgId(e.target.value)}
          />
          <select
            className="rounded-xl border border-white/10 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-100 outline-none focus:border-indigo-400"
            value={staffRole}
            onChange={(e) => setStaffRole(e.target.value as 'operator' | 'manager')}
          >
            <option value="operator">Operator</option>
            <option value="manager">Menejer</option>
          </select>
          <button
            type="button"
            disabled={savingStaff}
            onClick={handleAddStaff}
            className="shrink-0 rounded-xl bg-indigo-500 px-3 py-2 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-50"
          >
            Qo&apos;shish
          </button>
        </div>
        {staff.length > 0 && (
          <div className="divide-y divide-white/10 pt-1">
            {staff.map((st) => (
              <div key={st.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-white">
                    {st.full_name}{' '}
                    {st.username && (
                      <span className="font-normal text-zinc-400">@{st.username}</span>
                    )}
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    ID: {st.telegram_id} · {st.role === 'manager' ? 'Menejer' : 'Operator'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveStaff(st.id)}
                  className="shrink-0 rounded-lg px-2 py-1 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/15"
                >
                  Olib tashlash
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
