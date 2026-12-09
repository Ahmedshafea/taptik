'use client';

import { useEffect } from 'react';

/**
 * Signing out is a POST, on purpose: no link, prefetch or page that merely gets
 * fetched can log someone out. Typing /logout into the address bar is a GET, so
 * this page turns it into that POST for them and the button stays as the
 * fallback if scripts are off or the request is slow.
 */
export function AutoLogout({ label, hint }: { label: string; hint: string }) {
  useEffect(() => {
    const form = document.getElementById('logout-form') as HTMLFormElement | null;
    form?.requestSubmit();
  }, []);

  return (
    <form id="logout-form" action="/api/logout" method="post" className="space-y-3">
      <button type="submit" className="w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground">
        {label}
      </button>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </form>
  );
}
