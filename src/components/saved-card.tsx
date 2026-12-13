'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

const keyFor = (merchantId: string) => `taptik-card:${merchantId}`;

/**
 * Keeps the card a guest opened on this phone, so a lost link is not a lost card:
 * the join page and the menu offer it again. Only this browser keeps it.
 */
export function RememberCard({ merchantId, code }: { merchantId: string; code: string }) {
  useEffect(() => {
    try {
      window.localStorage.setItem(keyFor(merchantId), code);
    } catch {
      // private mode or storage off: nothing to keep
    }
  }, [merchantId, code]);
  return null;
}

/** «افتح كارتي» when this phone has opened a card of this shop before. */
export function SavedCardLink({ merchantId, label, className, style }: { merchantId: string; label: string; className?: string; style?: React.CSSProperties }) {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(keyFor(merchantId));
      if (saved && /^[A-Za-z0-9_-]{8,64}$/.test(saved)) setCode(saved);
    } catch {
      setCode(null);
    }
  }, [merchantId]);
  if (!code) return null;
  return (
    <Link href={`/card/${code}`} data-testid="saved-card" className={className} style={style}>
      {label}
    </Link>
  );
}
