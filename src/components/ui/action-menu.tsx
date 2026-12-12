'use client';

import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A compact "..." menu for per-row actions (edit, delete, reorder, copy link)
 * so a row shows one control instead of a strip of icons.
 */
export function ActionMenu({
  label,
  children,
  align = 'end',
  className,
}: {
  label: string;
  children: React.ReactNode;
  align?: 'start' | 'end';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={box} className={cn('relative', className)}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="grid h-8 w-8 place-items-center rounded-md border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open ? (
        <div
          role="menu"
          // Closed on the next tick, not now: closing removes the menu, and a form
          // removed before its submit runs is never sent (the cancel button did nothing).
          onClick={() => window.setTimeout(() => setOpen(false), 0)}
          className={cn(
            'absolute z-30 mt-1 w-44 overflow-hidden rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg',
            align === 'end' ? 'end-0' : 'start-0'
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function ActionMenuItem({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[12px] text-foreground [&>button]:flex [&>button]:w-full [&>button]:items-center [&>button]:gap-2 [&>button]:text-start [&>a]:flex [&>a]:w-full [&>a]:items-center [&>a]:gap-2 [&>form]:w-full [&>form>button]:flex [&>form>button]:w-full [&>form>button]:items-center [&>form>button]:gap-2 [&>form>button]:text-start hover:bg-muted',
        className
      )}
    >
      {children}
    </div>
  );
}
