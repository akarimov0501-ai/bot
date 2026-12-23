import { useState } from 'react';
import { TextField, Toggle } from '@/components/constructor/controls';
import { DomainPanel } from '@/components/constructor/DomainPanel';
import { formatPrice } from '@/data/mock';
import { CheckIcon, CopyIcon } from '@/components/ui/icons';
import {
  ApiError,
  testShopChannelApi,
  type CustomBotInfo,
  type PaymentProvidersInfo,
} from '@/api/client';
import type { Shop } from '@/types';
import { useFeature } from '@/utils/features';

export interface PlanBotTabProps {
  shop: Shop;
  patchShop: (p: Partial<Shop>) => void;
  copiedLink: boolean;
  handleCopyShopLink: () => void;
  effectivePlan: string;
  trialEndsAt: string | null;
  joinedAt: string | null;
  proEndsAt: string | null;
  walletBalance: number;
  upgradingPlan: boolean;
  handleUpgradePro: () => void;
  topupProvider: 'click' | 'payme';
  topupAmount: string;
  topupLoading: boolean;
  topupCheckoutUrl: string | null;
  setTopupProvider: (v: 'click' | 'payme') => void;
  setTopupAmount: (v: string) => void;
  handleCreateTopup: () => void;
  paymentProviders: PaymentProvidersInfo | null;
  qrNotifying: boolean;
  handleNotifyQrTopup: (provider: 'click_qr' | 'paynet_qr' | 'card') => void;
  shopBots: CustomBotInfo[];
  botToken: string;
  connectingBot: boolean;
  botMsg: string;
  setBotToken: (v: string) => void;
  handleConnectBot: () => void;
  handleDisconnectBot: (id: number, username: string) => void;
}

export function PlanBotTab(props: PlanBotTabProps) {
  const {
    shop,
    patchShop,
    copiedLink,
    handleCopyShopLink,
    effectivePlan,
    trialEndsAt,
    joinedAt,
    proEndsAt,
    walletBalance,
    upgradingPlan,
    handleUpgradePro,
    topupProvider,
    topupAmount,
    topupLoading,
    topupCheckoutUrl,
    setTopupProvider,
    setTopupAmount,
    handleCreateTopup,
    paymentProviders,
    qrNotifying,
    handleNotifyQrTopup,
    shopBots,
    botToken,
    connectingBot,
    botMsg,
    setBotToken,
    handleConnectBot,
    handleDisconnectBot,
  } = props;
  const patch = { shop: patchShop };
  const domainEnabled = useFeature('custom_domain');
  const joinFee = paymentProviders?.shop_join_fee ?? 15000;
  const monthlyPrice = paymentProviders?.pro_shop_monthly_price ?? 40000;
  const isJoined = Boolean(joinedAt || proEndsAt);
  const nextPayAmount = !isJoined ? joinFee : monthlyPrice;
  const qr = paymentProviders?.qr_topup;
  const hasClickQr = Boolean(qr?.click_qr_url || qr?.click_pay_url);
  const hasPaynetQr = Boolean(qr?.paynet_qr_url || qr?.paynet_pay_url);
  const hasCard = Boolean(qr?.card_number);
  const defaultQrTab: 'click_qr' | 'paynet_qr' | 'card' = hasClickQr
    ? 'click_qr'
    : hasPaynetQr
    ? 'paynet_qr'
    : 'card';
  const [qrTab, setQrTab] = useState<'click_qr' | 'paynet_qr' | 'card'>(defaultQrTab);
  const marketEnabled = useFeature('marketplace');
  const debtExtras = useFeature('debt_reminders');
  const [copiedCard, setCopiedCard] = useState(false);
  const [channelTesting, setChannelTesting] = useState(false);
  const [channelResult, setChannelResult] = useState<{ ok: boolean; message: string } | null>(null);
  const channelId = shop.channel_id?.trim() ?? '';

  const handleTestChannel = async () => {
    setChannelTesting(true);
    setChannelResult(null);
    try {
      setChannelResult(await testShopChannelApi(shop.slug, channelId));
    } catch (err) {
      setChannelResult({
        ok: false,
        message: err instanceof ApiError ? err.message : "Server bilan bog'lanib bo'lmadi",
      });
    } finally {
      setChannelTesting(false);
    }
  };

  const activeQrTab =
    (qrTab === 'click_qr' && !hasClickQr) ||
    (qrTab === 'paynet_qr' && !hasPaynetQr) ||
    (qrTab === 'card' && !hasCard)
      ? defaultQrTab
      : qrTab;

  const handleCopyCard = () => {
    if (!qr?.card_number) return;
    navigator.clipboard?.writeText(qr.card_number).catch(() => {});
    setCopiedCard(true);
    setTimeout(() => setCopiedCard(false), 1800);
  };
  return (
    <>
                <Toggle
                  label="Umumiy Katalogda ko'rinish (Opt-in)"
                  checked={shop.is_public}
                  onChange={(is_public) => patch.shop({ is_public })}
                  hint={
                    marketEnabled
                      ? "Yoqilsa, do'kon katalogga, mahsulotlari esa umumiy bozorga chiqadi"
                      : "Yoqilsa, do'kon Viloyat → Shahar → Soha bo'yicha katalogga chiqadi"
                  }
                />

                <div className="rounded-xl border border-white/10 bg-zinc-950/60 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        Do'kon vitrinasi havolasi
                      </p>
                      <p className="mt-1 truncate font-mono text-xs text-zinc-200">
                        /shop/{shop.slug}
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-500">
                        Telegram deep-link: <span className="font-mono">startapp=shop_{shop.slug}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyShopLink}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 hover:border-indigo-400"
                    >
                      {copiedLink ? <CheckIcon className="text-emerald-400" /> : <CopyIcon />}
                      {copiedLink ? 'Nusxalandi' : 'Nusxalash'}
                    </button>
                  </div>
                </div>

                <TextField
                  label="Buyurtmalar Telegram kanali (channel_id)"
                  value={shop.channel_id ?? ''}
                  onChange={(channel_id) => {
                    setChannelResult(null);
                    patch.shop({ channel_id });
                  }}
                  placeholder="-1001234567890 yoki @kanal_username"
                  hint="Yangi buyurtma cheklari shu kanalga boradi. Kanal kiritilmasa, cheklar botdagi shaxsiy chatingizga keladi (botda /start bosilgan bo'lishi kerak)."
                />
                {channelId.length >= 2 && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={handleTestChannel}
                      disabled={channelTesting}
                      className="inline-flex min-h-[44px] items-center rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 hover:border-indigo-400 disabled:opacity-50"
                    >
                      {channelTesting ? 'Tekshirilmoqda…' : 'Kanalni tekshirish'}
                    </button>
                    {channelResult && (
                      <p
                        role="status"
                        className={`text-xs ${channelResult.ok ? 'text-emerald-400' : 'text-rose-300'}`}
                      >
                        {channelResult.message}
                        {channelResult.ok && " O'zgarishni saqlashni unutmang."}
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-2.5 rounded-xl border border-white/10 bg-zinc-950/60 p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">Hamyon balansi:</span>
                    <strong className="text-emerald-400 tabular-nums">{formatPrice(walletBalance)}</strong>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">Do'kon ochish holati:</span>
                    <strong className="uppercase text-indigo-400">{effectivePlan}</strong>
                  </div>
                  {effectivePlan === 'trial' && trialEndsAt && (
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-400">Trial tugash sanasi:</span>
                      <span className="text-zinc-200 tabular-nums">
                        {new Date(trialEndsAt).toLocaleDateString('uz-UZ')}
                      </span>
                    </div>
                  )}
                  {effectivePlan === 'pro' && proEndsAt && (
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-400">PRO tugash sanasi:</span>
                      <span className="text-emerald-300 tabular-nums">
                        {new Date(proEndsAt).toLocaleDateString('uz-UZ')}
                      </span>
                    </div>
                  )}
                  <div className="rounded-lg border border-white/10 bg-zinc-900/70 p-2.5 text-[11px] leading-relaxed text-zinc-300">
                    <p>
                      <strong className="text-zinc-100">⏳ 1 hafta (7 kun) sinov:</strong> Barcha imkoniyatlar bepul.
                    </p>
                    <p className="mt-1">
                      <strong className="text-emerald-300">🚀 Qo'shilish to'lovi ({formatPrice(joinFee)} · 1 marta):</strong> Hamma uchun majburiy — to'langach <strong>Abadiy Bepul tarif</strong> ochiladi (10 ta mahsulot, 1 ta sub-bot, haftasiga 3 ta broadcast).
                    </p>
                    <p className="mt-1">
                      <strong className="text-indigo-300">⚡ Maxsus PRO ({formatPrice(monthlyPrice)}/oy):</strong> Cheksiz mahsulot, cheksiz broadcast va 5 tagacha sub-bot.
                      {debtExtras && ' Nasiya daftarida mijozga eslatma, chegara va Excel ham ochiladi.'}
                    </p>
                  </div>
                  {effectivePlan === 'unpaid' && (
                    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                      ⏳ 7 kunlik sinov tugagan. Do'kon ishlashi uchun {formatPrice(joinFee)} bir martalik Qo'shilish to'lovini to'lang.
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={upgradingPlan}
                    onClick={handleUpgradePro}
                    className="w-full rounded-xl bg-indigo-500 py-2.5 text-xs font-bold text-white hover:bg-indigo-400 disabled:opacity-50"
                  >
                    {upgradingPlan
                      ? 'Faollashtirilmoqda...'
                      : !isJoined
                      ? `Qo'shilish to'lovini to'lash (${formatPrice(joinFee)} · 1 marta)`
                      : effectivePlan === 'pro'
                      ? `PRO tarifni uzaytirish (30 kun · ${formatPrice(monthlyPrice)})`
                      : `⚡ PRO tarifga o'tish (${formatPrice(monthlyPrice)}/oy)`}
                  </button>
                </div>

                <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/60 p-4">
                  <p className="text-xs font-bold text-white">💳 Hisobni to'ldirish</p>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { amount: joinFee, label: "Qo'shilish" },
                      { amount: monthlyPrice, label: '1 oy' },
                      { amount: monthlyPrice * 3, label: '3 oy' },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setTopupAmount(String(preset.amount))}
                        className="rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-zinc-300 hover:border-indigo-400"
                      >
                        {formatPrice(preset.amount)} ({preset.label})
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={1000}
                    step={1000}
                    value={topupAmount}
                    onChange={(e) => setTopupAmount(e.target.value)}
                    placeholder={String(nextPayAmount)}
                    className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                  />

                  {qr?.enabled && (
                    <div className="space-y-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
                      <p className="text-[11px] font-bold text-emerald-300">
                        📱 QR kod / O'tkazma orqali to'lash
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {hasClickQr && (
                          <button
                            type="button"
                            onClick={() => setQrTab('click_qr')}
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                              activeQrTab === 'click_qr'
                                ? 'border-sky-400 bg-sky-500/20 text-white'
                                : 'border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
                            }`}
                          >
                            Click QR
                          </button>
                        )}
                        {hasPaynetQr && (
                          <button
                            type="button"
                            onClick={() => setQrTab('paynet_qr')}
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                              activeQrTab === 'paynet_qr'
                                ? 'border-emerald-400 bg-emerald-500/20 text-white'
                                : 'border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
                            }`}
                          >
                            Paynet QR
                          </button>
                        )}
                        {hasCard && (
                          <button
                            type="button"
                            onClick={() => setQrTab('card')}
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                              activeQrTab === 'card'
                                ? 'border-indigo-400 bg-indigo-500/20 text-white'
                                : 'border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
                            }`}
                          >
                            Karta (P2P)
                          </button>
                        )}
                      </div>

                      {activeQrTab === 'click_qr' && (
                        <div className="space-y-2 text-center">
                          {qr.click_qr_url && (
                            <>
                              <img
                                src={qr.click_qr_url}
                                alt="Click QR"
                                className="mx-auto h-44 w-44 rounded-xl bg-white p-2 object-contain"
                              />
                              <a
                                href={qr.click_qr_url}
                                download="click-qr.jpg"
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 hover:border-sky-400"
                              >
                                📥 QR kodni yuklab olish
                              </a>
                            </>
                          )}
                          {qr.click_pay_url && (
                            <a
                              href={qr.click_pay_url}
                              target="_blank"
                              rel="noreferrer"
                              className="block rounded-lg border border-sky-400/35 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                            >
                              🔗 Click ilovasida ochish
                            </a>
                          )}
                        </div>
                      )}

                      {activeQrTab === 'paynet_qr' && (
                        <div className="space-y-2 text-center">
                          {qr.paynet_qr_url && (
                            <>
                              <img
                                src={qr.paynet_qr_url}
                                alt="Paynet QR"
                                className="mx-auto h-44 w-44 rounded-xl bg-white p-2 object-contain"
                              />
                              <a
                                href={qr.paynet_qr_url}
                                download="paynet-qr.jpg"
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 hover:border-emerald-400"
                              >
                                📥 QR kodni yuklab olish
                              </a>
                            </>
                          )}
                          {qr.paynet_pay_url && (
                            <a
                              href={qr.paynet_pay_url}
                              target="_blank"
                              rel="noreferrer"
                              className="block rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                            >
                              🔗 Paynet ilovasida ochish
                            </a>
                          )}
                        </div>
                      )}

                      {activeQrTab === 'card' && qr.card_number && (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-zinc-900 px-3 py-2">
                          <div className="min-w-0">
                            <p className="font-mono text-xs font-bold text-white">{qr.card_number}</p>
                            {qr.card_holder && (
                              <p className="text-[11px] text-zinc-400">{qr.card_holder}</p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={handleCopyCard}
                            className="shrink-0 rounded-lg border border-white/10 bg-zinc-800 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 hover:border-indigo-400"
                          >
                            {copiedCard ? 'Nusxalandi' : 'Nusxalash'}
                          </button>
                        </div>
                      )}

                      {qr.admin_contact && (
                        <p className="text-[11px] text-zinc-400">
                          Chekni yuborish uchun admin: <span className="font-semibold text-zinc-200">{qr.admin_contact}</span>
                        </p>
                      )}

                      <button
                        type="button"
                        disabled={qrNotifying}
                        onClick={() => handleNotifyQrTopup(activeQrTab)}
                        className="w-full rounded-xl bg-emerald-500 py-2 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-50"
                      >
                        {qrNotifying ? 'Yuborilmoqda...' : "✅ To'lov qildim (Adminga xabar yuborish)"}
                      </button>
                    </div>
                  )}

                  {(paymentProviders?.click || paymentProviders?.payme || !qr?.enabled) && (
                    <div className="space-y-2 pt-1">
                      <p className="text-[11px] font-semibold text-zinc-400">
                        Avtomatik to'lov shlyuzi (Merchant API):
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {(['click', 'payme'] as const).map((prov) => (
                          <button
                            key={prov}
                            type="button"
                            onClick={() => setTopupProvider(prov)}
                            className={`rounded-lg border py-2 text-xs font-bold uppercase transition ${
                              topupProvider === prov
                                ? 'border-indigo-400 bg-indigo-500/20 text-white'
                                : 'border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
                            }`}
                          >
                            {prov}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={topupLoading}
                        onClick={handleCreateTopup}
                        className="w-full rounded-xl border border-indigo-400/40 bg-indigo-500/20 py-2 text-xs font-bold text-indigo-200 hover:bg-indigo-500/30 disabled:opacity-50"
                      >
                        {topupLoading ? 'Yaratilmoqda...' : `${topupProvider.toUpperCase()} orqali hisob-faktura yaratish`}
                      </button>
                      {topupCheckoutUrl && (
                        <a
                          href={topupCheckoutUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="block rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-center text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                        >
                          🔗 To'lov sahifasini ochish ({topupProvider.toUpperCase()})
                        </a>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/60 p-4">
                  <p className="text-xs font-bold text-white">Shaxsiy Sub-Bot ulash (1 tasi bepul)</p>
                  <p className="text-[11px] text-zinc-400">
                    @BotFather dan olingan tokenni kiriting — tizim avtomatik webhook ulab, mijozlarga faqat sizning do'koningizni ochadi. Bepul qo'shilishda 1 ta sub-bot abadiy bepul.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={botToken}
                      onChange={(e) => setBotToken(e.target.value)}
                      placeholder="123456789:AAH..."
                      className="flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <button
                      type="button"
                      disabled={!botToken.trim() || connectingBot}
                      onClick={handleConnectBot}
                      className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {connectingBot ? 'Ulanmoqda...' : 'Ulash'}
                    </button>
                  </div>
                  {shopBots.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {shopBots.map((b) => (
                        <div
                          key={b.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200"
                        >
                          <div className="min-w-0 truncate">
                            ✅ Ulangan bot:{' '}
                            <a
                              href={`https://t.me/${b.bot_username}`}
                              target="_blank"
                              rel="noreferrer"
                              className="font-bold underline hover:text-white"
                            >
                              @{b.bot_username}
                            </a>{' '}
                            <span className="text-emerald-300/70">(ID: {b.bot_id})</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDisconnectBot(b.id, b.bot_username)}
                            className="shrink-0 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2 py-1 text-[10px] font-bold text-rose-300 hover:bg-rose-500/20"
                          >
                            Uzish
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {domainEnabled && <DomainPanel slug={shop.slug} isPro={effectivePlan === 'pro'} />}

                {botMsg && (
                  <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/10 px-3.5 py-2.5 text-xs text-indigo-200">
                    {botMsg}
                  </div>
                )}
    </>
  );
}
