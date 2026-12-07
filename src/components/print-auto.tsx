'use client';

import { useEffect } from 'react';

/** Opens the print dialog once the receipt has painted. */
export function PrintAuto() {
  useEffect(() => {
    const timer = window.setTimeout(() => window.print(), 400);
    return () => window.clearTimeout(timer);
  }, []);
  return null;
}
