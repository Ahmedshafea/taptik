'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function CardActions({ code, wallet }: { code: string; wallet: 'on' | 'off' }) {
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
      ) : (
        <>
          <button
            type="button"
            disabled
            data-wallet="disabled"
            className="mx-auto block w-fit cursor-not-allowed p-2 opacity-40"
            title={t('googleWalletOff')}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/google-wallet/add-to-google-wallet.png" alt={t('googleWalletAlt')} style={{ height: 48, width: 'auto' }} />
          </button>
          <p className="hint-text text-center">{t('googleWalletOff')}</p>
        </>
      )}
      <p className="hint-text text-center">{t('offline')}</p>
      <span className="hidden" data-card={code} />
    </div>
  );
}
