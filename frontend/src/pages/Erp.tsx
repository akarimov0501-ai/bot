import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addErpMember,
  createErpCompany,
  createErpWorkLog,
  editErpWorkLog,
  fetchErpCompanies,
  fetchErpDashboard,
  fetchErpMembers,
  fetchErpStages,
  fetchErpWorkLogs,
  type ErpCompany,
  type ErpDashboard,
  type ErpMember,
  type ErpStage,
  type ErpWorkLog,
} from '@/api/client';
import { formatPrice } from '@/data/mock';
import { haptic } from '@/sdk/telegram';
import { ArrowLeftIcon, CheckIcon, ClockIcon, PlusIcon } from '@/components/ui/icons';

const INDUSTRY_OPTIONS = [
  { key: 'poyabzal', label: '👞 Poyabzal sexi', desc: 'Bichish, Tikish, Tortish, Taglik, OTK' },
  { key: 'tikuv', label: '🧵 Tikuv sexi', desc: 'Bichish, Tikish, Averlok, Qadoqlash' },
  { key: 'mebel', label: '🪑 Mebel sexi', desc: 'Arralash, Kromka, Yig‘ish, O‘rnatish' },
  { key: 'erkin', label: '⚙️ Erkin shablon', desc: 'Universal 3 bosqichli ishlab chiqarish' },
] as const;

export default function Erp() {
  const [companies, setCompanies] = useState<ErpCompany[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [dashboard, setDashboard] = useState<ErpDashboard | null>(null);
  const [stages, setStages] = useState<ErpStage[]>([]);
  const [members, setMembers] = useState<ErpMember[]>([]);
  const [logs, setLogs] = useState<ErpWorkLog[]>([]);
  const [error, setError] = useState('');
  const [offlineDemo, setOfflineDemo] = useState(false);

  // Yangi sex yaratish (10 soniyalik sozlash)
  const [newName, setNewName] = useState('');
  const [newIndustry, setNewIndustry] = useState<'poyabzal' | 'tikuv' | 'mebel' | 'erkin'>('poyabzal');

  // Tezkor ish kiritish
  const [stageId, setStageId] = useState<number | ''>('');
  const [memberId, setMemberId] = useState<number | ''>('');
  const [qty, setQty] = useState('10');
  const [note, setNote] = useState('');
  const [newWorkerName, setNewWorkerName] = useState('');

  const loadCompanies = async () => {
    try {
      const list = await fetchErpCompanies();
      setCompanies(list);
      setOfflineDemo(false);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }
    } catch {
      setOfflineDemo(true);
    }
  };

  const loadWorkspace = async (companyId: number) => {
    try {
      const [dash, st, mem, wl] = await Promise.all([
        fetchErpDashboard(companyId),
        fetchErpStages(companyId),
        fetchErpMembers(companyId),
        fetchErpWorkLogs(companyId),
      ]);
      setDashboard(dash);
      setStages(st);
      setMembers(mem);
      setLogs(wl);
      if (st.length > 0 && !stageId) setStageId(st[0].id);
      if (mem.length > 0 && !memberId) setMemberId(mem[0].id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ma'lumotlarni yuklab bo'lmadi");
    }
  };

  useEffect(() => {
    loadCompanies();
  }, []);

  useEffect(() => {
    if (selectedId) loadWorkspace(selectedId);
  }, [selectedId]);

  const handleCreateCompany = async () => {
    if (!newName.trim()) return;
    setError('');
    try {
      const created = await createErpCompany({ name: newName.trim(), industry_type: newIndustry });
      setNewName('');
      setCompanies((prev) => [created, ...prev]);
      setSelectedId(created.id);
      haptic('success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sex yaratishda xatolik');
    }
  };

  const handleAddWorkLog = async () => {
    if (!selectedId) return;
    const parsedQty = Number(qty);
    if (!parsedQty || parsedQty < 1) return;
    setError('');
    try {
      await createErpWorkLog(selectedId, {
        member_id: memberId ? Number(memberId) : undefined,
        stage_id: stageId ? Number(stageId) : undefined,
        quantity: parsedQty,
        note: note.trim() || undefined,
      });
      setNote('');
      await loadWorkspace(selectedId);
      haptic('success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ish kiritishda xatolik');
    }
  };

  const handleQuickEditLog = async (log: ErpWorkLog) => {
    if (!selectedId) return;
    try {
      await editErpWorkLog(selectedId, log.id, { quantity: log.quantity + 1 });
      await loadWorkspace(selectedId);
      haptic('success');
    } catch (e) {
      setError(e instanceof Error ? e.message : '5 daqiqalik tahrir oynasi tugagan');
    }
  };

  const handleAddWorker = async () => {
    if (!selectedId || !newWorkerName.trim()) return;
    try {
      await addErpMember(selectedId, { full_name: newWorkerName.trim(), role: 'usta' });
      setNewWorkerName('');
      await loadWorkspace(selectedId);
      haptic('success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ishchi qo‘shishda xatolik');
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 pb-16">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#09090B]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3">
            <Link
              to="/catalog"
              className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-zinc-900 text-zinc-300 hover:text-white"
            >
              <ArrowLeftIcon className="text-sm" />
            </Link>
            <div>
              <h1 className="text-sm font-extrabold sm:text-base">Sex va Ishlab Chiqarish ERP</h1>
              <p className="text-[11px] text-zinc-500">
                Jonli Audit + 21:00 Hisobot + 30 kun PRO Trial
              </p>
            </div>
          </div>
          {companies.length > 0 && (
            <select
              value={selectedId ?? ''}
              onChange={(e) => setSelectedId(Number(e.target.value))}
              className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white"
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-5">
        {offlineDemo && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
            Backend API hozir ishlamayapti. Sex ERP to'liq ishlashi uchun backendni (`uvicorn app.main:app`) ishga tushiring.
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-300">
            {error}
          </div>
        )}

        {/* 10 soniyalik sex yaratish */}
        <section className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              10 soniyalik sex sozlash
            </h2>
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
              30 kun PRO bepul
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {INDUSTRY_OPTIONS.map((ind) => (
              <button
                key={ind.key}
                type="button"
                onClick={() => setNewIndustry(ind.key)}
                className={`rounded-xl border p-3 text-left transition ${
                  newIndustry === ind.key
                    ? 'border-indigo-500 bg-indigo-500/15'
                    : 'border-white/10 bg-zinc-950 hover:border-white/20'
                }`}
              >
                <div className="text-xs font-bold text-white">{ind.label}</div>
                <div className="mt-0.5 text-[11px] text-zinc-400">{ind.desc}</div>
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Sex nomi (masalan, Farg'ona Poyabzal)"
              className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2 text-sm text-white placeholder:text-zinc-500 outline-none focus:border-indigo-500"
            />
            <button
              onClick={handleCreateCompany}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-400"
            >
              <PlusIcon className="text-xs" /> Ochish
            </button>
          </div>
        </section>

        {dashboard && (
          <>
            {/* Rolga mos ko'rsatkichlar */}
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-white/10 bg-zinc-900 p-3.5">
                <p className="text-[11px] text-zinc-500">Bugungi ish</p>
                <p className="mt-1 text-xl font-extrabold text-white tabular-nums">
                  {dashboard.today_quantity} ta
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-zinc-900 p-3.5">
                <p className="text-[11px] text-zinc-500">Sizning rolingiz</p>
                <p className="mt-1 text-base font-extrabold uppercase text-indigo-400">
                  {dashboard.role}
                </p>
              </div>
              {dashboard.role === 'owner' && (
                <>
                  <div className="rounded-2xl border border-white/10 bg-zinc-900 p-3.5">
                    <p className="text-[11px] text-zinc-500">Bugungi ish haqi</p>
                    <p className="mt-1 text-base font-extrabold text-amber-300 tabular-nums">
                      {formatPrice(Number(dashboard.today_payroll ?? 0))}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-zinc-900 p-3.5">
                    <p className="text-[11px] text-zinc-500">Taxminiy foyda</p>
                    <p className="mt-1 text-base font-extrabold text-emerald-400 tabular-nums">
                      {formatPrice(Number(dashboard.today_estimated_profit ?? 0))}
                    </p>
                  </div>
                </>
              )}
              {dashboard.role === 'usta' && (
                <div className="rounded-2xl border border-white/10 bg-zinc-900 p-3.5">
                  <p className="text-[11px] text-zinc-500">Mening pulim</p>
                  <p className="mt-1 text-base font-extrabold text-emerald-400 tabular-nums">
                    {formatPrice(Number(dashboard.my_earnings ?? 0))}
                  </p>
                </div>
              )}
              {dashboard.role === 'brigadir' && (
                <div className="col-span-2 rounded-2xl border border-white/10 bg-zinc-900 p-3.5">
                  <p className="text-[11px] text-zinc-500">Moliyaviy ma'lumotlar</p>
                  <p className="mt-1 text-xs font-semibold text-zinc-400">
                    Brigadir roli uchun pul raqamlari yashirilgan
                  </p>
                </div>
              )}
            </section>

            {/* Tezkor ish kiritish */}
            <section className="rounded-2xl border border-white/10 bg-zinc-900/70 p-4 space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Ish kiritish (Jonli Audit)
              </h2>
              <div className="grid gap-2.5 sm:grid-cols-3">
                <select
                  value={stageId}
                  onChange={(e) => setStageId(Number(e.target.value))}
                  className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                >
                  {stages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <select
                  value={memberId}
                  onChange={(e) => setMemberId(Number(e.target.value))}
                  className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name} ({m.role})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  placeholder="Soni"
                  className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Izoh (ixtiyoriy)"
                  className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                />
                <button
                  onClick={handleAddWorkLog}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-400"
                >
                  <CheckIcon className="text-xs" /> Kiritish
                </button>
              </div>
            </section>

            {/* Ishchi qo'shish (5 bepul limit) */}
            {dashboard.role !== 'usta' && (
              <section className="flex gap-2 rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
                <input
                  type="text"
                  value={newWorkerName}
                  onChange={(e) => setNewWorkerName(e.target.value)}
                  placeholder="Yangi usta ismi"
                  className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                />
                <button
                  onClick={handleAddWorker}
                  className="rounded-xl border border-white/10 bg-zinc-800 px-4 py-2 text-xs font-bold text-white hover:bg-zinc-700"
                >
                  + Ishchi qo'shish
                </button>
              </section>
            )}

            {/* So'nggi ish qaydlari + 5 daqiqalik tahrir */}
            <section className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                So'nggi ishlar (5 daqiqa tahrirlash oynasi)
              </h2>
              {logs.map((l) => {
                const canEdit = new Date(l.editable_until).getTime() > Date.now();
                const stageName = stages.find((s) => s.id === l.stage_id)?.name ?? 'Bosqich';
                const memberName = members.find((m) => m.id === l.member_id)?.full_name ?? `#${l.member_id}`;
                return (
                  <div
                    key={l.id}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-zinc-900/80 px-4 py-3"
                  >
                    <div>
                      <p className="text-xs font-bold text-white">
                        {memberName} — {stageName}
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        Miqdor: <strong className="text-zinc-200">{l.quantity} ta</strong>
                        {l.total_pay !== null && l.total_pay !== undefined && (
                          <> · {formatPrice(Number(l.total_pay))}</>
                        )}
                      </p>
                    </div>
                    {canEdit ? (
                      <button
                        onClick={() => handleQuickEditLog(l)}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-bold text-indigo-300"
                      >
                        <ClockIcon className="text-[11px]" /> +1 tuzatish
                      </button>
                    ) : (
                      <span className="text-[10px] text-zinc-500">Yopilgan</span>
                    )}
                  </div>
                );
              })}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
