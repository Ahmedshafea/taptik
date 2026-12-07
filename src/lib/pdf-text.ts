import { rgb, type PDFFont, type PDFPage } from 'pdf-lib';

/**
 * Arabic text in a PDF needs two things the format does not do for you: joined
 * letter forms (the font engine handles those) and right-to-left ordering mixed
 * with Latin words and digits. pdf-lib reverses a whole string, which turns
 * "100 نقطة" into "001 نقطة", so this module splits a line into runs, places
 * them in visual order, and draws each run with the font that has its glyphs.
 */

export interface BidiFonts {
  arabic: PDFFont;
  latin: PDFFont;
}

interface Run {
  text: string;
  rtl: boolean;
  spaceBefore: boolean;
}

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function isArabicText(text: string): boolean {
  return ARABIC.test(text);
}

function splitRuns(text: string): Run[] {
  const runs: Run[] = [];
  let pendingSpace = false;

  for (const char of text) {
    if (/\s/.test(char)) {
      pendingSpace = true;
      continue;
    }

    const rtl = ARABIC.test(char);
    const last = runs[runs.length - 1];

    if (last && last.rtl === rtl && !pendingSpace) {
      last.text += char;
    } else {
      runs.push({ text: char, rtl, spaceBefore: runs.length > 0 });
    }
    pendingSpace = false;
  }

  return runs;
}

function runWidth(run: Run, fonts: BidiFonts, size: number): number {
  const font = run.rtl ? fonts.arabic : fonts.latin;
  try {
    return font.widthOfTextAtSize(run.text, size);
  } catch {
    return fonts.latin.widthOfTextAtSize(run.text.replace(/[^\x20-\x7e]/g, ''), size);
  }
}

const spaceWidth = (size: number) => size * 0.26;

export function measureText(text: string, fonts: BidiFonts, size: number): number {
  return splitRuns(text).reduce(
    (total, run) => total + runWidth(run, fonts, size) + (run.spaceBefore ? spaceWidth(size) : 0),
    0
  );
}

export type Align = 'left' | 'right' | 'center';

/** Draws one line with mixed Arabic/Latin, in the right visual order. */
export function drawLine(
  page: PDFPage,
  text: string,
  options: {
    x: number;
    y: number;
    size: number;
    fonts: BidiFonts;
    color?: { r: number; g: number; b: number };
    align?: Align;
  }
) {
  const color = options.color ?? { r: 0.1, g: 0.1, b: 0.1 };
  const runs = splitRuns(text);
  if (runs.length === 0) return;

  const widths = runs.map((run) => runWidth(run, options.fonts, options.size));
  const gaps = runs.map((run) => (run.spaceBefore ? spaceWidth(options.size) : 0));
  const total = widths.reduce((sum, width, index) => sum + width + gaps[index], 0);

  const baseRtl = runs[0].rtl;
  const order = baseRtl ? runs.map((_, index) => runs.length - 1 - index) : runs.map((_, index) => index);

  let cursor = options.x;
  if (options.align === 'center') cursor = options.x - total / 2;
  if (options.align === 'right') cursor = options.x - total;

  // In a right-to-left line each run's gap sits on its right, next to the run
  // that comes before it in reading order, so the gap is added after drawing.
  for (const index of order) {
    const run = runs[index];
    if (!baseRtl) cursor += gaps[index];

    try {
      page.drawText(run.text, {
        x: cursor,
        y: options.y,
        size: options.size,
        font: run.rtl ? options.fonts.arabic : options.fonts.latin,
        color: rgb(color.r, color.g, color.b),
      });
    } catch {
      // a glyph this font does not have: skip it rather than break the poster
    }

    cursor += widths[index];
    if (baseRtl) cursor += gaps[index];
  }
}

/** Greedy word wrap that measures mixed-script text correctly. */
export function wrapText(text: string, fonts: BidiFonts, size: number, maxWidth: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measureText(candidate, fonts, size) <= maxWidth || !current) current = candidate;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/** Draws wrapped text downward from a baseline; returns the next baseline. */
export function drawParagraph(
  page: PDFPage,
  text: string,
  options: {
    x: number;
    y: number;
    size: number;
    fonts: BidiFonts;
    color?: { r: number; g: number; b: number };
    align?: Align;
    maxWidth: number;
    lineHeight?: number;
    maxLines?: number;
  }
): number {
  const lineHeight = options.lineHeight ?? options.size * 1.6;
  const lines = wrapText(text, options.fonts, options.size, options.maxWidth).slice(0, options.maxLines ?? 6);
  let baseline = options.y;
  for (const line of lines) {
    drawLine(page, line, {
      x: options.x,
      y: baseline,
      size: options.size,
      fonts: options.fonts,
      color: options.color,
      align: options.align,
    });
    baseline -= lineHeight;
  }
  return baseline;
}
