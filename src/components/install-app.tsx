'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Download, PlusSquare, Share, X } from 'lucide-react';

/**
 * Installing a page as an app on the phone. Android (Chrome, Edge, Samsung) hands us an
 * install prompt; iPhone has none, so it gets the two steps to do it by hand. A phone
 * that already runs it as an app sees nothing.
 */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios|edgios/i.test(navigator.userAgent);

// The install prompt arrives once, early, maybe before the button that uses it is on
// screen (a menu still closed): keep it here for whoever asks.
let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (raw) => {
    raw.preventDefault();
    deferred = raw as InstallPromptEvent;
    listeners.forEach((listener) => listener());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    listeners.forEach((listener) => listener());
  });
}

function useInstall(scope: string) {
  const [event, setEvent] = useState<InstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    if (isStandalone()) {
      setInstalled(true);
      return;
    }
    setIos(isIos());
    const sync = () => setEvent(deferred);
    sync();
    listeners.add(sync);
    // a service worker for the app's pages (also how notifications reach it later)
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { scope }).catch(() => undefined);
    return () => {
      listeners.delete(sync);
    };
  }, [scope]);
  const install = async () => {
    if (!event) return false;
    await event.prompt();
    const choice = await event.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
    deferred = null;
    setEvent(null);
    if (choice.outcome === 'accepted') setInstalled(true);
    return choice.outcome === 'accepted';
  };
  return { canPrompt: Boolean(event), ios, installed, install };
}

function IosSteps({ name, onClose }: { name: string; onClose: () => void }) {
  const t = useTranslations('installApp');
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('iosTitle', { name })}
        className="w-full max-w-md rounded-t-3xl bg-white p-5 text-slate-900 shadow-xl"
        onClick={(event) => event.stopPropagation()}
        data-testid="install-ios-steps"
      >
        <div className="mb-3 flex items-center justify-between">
          <p className="font-bold">{t('iosTitle', { name })}</p>
          <button type="button" onClick={onClose} aria-label={t('close')} className="grid h-8 w-8 place-items-center rounded-full hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <ol className="space-y-3 text-sm">
          <li className="flex items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100">
              <Share className="h-5 w-5 text-sky-600" />
            </span>
            {t('iosStep1')}
          </li>
          <li className="flex items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100">
              <PlusSquare className="h-5 w-5" />
            </span>
            {t('iosStep2')}
          </li>
        </ol>
        <p className="mt-3 text-xs text-slate-500">{t('iosHint')}</p>
      </div>
    </div>
  );
}

const dismissKey = (slug: string) => `install-dismissed:${slug}`;
const DISMISS_DAYS = 30;

/**
 * On a restaurant's menu: «install this menu on your phone», shown once the guest has
 * ordered here or browsed a while, not on arrival. Closed, it stays away for a month.
 */
export function InstallMenuPrompt({ slug, name, iconUrl, brand, onBrand }: { slug: string; name: string; iconUrl: string; brand: string; onBrand: string }) {
  const t = useTranslations('installApp');
  const scope = `/m/${slug}`;
  const { canPrompt, ios, installed, install } = useInstall(scope);
  const [ready, setReady] = useState(false);
  const [steps, setSteps] = useState(false);

  useEffect(() => {
    try {
      const closed = Number(window.localStorage.getItem(dismissKey(slug)) ?? 0);
      if (closed && Date.now() - closed < DISMISS_DAYS * 86_400_000) return;
      // a guest who already ordered here sees it now; others after a while on the menu
      const ordered = (window.localStorage.getItem(`my-orders:${decodeURIComponent(slug).normalize('NFC')}`) ?? '[]') !== '[]';
      if (ordered) {
        setReady(true);
        return;
      }
    } catch {
      return;
    }
    const timer = window.setTimeout(() => setReady(true), 40_000);
    return () => window.clearTimeout(timer);
  }, [slug]);

  if (installed || !ready || (!canPrompt && !ios)) return null;
  const close = () => {
    try {
      window.localStorage.setItem(dismissKey(slug), String(Date.now()));
    } catch {
      // nothing to remember it with: it just closes
    }
    setReady(false);
  };

  return (
    <>
      <div className="fixed inset-x-3 bottom-24 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-white p-3 text-slate-900 shadow-xl ring-1 ring-black/5" data-testid="install-menu">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={iconUrl} alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-bold leading-snug">{t('menuTitle', { name })}</p>
          <p className="text-xs text-slate-500">{t('menuHint')}</p>
        </div>
        <button
          type="button"
          onClick={async () => {
            if (canPrompt) await install();
            else setSteps(true);
          }}
          className="shrink-0 rounded-xl px-3 py-2 text-xs font-bold"
          style={{ backgroundColor: brand, color: onBrand }}
          data-testid="install-menu-button"
        >
          {t('install')}
        </button>
        <button type="button" onClick={close} aria-label={t('close')} className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-100">
          <X className="h-4 w-4" />
        </button>
      </div>
      {steps ? <IosSteps name={name} onClose={() => setSteps(false)} /> : null}
    </>
  );
}

/** In TapTik's own menu: «install the app», only where the phone can take it. */
export function InstallAppButton({ className = '' }: { className?: string }) {
  const t = useTranslations('installApp');
  const { canPrompt, ios, installed, install } = useInstall('/');
  const [steps, setSteps] = useState(false);
  if (installed || (!canPrompt && !ios)) return null;
  return (
    <>
      <button type="button" onClick={async () => (canPrompt ? install() : setSteps(true))} className={className} data-testid="install-app">
        <Download className="h-4 w-4" />
        {t('appInstall')}
      </button>
      {steps ? <IosSteps name="TapTik" onClose={() => setSteps(false)} /> : null}
    </>
  );
}
