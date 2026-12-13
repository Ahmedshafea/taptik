/**
 * Sends a browser error to /api/client-error, which passes it to Sentry from the
 * server. This keeps Sentry's browser SDK (about 40 kB) off every page, the
 * public menu included, and needs no change to the content security policy.
 * At most 5 reports per page load; nothing is sent in development.
 */
let sent = 0;

export function reportClientError(error: unknown, source: string): void {
  if (process.env.NODE_ENV !== 'production' || typeof window === 'undefined' || sent >= 5) return;
  // a request cancelled because the guest left the page (Next aborts its fetches on pagehide): not a fault
  if ((error as { name?: unknown } | null)?.name === 'AbortError') return;
  sent += 1;
  const err = error instanceof Error ? error : new Error(typeof error === 'string' ? error : 'Non-error thrown');
  const body = JSON.stringify({
    source,
    name: err.name.slice(0, 100),
    message: err.message.slice(0, 500),
    stack: (err.stack ?? '').slice(0, 4000),
    digest: (err as Error & { digest?: string }).digest ?? null,
    path: window.location.pathname.slice(0, 300),
  });
  try {
    if (!navigator.sendBeacon?.('/api/client-error', new Blob([body], { type: 'application/json' }))) {
      void fetch('/api/client-error', { method: 'POST', body, keepalive: true, headers: { 'content-type': 'application/json' } });
    }
  } catch {
    // reporting must never break the page
  }
}
