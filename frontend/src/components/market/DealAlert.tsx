import { useEffect, useState } from 'react';
import {
  ApiError,
  deleteDealAlertApi,
  fetchDealAlertApi,
  saveDealAlertApi,
  type DealAlertSettings,
} from '@/api/client';
import { haptic, requestWriteAccess } from '@/sdk/telegram';
import { RegionSelects } from './RegionSelects';

const primaryButton =
  'min-h-[44px] rounded-md bg-platform-ink px-4 text-sm font-semibold text-platform-bg transition hover:bg-platform-brand disabled:opacity-60';
const textButton =
  'min-h-[44px] px-1 text-sm font-semibold underline underline-offset-4 hover:text-platform-brand disabled:opacity-60';

/** Hududdagi yangi chegirmalar haqida kunlik Telegram xabariga yozilish. */
export function DealAlert({ region, district }: { region: string; district: string }) {
  // undefined: hali noma'lum yoki bu yerda yozilib bo'lmaydi (masalan, sub-botda)
  const [saved, setSaved] = useState<DealAlertSettings | null | undefined>(undefined);
  const [draft, setDraft] = useState<{ region: string; district: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchDealAlertApi()
      .then((alert) => active && setSaved(alert))
      .catch(() => {
        /* ro'yxat bu bo'limsiz ham ishlaydi */
      });
    return () => {
      active = false;
    };
  }, []);

  if (saved === undefined) return null;

  const run = async (action: () => Promise<DealAlertSettings | null>) => {
    setBusy(true);
    setError('');
    try {
      setSaved(await action());
      setDraft(null);
      haptic('success');
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : "Internet aloqasini tekshirib, qayta urinib ko'ring.",
      );
    } finally {
      setBusy(false);
    }
  };

  const save = async (next: { region: string; district: string }) => {
    if (!next.region) {
      setError('Viloyatni tanlang');
      return;
    }
    if (!(await requestWriteAccess())) {
      setError('Xabar kelishi uchun botga yozishga ruxsat bering.');
      return;
    }
    await run(() => saveDealAlertApi(next));
  };

  return (
    <section
      aria-label="Yangi chegirmalar haqida xabar"
      className="rounded-lg border border-platform-border bg-platform-surface p-3.5 text-sm"
    >
      {draft ? (
        <>
          <p className="font-semibold">Qaysi hududdagi chegirmalar kerak?</p>
          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
            <RegionSelects
              region={draft.region}
              district={draft.district}
              emptyRegion="Viloyatni tanlang"
              onChange={(r, d) => {
                setError('');
                setDraft({ region: r, district: d });
              }}
            />
          </div>
          <div className="mt-2.5 flex items-center gap-4">
            <button type="button" disabled={busy} onClick={() => save(draft)} className={primaryButton}>
              {busy ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setDraft(null);
                setError('');
              }}
              className={textButton}
            >
              Bekor qilish
            </button>
          </div>
        </>
      ) : saved ? (
        <>
          <p>
            Yangi chegirmalar haqida xabar olasiz:{' '}
            <strong>{saved.district ? `${saved.region}, ${saved.district}` : saved.region}</strong>
          </p>
          <div className="mt-1 flex gap-4">
            <button
              type="button"
              disabled={busy}
              onClick={() => setDraft({ region: saved.region, district: saved.district ?? '' })}
              className={textButton}
            >
              O'zgartirish
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await deleteDealAlertApi();
                  return null;
                })
              }
              className={textButton}
            >
              O'chirish
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 basis-52">
            Hududingizda yangi chegirma chiqsa, kuniga bir marta Telegramda xabar beramiz.
          </p>
          <button type="button" onClick={() => setDraft({ region, district })} className={primaryButton}>
            Xabar olish
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 font-semibold text-platform-danger">
          {error}
        </p>
      )}
    </section>
  );
}
