'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

/**
 * A submit button that opens an in-app confirmation dialog first, so a delete
 * never happens on a single tap and the message can name exactly what goes.
 */
export function ConfirmSubmit({
  message,
  className,
  title,
  children,
  confirmLabel,
}: {
  message: string;
  className?: string;
  title?: string;
  children: React.ReactNode;
  confirmLabel?: string;
}) {
  const tCommon = useTranslations('common');
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const button = useRef<HTMLButtonElement | null>(null);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button type="button" ref={button} title={title} className={className} onClick={() => setOpen(true)}>
        {children}
      </button>
      {open && mounted
        ? createPortal(
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
              role="dialog"
              aria-modal="true"
              onClick={(event) => {
                if (event.target === event.currentTarget) setOpen(false);
              }}
            >
              <div className="w-full max-w-sm rounded-2xl border border-border bg-background p-5 text-start shadow-xl">
                <p className="text-sm leading-relaxed">{message}</p>
                <div className="mt-4 flex items-center justify-end gap-2">
                  <Button type="button" variant="outline" size="sm" autoFocus onClick={() => setOpen(false)}>
                    {tCommon('cancel')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    onClick={() => {
                      setOpen(false);
                      button.current?.form?.requestSubmit();
                    }}
                  >
                    {confirmLabel ?? tCommon('delete')}
                  </Button>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  );
}
