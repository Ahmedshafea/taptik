'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { WhatsAppIcon } from './whatsapp-icon';

export interface LandingMenuLink {
  href: string;
  label: string;
}

/**
 * The phone header's menu. Below `md` the page's nav, the prices link and the
 * login link are all hidden by the layout, so this button is the only way to
 * reach them: it opens a sheet with every link the wide header shows, plus
 * WhatsApp.
 */
export function LandingMenu({
  links,
  account,
  whatsapp,
  openLabel,
  closeLabel,
  whatsappLabel,
}: {
  links: LandingMenuLink[];
  /** Where a signed-in visitor goes instead of the login link, when they are signed in. */
  account: LandingMenuLink | null;
  /** A ready wa.me link, or null when no number is configured. */
  whatsapp: string | null;
  openLabel: string;
  closeLabel: string;
  whatsappLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // a sheet over a scrolling page scrolls the page underneath it otherwise
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={open ? closeLabel : openLabel}
        data-testid="landing-menu-toggle"
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#cfdcd9] text-[#10201e] hover:bg-[#f4f8f7]"
      >
        <svg viewBox="0 0 24 24" aria-hidden focusable="false" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
          {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>

      {open && mounted
        ? createPortal(
            <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={openLabel}>
          <button type="button" aria-label={closeLabel} onClick={() => setOpen(false)} className="absolute inset-0 h-full w-full cursor-default bg-[#0b2e2b]/30" />
          <div className="absolute inset-x-0 top-0 border-b border-[#e3ecea] bg-white p-5 shadow-xl" data-testid="landing-menu-sheet">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[#10201e]">{openLabel}</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={closeLabel}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#cfdcd9] text-[#10201e] hover:bg-[#f4f8f7]"
              >
                <svg viewBox="0 0 24 24" aria-hidden focusable="false" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
            <nav className="mt-4 flex flex-col divide-y divide-[#eef4f2] text-base">
              {links.map((link) => (
                <Link key={link.href} href={link.href} onClick={() => setOpen(false)} className="py-3 font-semibold text-[#10201e]">
                  {link.label}
                </Link>
              ))}
              {whatsapp ? (
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setOpen(false)}
                  data-testid="menu-whatsapp"
                  className="flex items-center gap-2 py-3 font-semibold text-[#0f5c4d]"
                >
                  <WhatsAppIcon className="h-4 w-4 text-[#25D366]" />
                  {whatsappLabel}
                </a>
              ) : null}
            </nav>
            {account ? (
              <Link
                href={account.href}
                onClick={() => setOpen(false)}
                className="mt-4 block rounded-xl border border-primary px-4 py-3 text-center text-sm font-bold text-primary"
              >
                {account.label}
              </Link>
            ) : null}
          </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
