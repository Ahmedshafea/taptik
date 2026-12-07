import { createCanvas, fillCircle, fillRect, strokeCircle, toPng } from './canvas';

/**
 * Google's hero image for a loyalty pass: a wide banner. It carries the stamp
 * progress (filled slots for the stamps collected, rings for the rest), so the
 * customer sees the same "6 / 9" story in the wallet app as on the web card.
 * Generated in process, like the QR PNGs, because this app has no file store
 * other than the local disk.
 */
export const HERO_WIDTH = 1032;
export const HERO_HEIGHT = 336;

export function stampHeroPng(options: {
  count: number;
  total: number;
  background: string;
  foreground?: string;
}): Buffer {
  const total = Math.max(1, Math.min(10, Math.round(options.total || 10)));
  const count = Math.max(0, Math.min(total, Math.round(options.count || 0)));
  const canvas = createCanvas(HERO_WIDTH, HERO_HEIGHT, options.background);

  const foreground = options.foreground ?? '#ffffff';
  const slots = Math.max(1, total);
  const margin = 96;
  const usable = HERO_WIDTH - margin * 2;
  const gap = usable / slots;
  const radius = Math.min(gap * 0.34, HERO_HEIGHT * 0.22);
  const cy = HERO_HEIGHT * 0.52;

  for (let index = 0; index < slots; index += 1) {
    const cx = margin + gap * (index + 0.5);
    if (index < count) {
      fillCircle(canvas, cx, cy, radius, foreground, 1);
    } else {
      strokeCircle(canvas, cx, cy, radius, Math.max(3, radius * 0.14), foreground, 0.35);
    }
  }

  // a quiet progress bar under the slots, so the count reads at a glance
  const barY = HERO_HEIGHT - 44;
  const barHeight = 8;
  fillRect(canvas, margin, barY, usable, barHeight, foreground, 0.18);
  if (count > 0) fillRect(canvas, margin, barY, (usable * count) / slots, barHeight, foreground, 0.85);

  return toPng(canvas);
}

/** Fallback program logo (square), used when the merchant has no public logo. */
export function programMarkPng(options: { background: string; foreground?: string; size?: number }): Buffer {
  const size = options.size ?? 300;
  const canvas = createCanvas(size, size, options.background);
  const foreground = options.foreground ?? '#ffffff';
  strokeCircle(canvas, size / 2, size / 2, size * 0.32, size * 0.06, foreground, 0.95);
  fillCircle(canvas, size / 2, size / 2, size * 0.14, foreground, 0.95);
  return toPng(canvas);
}
