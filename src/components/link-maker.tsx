'use client';

import { useActionState, useState } from 'react';

export type LinkState = { link?: string | null; error?: string | null };

/**
 * One button that asks the server for a one-time link (invite or password
 * reset) and shows it, ready to copy and send by WhatsApp or SMS. The link is
 * never put in the address bar, so it doesn't end up in logs or history.
 */
export function LinkMaker({
  action,
  id,
  label,
  note,
  copyLabel,
  copiedLabel,
}: {
  action: (prev: LinkState, formData: FormData) => Promise<LinkState>;
  id: string;
  label: string;
  note: string;
  copyLabel: string;
  copiedLabel: string;
}) {
  const [state, formAction, pending] = useActionState<LinkState, FormData>(action, {});
  const [copied, setCopied] = useState(false);

  if (state.link) {
    return (
      <div className="flex max-w-xs flex-col gap-1 text-start">
        <div className="flex items-center gap-1">
          <input
            readOnly
            dir="ltr"
            value={state.link}
            onFocus={(event) => event.currentTarget.select()}
            className="h-8 min-w-0 flex-1 rounded-md border bg-muted px-2 text-[11px]"
            aria-label={label}
          />
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(state.link ?? '').then(() => setCopied(true));
            }}
            className="h-8 shrink-0 rounded-md border px-2 text-xs font-medium hover:bg-muted"
          >
            {copied ? copiedLabel : copyLabel}
          </button>
        </div>
        <p className="text-[11px] text-muted-foreground">{note}</p>
      </div>
    );
  }

  return (
    <form action={formAction} className="inline-flex flex-col items-end gap-1">
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pending}
        className="inline-flex h-8 items-center rounded-md border px-2 text-xs font-medium hover:bg-muted disabled:opacity-60"
      >
        {label}
      </button>
      {state.error ? <span className="text-[11px] text-destructive">{state.error}</span> : null}
    </form>
  );
}
