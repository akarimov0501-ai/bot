import { TextField, Toggle } from '@/components/constructor/controls';
import { formatPrice } from '@/data/mock';
import { CheckIcon, CopyIcon } from '@/components/ui/icons';
import type { CustomBotInfo } from '@/api/client';
import type { Shop } from '@/types';

export interface PlanBotTabProps {
  shop: Shop;
  patchShop: (p: Partial<Shop>) => void;
  copiedLink: boolean;
  handleCopyShopLink: () => void;
  effectivePlan: string;
  trialEndsAt: string | null;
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
    shopBots,
    botToken,
    connectingBot,
    botMsg,
    setBotToken,
    handleConnectBot,
    handleDisconnectBot,
  } = props;
  const patch = { shop: patchShop };
  return (
    <>
                <Toggle
                  label="Umumiy Katalogda ko'rinish (Opt-in)"
                  checked={shop.is_public}
                  onChange={(is_public) => patch.shop({ is_public })}
                  hint="Yoqilsa, do'kon Viloyat → Shahar → Soha bo'yicha katalogga chiqadi"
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
                  onChange={(channel_id) => patch.shop({ channel_id })}
                  placeholder="-1001234567890 yoki @kanal_username"
                  hint="Yangi buyurtma cheklari shu kanalga inline tugmalar bilan boradi"
                />

                <div className="space-y-2.5 rounded-xl border border-white/10 bg-zinc-950/60 p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">Hamyon balansi:</span>
                    <strong className="text-emerald-400 tabular-nums">{formatPrice(walletBalance)}</strong>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">Joriy tarif:</span>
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
                  <button
                    type="button"
                    disabled={upgradingPlan}
                    onClick={handleUpgradePro}
                    className="w-full rounded-xl bg-indigo-500 py-2.5 text-xs font-bold text-white hover:bg-indigo-400 disabled:opacity-50"
                  >
                    {upgradingPlan
                      ? 'Faollashtirilmoqda...'
                      : effectivePlan === 'pro'
                      ? "PRO tarifni 30 kunga uzaytirish (49 000 so'm)"
                      : "PRO tarifni hamyondan faollashtirish (49 000 so'm/oy)"}
                  </button>
                </div>

                <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/60 p-4">
                  <p className="text-xs font-bold text-white">💳 Hisobni to'ldirish (Click / Payme)</p>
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
                  <div className="flex flex-wrap gap-1.5">
                    {[49000, 98000, 147000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTopupAmount(String(preset))}
                        className="rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-zinc-300 hover:border-indigo-400"
                      >
                        {formatPrice(preset)}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={1000}
                      step={1000}
                      value={topupAmount}
                      onChange={(e) => setTopupAmount(e.target.value)}
                      placeholder="49000"
                      className="flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                    />
                    <button
                      type="button"
                      disabled={topupLoading}
                      onClick={handleCreateTopup}
                      className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {topupLoading ? 'Yaratilmoqda...' : "To'ldirish"}
                    </button>
                  </div>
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

                <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/60 p-4">
                  <p className="text-xs font-bold text-white">Shaxsiy Sub-Bot ulash (PRO)</p>
                  <p className="text-[11px] text-zinc-400">
                    @BotFather dan olingan tokenni kiriting — tizim avtomatik webhook ulab, mijozlarga faqat sizning do'koningizni ochadi.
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

                {botMsg && (
                  <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/10 px-3.5 py-2.5 text-xs text-indigo-200">
                    {botMsg}
                  </div>
                )}
    </>
  );
}
