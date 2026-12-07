'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
}

/**
 * Registers the service worker for the cashier scope (that is what makes the
 * screen installable) and offers the browser's install prompt when it fires.
 * iOS Safari never fires it, so the hint text stays visible.
 */
export function InstallPrompt({ label, hint }: { label: string; hint: string }) {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/cashier/' }).catch(() => undefined);
    }
    if (window.matchMedia('(display-mode: standalone)').matches) setInstalled(true);

    const onPrompt = (raw: Event) => {
      raw.preventDefault();
      setEvent(raw as InstallEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (installed) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {event ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={async () => {
            await event.prompt();
            setEvent(null);
          }}
        >
          {label}
        </Button>
      ) : null}
      <p className="text-[11px] text-muted-foreground">{hint}</p>
    </div>
  );
}
