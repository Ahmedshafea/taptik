'use client';

import { useEffect, useRef, useState } from 'react';
import { BellRing, Volume2 } from 'lucide-react';
import { playOrderBeep } from '@/lib/beep';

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
    if (enabled && newCount > previous.current) playOrderBeep();
    previous.current = newCount;
  }, [newCount, enabled]);

  return (
    <button
      type="button"
      onClick={() => setEnabled(true)}
      title={enabled ? labels.enabled : labels.enable}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
        enabled ? 'border-emerald-500/40 text-emerald-700' : 'border-border text-muted-foreground hover:bg-muted'
      }`}
    >
      {enabled ? <Volume2 className="h-3.5 w-3.5" /> : <BellRing className="h-3.5 w-3.5" />}
      <span className="max-sm:sr-only">{enabled ? labels.enabled : labels.enable}</span>
    </button>
  );
}
