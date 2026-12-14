import { readMedia } from './uploads';

/** TapTik's own icon, for a card whose shop has no logo. */
export const TAPTIK_ICON = '/brand/taptik-favicon-512.png';

/**
 * The icon a loyalty card gets when the guest installs it on the phone: the shop's logo
 * (the card's own logo first) on the card's colour, square. A logo with its own solid
 * background fills the icon; one with clear corners sits in the middle with room around it.
 * Null without a logo, or where sharp can't load (Cloudflare): then TapTik's own icon is used.
 */
export async function cardIconPng(size: number, background: string, logoUrl: string | null): Promise<Buffer | null> {
  const fallback = () => null;
  if (!logoUrl) return fallback();
  try {
    const logo = await readMedia(logoUrl);
    if (!logo) return fallback();
    const sharp = (await import('sharp')).default;
    const { width = 0, height = 0 } = await sharp(logo, { failOn: 'none' }).metadata();
    if (!width || !height) return fallback();
    // read the logo small: its corners tell whether it carries its own background,
    // and its average colour whether it shows on the card's colour
    const { data } = await sharp(logo, { failOn: 'none' }).ensureAlpha().resize(48, 48, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
    const px = (x: number, y: number) => data.subarray((y * 48 + x) * 4, (y * 48 + x) * 4 + 4);
    const corners = [px(0, 0), px(47, 0), px(0, 47), px(47, 47)];
    const clearCorners = corners.some((p) => p[3]! < 200);
    let canvas = background;
    if (!clearCorners) {
      // a logo with its own background: the icon takes that background, so the logo blends in
      const [r, g, b] = [0, 1, 2].map((i) => Math.round(corners.reduce((sum, p) => sum + p[i]!, 0) / 4));
      const square = Math.abs(width - height) / Math.max(width, height) < 0.06;
      if (square) return await sharp(logo, { failOn: 'none' }).resize(size, size, { fit: 'cover' }).flatten({ background }).png().toBuffer();
      canvas = `#${[r, g, b].map((v) => v!.toString(16).padStart(2, '0')).join('')}`;
    } else {
      // a shape on its own: on the card's colour, or on white when the two would look alike
      let sum = 0;
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3]! < 128) continue;
        sum += luminance(data[i]!, data[i + 1]!, data[i + 2]!);
        count += 1;
      }
      const logoLight = count ? sum / count : 0;
      const cardLight = luminance(...hexRgb(background));
      if (Math.abs(logoLight - cardLight) < 0.35) canvas = logoLight < 0.5 ? '#ffffff' : '#111827';
    }
    const inner = Math.round(size * (clearCorners ? 0.7 : 0.86));
    const fitted = await sharp(logo, { failOn: 'none' })
      .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
    return await sharp({ create: { width: size, height: size, channels: 4, background: canvas } })
      .composite([{ input: fitted, gravity: 'center' }])
      .png()
      .toBuffer();
  } catch (error) {
    console.warn('[card-icon] TapTik icon instead of the logo', (error as Error).message);
    return fallback();
  }
}

const luminance = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
function hexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.slice(0, 6);
  const value = Number.parseInt(full, 16) || 0;
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}
