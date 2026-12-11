'use client';

import { useEffect, useState } from 'react';
import { adminBulkDeleteAction } from './actions';

export interface BulkDeleteText {
  selectAll: string;
  selected: string; // contains {n}
  open: string;
  title: string;
  warning: string;
  reason: string;
  confirm: string; // contains {n}
  submit: string; // contains {n}
  cancel: string;
}

/**
 * The row checkboxes live in the table (form="bulk-delete"); this bar counts
 * them, ticks them all, and holds the delete form with its reason and the
 * typed count that confirms it.
 */
export function BulkDelete({ text }: { text: BulkDeleteText }) {
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>('input[name="ids"][form="bulk-delete"]'));
    const update = () => setCount(boxes().filter((box) => box.checked).length);
    document.addEventListener('change', update);
    update();
    return () => document.removeEventListener('change', update);
  }, []);

  const toggleAll = (checked: boolean) => {
    document.querySelectorAll<HTMLInputElement>('input[name="ids"][form="bulk-delete"]').forEach((box) => {
      box.checked = checked;
    });
    setCount(checked ? document.querySelectorAll('input[name="ids"][form="bulk-delete"]').length : 0);
  };

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-background p-3 text-sm" data-testid="bulk-bar">
      <label className="flex items-center gap-2">
        <input type="checkbox" onChange={(event) => toggleAll(event.target.checked)} data-testid="bulk-all" />
        {text.selectAll}
      </label>
      <span className="text-muted-foreground" data-testid="bulk-count">{text.selected.replace('{n}', String(count))}</span>
      <button
        type="button"
        disabled={count === 0}
        onClick={() => setOpen(true)}
        className="ms-auto h-9 rounded-md border border-red-300 px-3 text-red-700 hover:bg-red-50 disabled:opacity-40"
        data-testid="bulk-open"
      >
        {text.open}
      </button>
      <form id="bulk-delete" action={adminBulkDeleteAction} hidden={!open} className="w-full space-y-2 rounded-md border border-red-200 bg-red-50 p-3">
        <p className="font-semibold text-red-900">{text.title.replace('{n}', String(count))}</p>
        <p className="text-xs text-red-900">{text.warning}</p>
        <input name="reason" required placeholder={text.reason} className="h-9 w-full rounded-md border bg-background px-3" data-testid="bulk-reason" />
        <label className="block text-xs text-red-900">
          {text.confirm.replace('{n}', String(count))}
          <input name="confirm_count" required inputMode="numeric" autoComplete="off" className="mt-1 h-9 w-24 rounded-md border bg-background px-3" data-testid="bulk-confirm" />
        </label>
        <div className="flex gap-2">
          <button type="submit" disabled={count === 0} className="h-9 rounded-md bg-red-600 px-3 font-semibold text-white disabled:opacity-40" data-testid="bulk-submit">
            {text.submit.replace('{n}', String(count))}
          </button>
          <button type="button" onClick={() => setOpen(false)} className="h-9 rounded-md border px-3">{text.cancel}</button>
        </div>
      </form>
    </div>
  );
}
