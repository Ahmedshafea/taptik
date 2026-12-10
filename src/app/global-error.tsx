'use client';

import { useEffect } from 'react';
import { reportClientError } from '@/lib/report-client-error';

/**
 * Last resort when the root layout itself fails: no translations or styles are
 * loaded here, so the text is in both languages and the styling is inline.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error, 'global-error');
  }, [error]);

  return (
    <html lang="ar" dir="rtl">
      <body style={{ margin: 0, fontFamily: 'system-ui, sans-serif', background: '#f6f8f7', color: '#1f2a28' }}>
        <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
          <div style={{ maxWidth: 360 }}>
            <p style={{ fontSize: 18, fontWeight: 700, margin: '0 0 8px' }}>حصلت مشكلة. جرّب تاني بعد لحظة.</p>
            <p dir="ltr" style={{ fontSize: 14, margin: '0 0 16px', color: '#5b6b68' }}>
              Something went wrong. Please try again in a moment.
            </p>
            <button
              type="button"
              onClick={reset}
              style={{ height: 36, padding: '0 16px', borderRadius: 8, border: '1px solid #c9d3d1', background: '#fff', cursor: 'pointer' }}
            >
              حاول تاني · Try again
            </button>
            {error.digest ? (
              <p dir="ltr" style={{ fontSize: 12, marginTop: 16, color: '#8a9895' }}>
                {error.digest}
              </p>
            ) : null}
          </div>
        </main>
      </body>
    </html>
  );
}
