'use client';

import { useEffect } from 'react';

/**
 * Browsers ignore `@page { size: 80mm auto }` and fall back to A4 or Letter, so
 * the receipt would print in a corner of a full sheet. This measures the receipt
 * and sets the paper to its exact width and length before every print.
 */
export function ReceiptPageSize({ width, selector = '.receipt' }: { width: string; selector?: string }) {
  useEffect(() => {
    const style = document.createElement('style');
    document.head.appendChild(style);
    const fit = () => {
      const node = document.querySelector<HTMLElement>(selector);
      if (!node) return;
      // CSS pixels to millimetres (96 px per inch), plus a little paper to tear off
      const heightMm = Math.ceil((node.scrollHeight * 25.4) / 96) + 6;
      style.textContent = `@media print { @page { size: ${width} ${heightMm}mm; margin: 0; } }`;
    };
    fit();
    window.addEventListener('beforeprint', fit);
    return () => {
      window.removeEventListener('beforeprint', fit);
      style.remove();
    };
  }, [width, selector]);
  return null;
}
