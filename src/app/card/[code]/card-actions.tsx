'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Bell, BellOff, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function CardActions({ code, wallet, pushKey = null }: { code: string; wallet: 'on' | 'off'; pushKey?: string | null }) {
  const t = useTranslations('card');
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    setIsIos(/iphone|ipad|ipod/i.test(navigator.userAgent));

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/card/' }).catch(() => {});
    }

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  return (
    <div className="space-y-2">
      {installed ? (
        <p className="rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{t('installed')}</p>
      ) : prompt ? (
        <Button
          variant="outline"
          className="w-full"
          onClick={async () => {
            await prompt.prompt();
            await prompt.userChoice;
            setPrompt(null);
          }}
        >
          <Download className="h-4 w-4" />
          {t('addHome')}
        </Button>
      ) : (
        <p className="hint-text">{isIos ? t('addHomeIos') : t('addHomeHint')}</p>
      )}

      {pushKey ? <CardNotifications code={code} pushKey={pushKey} isIos={isIos} /> : null}

      {wallet === 'on' ? (
        <a
          href={`/api/wallet/save?code=${encodeURIComponent(code)}`}
          className="mx-auto block w-fit p-2"
          aria-label={t('googleWalletAlt')}
        >
          {/* Google's official asset, proportional, never recoloured; 48dp min height */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/google-wallet/add-to-google-wallet.png" alt={t('googleWalletAlt')} style={{ height: 48, width: 'auto' }} />
        </a>
      ) : null /* no button at all until Google Wallet is set up on the platform */}
      <p className="hint-text text-center">{t('offline')}</p>
      <span className="hidden" data-card={code} />
    </div>
  );
}

const toKey = (base64: string) => {
  const padded = `${base64}${'='.repeat((4 - (base64.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(padded);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
};

type PushState = 'loading' | 'unsupported' | 'needsInstall' | 'denied' | 'off' | 'on' | 'busy';

/**
 * «Turn on notifications» for this card: the phone asks the guest, and the shop's stamps,
 * rewards and messages arrive as notifications. iPhones allow it only once the card is on
 * the home screen.
 */
function CardNotifications({ code, pushKey, isIos }: { code: string; pushKey: string; isIos: boolean }) {
  const t = useTranslations('card');
  const [state, setState] = useState<PushState>('loading');

  useEffect(() => {
    let alive = true;
    (async () => {
      const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        if (alive) setState(isIos && !standalone ? 'needsInstall' : 'unsupported');
        return;
      }
      if (Notification.permission === 'denied') {
        if (alive) setState('denied');
        return;
      }
      const registration = await navigator.serviceWorker.getRegistration('/card/');
      const existing = await registration?.pushManager.getSubscription();
      if (alive) setState(existing ? 'on' : 'off');
    })().catch(() => alive && setState('unsupported'));
    return () => {
      alive = false;
    };
  }, [isIos]);

  const turnOn = async () => {
    setState('busy');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'denied' : 'off');
        return;
      }
      const registration = (await navigator.serviceWorker.getRegistration('/card/')) ?? (await navigator.serviceWorker.register('/sw.js', { scope: '/card/' }));
      await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(pushKey) }));
      const response = await fetch('/api/push', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code, subscription: subscription.toJSON() }),
      });
      setState(response.ok ? 'on' : 'off');
    } catch {
      setState('off');
    }
  };

  const turnOff = async () => {
    setState('busy');
    try {
      const registration = await navigator.serviceWorker.getRegistration('/card/');
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await fetch('/api/push', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
        await subscription.unsubscribe();
      }
    } finally {
      setState('off');
    }
  };

  if (state === 'loading' || state === 'unsupported') return null;
  if (state === 'needsInstall') return <p className="hint-text" data-testid="push-needs-install">{t('pushNeedsInstall')}</p>;
  if (state === 'denied') return <p className="hint-text" data-testid="push-denied">{t('pushDenied')}</p>;
  if (state === 'on') {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-800" data-testid="push-on">
        <span className="flex items-center gap-1.5">
          <Bell className="h-3.5 w-3.5" />
          {t('pushOn')}
        </span>
        <button type="button" onClick={turnOff} className="inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline">
          <BellOff className="h-3.5 w-3.5" />
          {t('pushTurnOff')}
        </button>
      </div>
    );
  }
  return (
    <Button className="w-full" onClick={turnOn} disabled={state === 'busy'} data-testid="push-turn-on">
      <Bell className="h-4 w-4" />
      {t('pushTurnOn')}
    </Button>
  );
}
