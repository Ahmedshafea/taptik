'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, Settings, ShieldCheck, UserRound } from 'lucide-react';
import { InstallAppButton } from './install-app';

/**
 * One place for the account on every screen: who is signed in, a link to
 * settings, and sign out. Replaces the loose sign-out button in the header.
 */
export function AccountMenu({
  name,
  role,
  settingsLabel,
  signOutLabel,
  sessionsLabel,
  labels,
}: {
  name: string;
  role: string;
  settingsLabel: string;
  signOutLabel: string;
  sessionsLabel: string;
  labels: { account: string };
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
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={labels.account}
        className="flex h-9 items-center gap-2 rounded-full border border-border px-2 text-xs hover:bg-muted"
      >
        <span className="grid h-6 w-6 place-items-center rounded-full bg-primary/10 text-primary">
          <UserRound className="h-3.5 w-3.5" />
        </span>
        <span className="hidden max-w-[9rem] truncate font-medium sm:block">{name}</span>
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
      </button>

      {open ? (
        <div role="menu" className="absolute end-0 z-40 mt-2 w-56 overflow-hidden rounded-xl border border-border bg-popover p-1 shadow-lg">
          <div className="px-3 py-2">
            <p className="truncate text-sm font-medium">{name}</p>
            <p className="text-[11px] text-muted-foreground">{role}</p>
          </div>
          <Link
            href="/settings"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 rounded-md px-3 py-2 text-xs hover:bg-muted"
          >
            <Settings className="h-3.5 w-3.5" />
            {settingsLabel}
          </Link>
          <Link
            href="/settings/sessions"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 rounded-md px-3 py-2 text-xs hover:bg-muted"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {sessionsLabel}
          </Link>
          <InstallAppButton className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-start text-xs hover:bg-muted" />
          <form action="/api/logout" method="post">
            <button type="submit" className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-start text-xs text-destructive hover:bg-destructive/10">
              <LogOut className="h-3.5 w-3.5" />
              {signOutLabel}
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
