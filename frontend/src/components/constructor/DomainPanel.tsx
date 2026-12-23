import { useEffect, useState } from 'react';
import {
  ApiError,
  deleteShopDomainApi,
  fetchShopDomainApi,
  saveShopDomainApi,
  verifyShopDomainApi,
  type ShopDomainInfo,
} from '@/api/client';
import { CheckIcon, CopyIcon } from '@/components/ui/icons';

interface DomainPanelProps {
  slug: string;
  isPro: boolean;
}

/** Sotuvchi o'z domenini ulaydi: domen kiritish, DNS yozuvlari, tekshirish. */
export function DomainPanel({ slug, isPro }: DomainPanelProps) {
  const [info, setInfo] = useState<ShopDomainInfo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  useEffect(() => {
    let active = true;
    setInfo(null);
    setLoaded(false);
    setError('');
    fetchShopDomainApi(slug)
      .then((res) => {
        if (!active) return;
        setInfo(res);
        setLoaded(true);
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : "Domen holatini yuklab bo'lmadi");
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const run = async (action: () => Promise<ShopDomainInfo | null>) => {
    setBusy(true);
    setError('');
    try {
      setInfo(await action());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Server bilan bog'lanib bo'lmadi");
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = () => {
    if (!info || !window.confirm(`${info.domain} uzilsinmi? Sayt bu manzilda ochilmay qoladi.`)) return;
    void run(async () => {
      await deleteShopDomainApi(slug);
      return null;
    });
  };

  const handleCopy = (value: string) => {
    navigator.clipboard
      ?.writeText(value)
      .then(() => {
        setCopied(value);
        setTimeout(() => setCopied(''), 1800);
      })
      .catch(() => {});
  };

  return (
    <div className="space-y-3 rounded-xl border border-white/10 bg-zinc-950/60 p-4">
      <p className="text-xs font-bold text-white">🌐 O'z domeningiz (PRO)</p>

      {loaded && !info && (
        <>
          <p className="text-xs text-zinc-400">
            Domeningizni ulang, do'koningiz alohida sayt bo'lib ochiladi. Domenni avval ro'yxatdan
            o'tkazgan bo'lishingiz kerak.
          </p>
          {isPro ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void run(() => saveShopDomainApi(slug, input));
              }}
            >
              <input
                type="text"
                inputMode="url"
                autoCapitalize="none"
                spellCheck={false}
                aria-label="Domen"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="dokonim.uz"
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 text-base text-white outline-none focus:border-indigo-400 sm:text-sm"
              />
              <button
                type="submit"
                disabled={!input.trim() || busy}
                className="min-h-[44px] rounded-xl bg-emerald-500 px-4 text-xs font-bold text-white hover:bg-emerald-400 disabled:opacity-50"
              >
                Davom etish
              </button>
            </form>
          ) : (
            <p className="text-xs text-amber-200">Domen ulash uchun yuqorida PRO tarifni yoqing.</p>
          )}
        </>
      )}

      {info && (
        <>
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 break-all text-sm font-bold text-zinc-100">{info.domain}</p>
            <button
              type="button"
              disabled={busy}
              onClick={handleRemove}
              className="min-h-[36px] shrink-0 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 text-xs font-bold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
            >
              Uzish
            </button>
          </div>

          {info.is_verified ? (
            <div className="space-y-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <p>✅ Domen tasdiqlandi. Sayt odatda bir necha daqiqada ochiladi.</p>
              <a
                href={`https://${info.domain}`}
                target="_blank"
                rel="noreferrer"
                className="inline-block break-all font-bold underline"
              >
                https://{info.domain}
              </a>
              {!isPro && <p className="text-amber-200">PRO tarif tugagan, sayt vaqtincha yopiq.</p>}
            </div>
          ) : (
            <>
              <p className="text-xs text-zinc-400">
                Domen olgan saytingizda DNS bo'limini oching va shu yozuvlarni qo'shing. www bilan ham
                ochilishi uchun www.{info.domain} ga ham xuddi shunday A yozuvini qo'shing.
              </p>
              <ul className="space-y-2">
                {info.records.map((record) => (
                  <li
                    key={`${record.type}-${record.value}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-zinc-900 px-3 py-2"
                  >
                    <div className="min-w-0 text-xs">
                      <p className="break-all text-zinc-400">
                        <strong className="text-indigo-300">{record.type}</strong> {record.name}
                      </p>
                      <p className="mt-0.5 break-all font-mono text-zinc-100">{record.value}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(record.value)}
                      aria-label={`${record.type} qiymatini nusxalash`}
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-white/10 bg-zinc-800 text-zinc-200 hover:border-indigo-400"
                    >
                      {copied === record.value ? <CheckIcon className="text-emerald-400" /> : <CopyIcon />}
                    </button>
                  </li>
                ))}
              </ul>
              {info.problems.length > 0 && (
                <div
                  role="alert"
                  className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
                >
                  {info.problems.map((problem) => (
                    <p key={problem} className="break-words">
                      {problem}
                    </p>
                  ))}
                  <p className="text-amber-200/80">
                    Yozuvni hozir qo'shgan bo'lsangiz, u ko'rinishi uchun biroz vaqt ketishi mumkin.
                  </p>
                </div>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => verifyShopDomainApi(slug))}
                className="min-h-[44px] w-full rounded-xl bg-indigo-500 text-xs font-bold text-white hover:bg-indigo-400 disabled:opacity-50"
              >
                {busy ? 'Tekshirilmoqda...' : 'Tekshirish'}
              </button>
            </>
          )}
        </>
      )}

      {error && (
        <p role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      )}
    </div>
  );
}
