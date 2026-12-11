'use client';

import { useState } from 'react';
import { Printer, Volume2 } from 'lucide-react';
import { playOrderBeep } from '@/lib/beep';

/**
 * The two things that break at 8pm on a Friday: the alert sound and the printer.
 * Both are tested here, on the device that takes the orders, before service.
 */
export function CashierTestTools({ labels }: { labels: { sound: string; print: string } }) {
  const [played, setPlayed] = useState(false);

  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => setPlayed(playOrderBeep())}
        data-testid="test-sound"
        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium ${played ? 'border-emerald-500/40 text-emerald-700' : 'hover:bg-muted'}`}
      >
        <Volume2 className="h-4 w-4" />
        {labels.sound}
      </button>
      <a
        href="/print/test-receipt?auto=1"
        target="_blank"
        rel="noreferrer"
        data-testid="test-print"
        className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted"
      >
        <Printer className="h-4 w-4" />
        {labels.print}
      </a>
    </div>
  );
}
