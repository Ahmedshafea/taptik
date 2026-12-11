'use client';

import { useState } from 'react';

/**
 * The live orders, one column per status. On a wide screen the three sit side
 * by side; on a phone they become tabs, so the cashier sees one status at a
 * time and jumps between them instead of scrolling past every order.
 */
export function OrderBoard({
  columns,
}: {
  columns: { status: string; label: string; count: number; urgent?: boolean; content: React.ReactNode }[];
}) {
  const first = columns.find((column) => column.count > 0)?.status ?? columns[0]?.status;
  const [active, setActive] = useState(first);
  // a tab emptied by the last action moves on to the next one with orders
  const shown = columns.some((column) => column.status === active && column.count > 0) ? active : first;

  return (
    <div>
      <div role="tablist" className="sticky top-14 z-10 -mx-4 mb-3 grid grid-cols-3 border-b border-border bg-background/95 px-4 backdrop-blur md:hidden" data-testid="order-tabs">
        {columns.map((column) => {
          const on = column.status === shown;
          return (
            <button
              key={column.status}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setActive(column.status)}
              className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 text-sm ${on ? 'border-foreground font-bold' : 'border-transparent text-muted-foreground'}`}
            >
              {column.label}
              <span
                className={`num min-w-5 rounded-full px-1.5 text-[11px] font-bold ${
                  column.urgent && column.count > 0 ? 'bg-amber-500 text-white' : 'bg-muted text-muted-foreground'
                }`}
              >
                {column.count}
              </span>
            </button>
          );
        })}
      </div>
      <div className="grid items-start gap-3 md:grid-cols-3">
        {columns.map((column) => (
          <section key={column.status} className={`space-y-2 ${column.status === shown ? '' : 'max-md:hidden'}`}>
            <h2 className="hidden items-center justify-between rounded-lg bg-muted/60 px-3 py-1.5 text-xs font-semibold md:flex">
              <span>{column.label}</span>
              <span className="num">{column.count}</span>
            </h2>
            {column.content}
          </section>
        ))}
      </div>
    </div>
  );
}
