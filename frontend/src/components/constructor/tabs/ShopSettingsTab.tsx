import { Field, TextField, Toggle } from '@/components/constructor/controls';
import { SHOP_CATEGORY_TYPES, UZ_REGIONS, getDistrictsForRegion } from '@/data/constants';
import { TrashIcon } from '@/components/ui/icons';
import type { Shop } from '@/types';

const REGION_OPTIONS = UZ_REGIONS;
const CATEGORY_TYPE_OPTIONS = SHOP_CATEGORY_TYPES;

const dayOptions = [
  { value: 1, label: 'Du' },
  { value: 2, label: 'Se' },
  { value: 3, label: 'Ch' },
  { value: 4, label: 'Pa' },
  { value: 5, label: 'Ju' },
  { value: 6, label: 'Sha' },
  { value: 7, label: 'Yak' },
];

export interface ShopSettingsTabProps {
  shop: Shop;
  patchShop: (p: Partial<Shop>) => void;
  toggleDay: (day: number) => void;
  isOwner: boolean;
  onlineLoaded: boolean;
  confirmDeleteShop: boolean;
  deletingShop: boolean;
  setConfirmDeleteShop: (v: boolean) => void;
  setSaveError: (v: string) => void;
  handleDeleteShop: () => void;
}

export function ShopSettingsTab({
  shop,
  patchShop,
  toggleDay,
  isOwner,
  onlineLoaded,
  confirmDeleteShop,
  deletingShop,
  setConfirmDeleteShop,
  setSaveError,
  handleDeleteShop,
}: ShopSettingsTabProps) {
  const patch = { shop: patchShop };
  const districtOptions = getDistrictsForRegion(shop.region);
  return (
    <>
                <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/40 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Asosiy ma'lumotlar
                  </p>
                  <TextField
                    label="Do'kon nomi"
                    value={shop.name}
                    onChange={(name) => patch.shop({ name })}
                    placeholder="Masalan: Madina Tortlari"
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Viloyat">
                      <select
                        value={shop.region}
                        onChange={(e) => {
                          const nextRegion = e.target.value;
                          const nextDistricts = getDistrictsForRegion(nextRegion);
                          patch.shop({
                            region: nextRegion,
                            district: nextDistricts.includes(shop.district)
                              ? shop.district
                              : (nextDistricts[0] ?? ''),
                          });
                        }}
                        className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                      >
                        {!REGION_OPTIONS.includes(shop.region) && (
                          <option value={shop.region}>{shop.region}</option>
                        )}
                        {REGION_OPTIONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Shahar / Tuman">
                      <select
                        value={shop.district}
                        onChange={(e) => patch.shop({ district: e.target.value })}
                        className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                      >
                        {shop.district && !districtOptions.includes(shop.district) && (
                          <option value={shop.district}>{shop.district}</option>
                        )}
                        {districtOptions.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <Field label="Soha">
                    <select
                      value={shop.category_type}
                      onChange={(e) => patch.shop({ category_type: e.target.value })}
                      className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                    >
                      {!CATEGORY_TYPE_OPTIONS.includes(shop.category_type) && (
                        <option value={shop.category_type}>{shop.category_type}</option>
                      )}
                      {CATEGORY_TYPE_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>

                <Toggle
                  label="Naqd pul"
                  checked={shop.payment_cash_enabled}
                  onChange={(nextCash) => {
                    if (!nextCash && !shop.payment_card_enabled) {
                      setSaveError("Kamida bitta to'lov usuli yoqilgan bo'lishi kerak");
                      return;
                    }
                    setSaveError('');
                    patch.shop({ payment_cash_enabled: nextCash });
                  }}
                  hint="Buyurtmani qabul qilganda naqd to'lash"
                />
                <Toggle
                  label="Kartaga o'tkazma"
                  checked={Boolean(shop.payment_card_enabled)}
                  onChange={(nextCard) => {
                    if (!nextCard && !shop.payment_cash_enabled) {
                      setSaveError("Kamida bitta to'lov usuli yoqilgan bo'lishi kerak");
                      return;
                    }
                    setSaveError('');
                    patch.shop({ payment_card_enabled: nextCard });
                  }}
                  hint="Mijoz karta raqamini ko'rib, o'zi o'tkazadi"
                />
                {shop.payment_card_enabled && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                      label="Karta raqami"
                      value={shop.payment_card_number ?? ''}
                      onChange={(payment_card_number) => patch.shop({ payment_card_number })}
                      placeholder="8600 0000 0000 0000"
                    />
                    <TextField
                      label="Karta egasi"
                      value={shop.payment_card_holder ?? ''}
                      onChange={(payment_card_holder) => patch.shop({ payment_card_holder })}
                      placeholder="ISM FAMILIYA"
                    />
                  </div>
                )}
                <Field label="Eng kam tayyorlanish vaqti (soat)" hint="0 — tezkor buyurtma">
                  <input
                    type="number"
                    min={0}
                    max={720}
                    value={shop.min_prep_hours ?? 0}
                    onChange={(e) =>
                      patch.shop({ min_prep_hours: Math.min(720, Math.max(0, Number(e.target.value) || 0)) })
                    }
                    className="w-full rounded-xl border border-white/10 bg-zinc-950/70 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                  />
                </Field>

                <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/10 bg-zinc-950/40 p-4 sm:grid-cols-2">
                  <Field label="Yetkazib berish narxi (so'm)" hint="0 — bepul yetkazib berish">
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      value={shop.delivery_fee ?? 0}
                      onChange={(e) =>
                        patch.shop({ delivery_fee: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="w-full rounded-xl border border-white/10 bg-zinc-950/70 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                    />
                  </Field>
                  <Field
                    label="Bepul yetkazish chegarasi (so'm)"
                    hint="Masalan: 150000 — shu summadan bepul"
                  >
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={shop.free_delivery_threshold ?? ''}
                      onChange={(e) =>
                        patch.shop({
                          free_delivery_threshold: e.target.value
                            ? Math.max(0, Number(e.target.value) || 0)
                            : null,
                        })
                      }
                      placeholder="Ixtiyoriy"
                      className="w-full rounded-xl border border-white/10 bg-zinc-950/70 px-3.5 py-2.5 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                    />
                  </Field>
                </div>

                <div className="space-y-4 rounded-xl border border-white/10 bg-zinc-950/40 p-4">
                  <Toggle
                    label="Ish vaqtini vitrinda ko'rsatish"
                    checked={Boolean(shop.work_hours_json?.enabled)}
                    onChange={(enabled) =>
                      patch.shop({
                        work_hours_json: {
                          enabled,
                          open: shop.work_hours_json?.open ?? '09:00',
                          close: shop.work_hours_json?.close ?? '20:00',
                          days:
                            shop.work_hours_json?.days && shop.work_hours_json.days.length > 0
                              ? shop.work_hours_json.days
                              : [1, 2, 3, 4, 5, 6, 7],
                        },
                      })
                    }
                    hint="Mijozlar Ochilish/Yopilish vaqtini ko'radi"
                  />
                  {shop.work_hours_json?.enabled && (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <Field label="Ochilish vaqti">
                          <input
                            type="time"
                            value={shop.work_hours_json.open}
                            onChange={(e) =>
                              patch.shop({
                                work_hours_json: { ...shop.work_hours_json!, open: e.target.value },
                              })
                            }
                            className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                          />
                        </Field>
                        <Field label="Yopilish vaqti">
                          <input
                            type="time"
                            value={shop.work_hours_json.close}
                            onChange={(e) =>
                              patch.shop({
                                work_hours_json: { ...shop.work_hours_json!, close: e.target.value },
                              })
                            }
                            className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-indigo-400"
                          />
                        </Field>
                      </div>
                      <Field label="Ish kunlari">
                        <div className="flex flex-wrap gap-1.5">
                          {dayOptions.map((d) => {
                            const active = shop.work_hours_json!.days.includes(d.value);
                            return (
                              <button
                                key={d.value}
                                type="button"
                                onClick={() => toggleDay(d.value)}
                                className={`h-9 w-11 rounded-xl text-xs font-bold transition ${
                                  active
                                    ? 'bg-indigo-500 text-white'
                                    : 'border border-white/10 bg-zinc-900 text-zinc-400 hover:text-white'
                                }`}
                              >
                                {d.label}
                              </button>
                            );
                          })}
                        </div>
                      </Field>
                    </>
                  )}
                </div>

                {onlineLoaded && isOwner && (
                  <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-rose-300">Do'konni o'chirish</p>
                        <p className="mt-0.5 text-[11px] text-zinc-400">
                          Barcha mahsulotlar, kategoriyalar va buyurtmalar tarixi o'chiriladi.
                        </p>
                      </div>
                      {!confirmDeleteShop ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteShop(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                        >
                          <TrashIcon className="text-xs" /> O'chirish
                        </button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteShop(false)}
                            className="rounded-xl border border-white/10 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white"
                          >
                            Bekor
                          </button>
                          <button
                            type="button"
                            disabled={deletingShop}
                            onClick={handleDeleteShop}
                            className="rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                          >
                            {deletingShop ? "O'chirilmoqda..." : "Ha, o'chirish"}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
    </>
  );
}
