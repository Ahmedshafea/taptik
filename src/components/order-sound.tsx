'use client';

import { useEffect, useRef, useState } from 'react';
import { BellRing, Volume2 } from 'lucide-react';

/**
 * Browsers block audio until the user interacts, so the cashier enables the
 * alert once and then every new order makes a short beep.
 */
export function OrderSound({
  newCount,
  labels,
  defaultEnabled = false,
}: {
  newCount: number;
  labels: { enable: string; enabled: string };
  defaultEnabled?: boolean;
}) {
  const [enabled, setEnabled] = useState(defaultEnabled);
  const previous = useRef(newCount);

  useEffect(() => {
    if (!enabled) return;
    if (newCount > previous.current) {
      try {
        const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtor) {
          const ctx = new AudioCtor();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = 880;
          gain.gain.value = 0.15;
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.frequency.setValueAtTime(1180, ctx.currentTime + 0.18);
          osc.stop(ctx.currentTime + 0.36);
        }
      } catch {
        /* no audio available */
      }
    }
    previous.current = newCount;
  }, [newCount, enabled]);

  return (
    <button
      type="button"
      onClick={() => setEnabled(true)}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
        enabled ? 'border-emerald-500/40 text-emerald-700' : 'border-border text-muted-foreground hover:bg-muted'
      }`}
    >
      {enabled ? <Volume2 className="h-3.5 w-3.5" /> : <BellRing className="h-3.5 w-3.5" />}
      {enabled ? labels.enabled : labels.enable}
    </button>
  );
}
