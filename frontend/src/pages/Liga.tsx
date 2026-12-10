import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addLeagueTeam,
  createLeague,
  fetchLeagueDetail,
  fetchLeagues,
  generateLeagueDraw,
  submitMatchResult,
  type League,
  type LeagueDetail,
} from '@/api/client';
import { haptic } from '@/sdk/telegram';
import { ArrowLeftIcon, CheckIcon, PlusIcon } from '@/components/ui/icons';

export default function Liga() {
  const [leagues, setLeagues] = useState<League[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<LeagueDetail | null>(null);
  const [leagueName, setLeagueName] = useState('');
  const [teamName, setTeamName] = useState('');
  const [scores, setScores] = useState<Record<number, { h: string; a: string }>>({});
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);

  const loadLeagues = async () => {
    try {
      const list = await fetchLeagues();
      setLeagues(list);
      setOffline(false);
      if (list.length > 0 && !selectedId) setSelectedId(list[0].id);
    } catch {
      setOffline(true);
    }
  };

  const loadDetail = async (id: number) => {
    try {
      const d = await fetchLeagueDetail(id);
      setDetail(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Liga ma’lumotlari yuklanmadi');
    }
  };

  useEffect(() => {
    loadLeagues();
  }, []);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId);
  }, [selectedId]);

  const handleCreateLeague = async () => {
    if (!leagueName.trim()) return;
    setError('');
    try {
      const created = await createLeague({ name: leagueName.trim(), season: '2026' });
      setLeagueName('');
      setLeagues((prev) => [created, ...prev]);
      setSelectedId(created.id);
      haptic('success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Liga yaratishda xatolik');
    }
  };

  const handleAddTeam = async () => {
    if (!selectedId || !teamName.trim()) return;
    setError('');
    try {
      await addLeagueTeam(selectedId, teamName.trim());
      setTeamName('');
      await loadDetail(selectedId);
      haptic('success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Jamoa qo‘shishda xatolik');
    }
  };

  const handleGenerateDraw = async () => {
    if (!selectedId) return;
    setError('');
    try {
      await generateLeagueDraw(selectedId);
      await loadDetail(selectedId);
      haptic('success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Qur’a tashlashda xatolik');
    }
  };

  const handleSaveScore = async (matchId: number) => {
    if (!selectedId) return;
    const s = scores[matchId] ?? { h: '0', a: '0' };
    try {
      await submitMatchResult(matchId, {
        home_score: Number(s.h || 0),
        away_score: Number(s.a || 0),
        scorers: [],
      });
      await loadDetail(selectedId);
      haptic('success');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Hisob saqlanmadi');
    }
  };

  const teamNameById = (id: number) =>
    detail?.standings.find((t) => t.id === id)?.name ?? `Jamoa #${id}`;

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
              <h1 className="text-sm font-extrabold sm:text-base">Futbol Ligalari</h1>
              <p className="text-[11px] text-zinc-500">Avtomatik qur'a + Turnir jadvali</p>
            </div>
          </div>
          {leagues.length > 0 && (
            <select
              value={selectedId ?? ''}
              onChange={(e) => setSelectedId(Number(e.target.value))}
              className="rounded-xl border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-white"
            >
              {leagues.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-5">
        {offline && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
            Backend API ulanmadi. Liga boshqaruvi uchun backendni ishga tushiring.
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        <section className="flex gap-2 rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
          <input
            type="text"
            value={leagueName}
            onChange={(e) => setLeagueName(e.target.value)}
            placeholder="Yangi liga nomi (masalan, Vodiy Kubogi 2026)"
            className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2 text-sm text-white"
          />
          <button
            onClick={handleCreateLeague}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-400"
          >
            <PlusIcon className="text-xs" /> Liga ochish
          </button>
        </section>

        {detail && (
          <>
            <section className="flex flex-wrap gap-2 rounded-2xl border border-white/10 bg-zinc-900/70 p-4">
              <input
                type="text"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="Jamoa nomi"
                className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
              />
              <button
                onClick={handleAddTeam}
                className="rounded-xl border border-white/10 bg-zinc-800 px-3.5 py-2 text-xs font-bold text-white"
              >
                + Jamoa
              </button>
              <button
                onClick={handleGenerateDraw}
                className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-400"
              >
                🎲 Avto qur'a
              </button>
            </section>

            {/* Turnir jadvali */}
            <section className="overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/80">
              <div className="border-b border-white/10 px-4 py-3 text-xs font-bold uppercase tracking-wider text-zinc-400">
                Turnir jadvali — {detail.league.name}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 text-[11px] text-zinc-500">
                    <tr>
                      <th className="px-4 py-2.5">#</th>
                      <th className="px-2 py-2.5">Jamoa</th>
                      <th className="px-2 py-2.5 text-center">O</th>
                      <th className="px-2 py-2.5 text-center">G</th>
                      <th className="px-2 py-2.5 text-center">D</th>
                      <th className="px-2 py-2.5 text-center">M</th>
                      <th className="px-2 py-2.5 text-center">T/F</th>
                      <th className="px-4 py-2.5 text-right">Ochko</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {detail.standings.map((t, i) => (
                      <tr key={t.id}>
                        <td className="px-4 py-2.5 font-bold text-zinc-400">{i + 1}</td>
                        <td className="px-2 py-2.5 font-bold text-white">{t.name}</td>
                        <td className="px-2 py-2.5 text-center tabular-nums">{t.played}</td>
                        <td className="px-2 py-2.5 text-center tabular-nums">{t.won}</td>
                        <td className="px-2 py-2.5 text-center tabular-nums">{t.drawn}</td>
                        <td className="px-2 py-2.5 text-center tabular-nums">{t.lost}</td>
                        <td className="px-2 py-2.5 text-center tabular-nums text-zinc-400">
                          {t.goals_for}:{t.goals_against}
                        </td>
                        <td className="px-4 py-2.5 text-right font-extrabold text-emerald-400 tabular-nums">
                          {t.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* O'yinlar taqvimi */}
            <section className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                O'yinlar
              </h2>
              {detail.matches.map((m) => {
                const sc = scores[m.id] ?? {
                  h: String(m.home_score ?? 0),
                  a: String(m.away_score ?? 0),
                };
                return (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-zinc-900/80 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="mr-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-zinc-400">
                        {m.round_number}-tur
                      </span>
                      <span className="font-bold text-white">{teamNameById(m.home_team_id)}</span>
                      <span className="mx-1.5 text-zinc-500">vs</span>
                      <span className="font-bold text-white">{teamNameById(m.away_team_id)}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        value={sc.h}
                        onChange={(e) =>
                          setScores((p) => ({ ...p, [m.id]: { ...sc, h: e.target.value } }))
                        }
                        className="w-12 rounded-lg border border-white/10 bg-zinc-950 py-1 text-center font-bold text-white"
                      />
                      <span>:</span>
                      <input
                        type="number"
                        min={0}
                        value={sc.a}
                        onChange={(e) =>
                          setScores((p) => ({ ...p, [m.id]: { ...sc, a: e.target.value } }))
                        }
                        className="w-12 rounded-lg border border-white/10 bg-zinc-950 py-1 text-center font-bold text-white"
                      />
                      <button
                        onClick={() => handleSaveScore(m.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-500 px-2.5 py-1.5 text-[11px] font-bold text-white"
                      >
                        <CheckIcon className="text-[11px]" /> Saqlash
                      </button>
                    </div>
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
