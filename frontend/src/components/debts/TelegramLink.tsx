import { useState } from 'react';
import { createDebtInviteApi, type DebtorItem } from '@/api/client';
import { shareTelegramLink } from '@/sdk/telegram';
import { errorText, primaryButtonClass, secondaryButtonClass } from './shared';

interface TelegramLinkProps {
  slug: string;
  debtor: DebtorItem;
  /** Mijozga xabarlar borayaptimi (PRO yoki sinov davri). */
  active: boolean;
  busy: boolean;
  onUnlink: () => void;
  onError: (message: string) => void;
}

/** Mijozni Telegramga ulash: u o'z qarzini ko'radi, tasdiqlaydi va eslatma oladi. */
export function TelegramLink({ slug, debtor, active, busy, onUnlink, onError }: TelegramLinkProps) {
  const [link, setLink] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);

  if (debtor.telegram_linked) {
    return (
      <div className="flex items-center justify-between gap-3 border-t border-platform-border pt-1 text-xs">
        {active ? (
          <span className="font-semibold text-platform-success">Telegramga ulangan</span>
        ) : (
          <span className="text-platform-muted">
            Telegramga ulangan, lekin PRO tarifsiz xabar bormaydi
          </span>
        )}
        {confirming ? (
          <span className="flex gap-3">
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="min-h-[44px] font-semibold text-platform-muted"
            >
              Yo&apos;q
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setConfirming(false);
                onUnlink();
              }}
              className="min-h-[44px] font-bold text-platform-danger disabled:opacity-50"
            >
              Ha, uzilsin
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="min-h-[44px] font-semibold text-platform-muted"
          >
            Uzish
          </button>
        )}
      </div>
    );
  }

  const create = async () => {
    setLoading(true);
    onError('');
    try {
      setLink((await createDebtInviteApi(slug, debtor.id)).link);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      onError("Nusxalab bo'lmadi, havolani qo'lda belgilang");
    }
  };

  if (!link) {
    return (
      <div className="flex items-center justify-between gap-3 border-t border-platform-border pt-1">
        <span className="text-xs text-platform-muted">Mijoz qarzini Telegramda ko&apos;rsin</span>
        <button
          type="button"
          disabled={loading}
          onClick={create}
          className="min-h-[44px] shrink-0 text-xs font-semibold text-platform-brand disabled:opacity-50"
        >
          Havola olish
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2 border-t border-platform-border pt-3">
      <p className="text-xs text-platform-muted">
        Havolani faqat shu mijozga yuboring, u bir marta ishlaydi.
      </p>
      <p className="select-all break-all rounded-md bg-platform-subtle px-3 py-2 text-xs">{link}</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={copy} className={secondaryButtonClass}>
          {copied ? 'Nusxalandi' : 'Nusxalash'}
        </button>
        <button
          type="button"
          onClick={() => shareTelegramLink(link, 'Nasiya daftaringiz')}
          className={primaryButtonClass}
        >
          Yuborish
        </button>
      </div>
    </div>
  );
}
