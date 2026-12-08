'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A button that opens its form in a small window. The form stays in the page
 * while closed, so it posts like any other form.
 */
export function ActionDialog({
  label,
  title,
  testId,
  tone = 'default',
  children,
}: {
  label: string;
  title: string;
  testId?: string;
  tone?: 'primary' | 'default' | 'danger';
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        data-action-open={testId}
        onClick={() => setOpen(true)}
        className={cn(
          'h-9 rounded-md px-3 text-sm font-semibold',
          tone === 'primary' && 'bg-primary text-primary-foreground',
          tone === 'default' && 'border bg-card hover:bg-muted',
          tone === 'danger' && 'border border-destructive/50 text-destructive hover:bg-destructive/10'
        )}
      >
        {label}
      </button>
      <div className={cn('fixed inset-0 z-50 items-end justify-center sm:items-center', open ? 'flex' : 'hidden')} role="dialog" aria-modal="true" aria-label={title}>
        <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
        <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-background p-5 shadow-xl sm:rounded-2xl" data-testid={testId}>
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">{title}</h2>
            <button type="button" onClick={() => setOpen(false)} aria-label="✕" className="rounded-md p-1.5 hover:bg-muted">
              <X className="h-4 w-4" />
            </button>
          </div>
          {children}
        </div>
      </div>
    </>
  );
}
