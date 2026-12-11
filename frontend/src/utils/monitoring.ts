/**
 * Yengil frontend xatolik monitoringi (Sentry envelope API orqali).
 * VITE_SENTRY_DSN sozlangan bo'lsa, kutilmagan xatoliklar va unhandledrejection lar yuboriladi.
 */

function parseSentryDsn(dsn: string): { endpoint: string; publicKey: string } | null {
  try {
    const url = new URL(dsn);
    const projectId = url.pathname.replace(/^\/+/, '');
    const publicKey = url.username;
    if (!projectId || !publicKey) return null;
    const base = `${url.protocol}//${url.host}`;
    return {
      endpoint: `${base}/api/${projectId}/envelope/?sentry_key=${encodeURIComponent(publicKey)}&sentry_version=7`,
      publicKey,
    };
  } catch {
    return null;
  }
}

export function initFrontendMonitoring(): void {
  const dsn = (import.meta.env.VITE_SENTRY_DSN as string | undefined)?.trim();
  if (!dsn) return;
  const parsed = parseSentryDsn(dsn);
  if (!parsed) return;

  const sendEvent = (message: string, stack?: string) => {
    const eventId = crypto.randomUUID?.().replace(/-/g, '') ?? `${Date.now()}`;
    const header = JSON.stringify({ event_id: eventId, dsn });
    const itemHeader = JSON.stringify({ type: 'event' });
    const payload = JSON.stringify({
      event_id: eventId,
      level: 'error',
      platform: 'javascript',
      environment: import.meta.env.MODE,
      message,
      extra: {
        url: window.location.href,
        stack,
      },
    });
    const body = `${header}\n${itemHeader}\n${payload}`;
    try {
      navigator.sendBeacon?.(parsed.endpoint, body);
    } catch {
      /* ignore */
    }
  };

  window.addEventListener('error', (event) => {
    sendEvent(event.message || 'Unhandled error', event.error?.stack);
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
    const stack = event.reason instanceof Error ? event.reason.stack : undefined;
    sendEvent(`UnhandledRejection: ${reason}`, stack);
  });
}
