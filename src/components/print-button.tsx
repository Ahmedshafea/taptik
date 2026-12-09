'use client';

import { Printer } from 'lucide-react';

/**
 * Prints the page it sits on. What lands on paper is decided by the print
 * stylesheet: the sheet prints, the buttons and the app shell step aside.
 */
export function PrintButton({
  label,
  className,
  style,
}: {
  label: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className={className ?? 'inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold'}
      style={style}
      data-testid="print-button"
    >
      <Printer className="h-4 w-4" />
      {label}
    </button>
  );
}
