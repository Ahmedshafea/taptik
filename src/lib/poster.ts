import fs from 'node:fs';
import path from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { hexToRgba, qrPng } from './png';
import { drawLine, drawParagraph, measureText, type BidiFonts } from './pdf-text';

/**
 * Print-ready posters, built in the app process with pdf-lib.
 * Two formats: A5 portrait for the counter, and a table-stand sheet that folds
 * in half. Arabic needs a real font, so two Noto Sans Arabic weights ship with
 * the project (SIL Open Font License, see assets/fonts/OFL.txt).
 */

const FONTS_DIR = path.join(process.cwd(), 'assets', 'fonts');
const FONT_NAMES = { regular: 'NotoSansArabic-Regular.ttf', bold: 'NotoSansArabic-Bold.ttf' } as const;

let cachedFonts: { regular: Uint8Array; bold: Uint8Array } | null = null;

type AssetsContext = { env?: { ASSETS?: { fetch(input: string): Promise<Response> } } };

/**
 * The two Arabic fonts. Read from assets/fonts on Node hosts. Cloudflare
 * Workers has no project folder, so there they come from the copies served
 * under /fonts (public/fonts), through the Worker's static-assets binding.
 */
async function fontFiles(): Promise<{ regular: Uint8Array; bold: Uint8Array }> {
  if (cachedFonts) return cachedFonts;
  const onWorkers = typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
  if (!onWorkers) {
    cachedFonts = {
      regular: fs.readFileSync(path.join(FONTS_DIR, FONT_NAMES.regular)),
      bold: fs.readFileSync(path.join(FONTS_DIR, FONT_NAMES.bold)),
    };
    return cachedFonts;
  }
  const context = (globalThis as Record<symbol, unknown>)[Symbol.for('__cloudflare-context__')] as AssetsContext | undefined;
  const assets = context?.env?.ASSETS;
  if (!assets) throw new Error('fonts_unavailable');
  const load = async (name: string) => {
    const response = await assets.fetch(`https://assets.local/fonts/${name}`);
    if (!response.ok) throw new Error('fonts_unavailable');
    return new Uint8Array(await response.arrayBuffer());
  };
  const [regular, bold] = await Promise.all([load(FONT_NAMES.regular), load(FONT_NAMES.bold)]);
  cachedFonts = { regular, bold };
  return cachedFonts;
}

export interface PosterLogo {
  bytes: Buffer;
  type: 'png' | 'jpg';
}

export interface PosterInput {
  format: 'a5' | 'stand';
  merchantName: string;
  programName: string;
  rewardText: string;
  termsText: string | null;
  joinUrl: string;
  background: string;
  textColor: string;
  logo: PosterLogo | null;
}

const A5 = { width: 420, height: 595 };
const STAND = { width: 595, height: 420 };

export async function buildPosterPdf(input: PosterInput): Promise<Uint8Array> {
  const fonts = await fontFiles();
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);

  const arabic = await doc.embedFont(fonts.regular, { subset: true });
  const arabicBold = await doc.embedFont(fonts.bold, { subset: true });
  const latin = await doc.embedFont(StandardFonts.Helvetica);
  const latinBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const regular: BidiFonts = { arabic, latin };
  const bold: BidiFonts = { arabic: arabicBold, latin: latinBold };

  const bg = hexToRgba(input.background);
  const fg = hexToRgba(input.textColor);
  const ink = { r: fg.r / 255, g: fg.g / 255, b: fg.b / 255 };
  const soft = { r: ink.r, g: ink.g, b: ink.b };

  const qr = await doc.embedPng(qrPng(input.joinUrl, { size: 720, margin: 2, dark: '#000000', light: '#ffffff' }));
  const logo = input.logo
    ? input.logo.type === 'png'
      ? await doc.embedPng(input.logo.bytes)
      : await doc.embedJpg(input.logo.bytes)
    : null;

  const page = doc.addPage(input.format === 'a5' ? [A5.width, A5.height] : [STAND.width, STAND.height]);
  const { width, height } = page.getSize();

  if (input.format === 'a5') {
    page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(1, 1, 1) });
    page.drawRectangle({
      x: 22,
      y: 22,
      width: width - 44,
      height: height - 44,
      color: rgb(bg.r / 255, bg.g / 255, bg.b / 255),
      borderColor: rgb(0, 0, 0),
      borderWidth: 0,
    });

    const centerX = width / 2;
    let top = height - 32;

    if (logo) {
      const box = fit(logo.width, logo.height, 150, 62);
      page.drawImage(logo, { x: centerX - box.width / 2, y: top - box.height, width: box.width, height: box.height });
      top -= box.height + 14;
    } else {
      top -= 10;
    }

    drawLine(page, input.merchantName, { x: centerX, y: top - 18, size: 20, fonts: bold, color: ink, align: 'center' });
    top -= 42;
    const programBaseline = top - 12;
    drawLine(page, input.programName, { x: centerX, y: programBaseline, size: 13, fonts: regular, color: soft, align: 'center' });

    // keep the reward line right under the program name, clear of the QR below
    const rewardY = Math.min(programBaseline - 32, 438);
    drawParagraph(page, input.rewardText, {
      x: centerX,
      y: rewardY,
      size: 16,
      fonts: bold,
      color: ink,
      align: 'center',
      maxWidth: 320,
      lineHeight: 24,
      maxLines: 2,
    });

    page.drawImage(qr, { x: centerX - 115, y: 150, width: 230, height: 230 });

    drawLine(page, 'امسح الكود وانضم للبرنامج', {
      x: centerX,
      y: 128,
      size: 13,
      fonts: regular,
      color: ink,
      align: 'center',
    });

    let urlSize = 8.5;
    while (urlSize > 5.5 && measureText(input.joinUrl, regular, urlSize) > width - 80) urlSize -= 0.5;
    drawLine(page, input.joinUrl, { x: centerX, y: 108, size: urlSize, fonts: regular, color: soft, align: 'center' });

    if (input.termsText) {
      drawParagraph(page, input.termsText, {
        x: centerX,
        y: 82,
        size: 9,
        fonts: regular,
        color: soft,
        align: 'center',
        maxWidth: 330,
        lineHeight: 13,
        maxLines: 3,
      });
    }
  } else {
    // Table stand: A5 landscape folded in half. The printed panel sits in the
    // lower half so it faces the customer after the fold.
    page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(1, 1, 1) });
    page.drawRectangle({
      x: 14,
      y: 12,
      width: width - 28,
      height: 186,
      color: rgb(bg.r / 255, bg.g / 255, bg.b / 255),
    });
    page.drawLine({
      start: { x: 0, y: 210 },
      end: { x: width, y: 210 },
      thickness: 0.6,
      color: rgb(0.7, 0.7, 0.7),
      dashArray: [5, 5],
    });
    drawLine(page, 'اطوِ على الخط المتقطع - الوجه ده جوّه الستاند', {
      x: width / 2,
      y: 220,
      size: 8,
      fonts: regular,
      color: { r: 0.72, g: 0.72, b: 0.72 },
      align: 'center',
    });

    const qrSize = 132;
    page.drawImage(qr, { x: 28, y: 36, width: qrSize, height: qrSize });

    const textX = (width + 190) / 2;
    let top = 190;
    if (logo) {
      const box = fit(logo.width, logo.height, 96, 26);
      page.drawImage(logo, { x: textX - box.width / 2, y: top - box.height, width: box.width, height: box.height });
      top -= box.height + 8;
    }
    drawLine(page, input.merchantName, { x: textX, y: top - 12, size: 17, fonts: bold, color: ink, align: 'center' });
    top -= 30;
    drawLine(page, input.programName, { x: textX, y: top - 8, size: 11, fonts: regular, color: ink, align: 'center' });
    top -= 22;
    drawParagraph(page, input.rewardText, {
      x: textX,
      y: top - 6,
      size: 12,
      fonts: bold,
      color: ink,
      align: 'center',
      maxWidth: 340,
      lineHeight: 16,
      maxLines: 2,
    });

    let urlSize = 7.5;
    while (urlSize > 5 && measureText(input.joinUrl, regular, urlSize) > 340) urlSize -= 0.5;
    drawLine(page, input.joinUrl, { x: textX, y: 40, size: urlSize, fonts: regular, color: ink, align: 'center' });
  }

  doc.setTitle(`${input.merchantName} - ${input.programName}`);
  doc.setProducer('Loyalty Cards');
  return doc.save();
}

function fit(width: number, height: number, maxWidth: number, maxHeight: number) {
  const scale = Math.min(maxWidth / width, maxHeight / height, 1);
  return { width: width * scale, height: height * scale };
}
