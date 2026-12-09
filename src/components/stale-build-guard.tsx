'use client';

import { useEffect, useState } from 'react';

/**
 * A tab left open across a deployment still runs the old build: its buttons point at
 * server actions and chunks that no longer exist, and the click lands on the white
 * "Application error" screen. A reload fixes it, so we ask for one instead of crashing.
 */
const STALE = [
  'UnrecognizedActionError',
  'was not found on the server',
  'Failed to find Server Action',
  'Loading chunk',
  'ChunkLoadError',
  'Failed to fetch dynamically imported module',
  'Connection closed',
];

function isStale(value: unknown): boolean {
  const text =
    typeof value === 'string'
      ? value
      : value instanceof Error
        ? `${value.name} ${value.message}`
        : String((value as { message?: unknown })?.message ?? '');
  return STALE.some((needle) => text.includes(needle));
}

export function StaleBuildGuard({ message, action }: { message: string; action: string }) {
  const [stale, setStale] = useState(false);

  useEffect(() => {
    const onRejection = (event: PromiseRejectionEvent) => {
      if (isStale(event.reason)) setStale(true);
    };
    const onError = (event: ErrorEvent) => {
      if (isStale(event.error) || isStale(event.message)) setStale(true);
    };
    window.addEventListener('unhandledrejection', onRejection);
    window.addEventListener('error', onError);
    return () => {
      window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('error', onError);
    };
  }, []);

  if (!stale) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-[70] p-3 print:hidden">
      <div className="mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 shadow-lg">
        <span>{message}</span>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="shrink-0 rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-bold text-white"
        >
          {action}
        </button>
      </div>
    </div>
  );
}
