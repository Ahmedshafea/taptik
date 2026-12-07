import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { UPLOAD_DIR } from './uploads';

/**
 * The customer menu wears the merchant's own colours. The colour comes from
 * the shop settings; when nobody picked one we take it from the logo (PNG only)
 * and otherwise fall back to a warm gold that reads well on a dark menu.
 */
export const DEFAULT_BRAND_COLOR = '#c9a227';

const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function isBrandColor(value: string | null | undefined): value is string {
  return Boolean(value && HEX.test(value));
}

export function normaliseHex(value: string): string {
  const raw = value.replace('#', '');
  if (raw.length === 3) return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`.toLowerCase();
  return `#${raw.toLowerCase()}`;
}

function toHsl(hex: string): { h: number; s: number; l: number } {
  const value = normaliseHex(hex).slice(1);
  const r = parseInt(value.slice(0, 2), 16) / 255;
  const g = parseInt(value.slice(2, 4), 16) / 255;
  const b = parseInt(value.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return { h, s, l };
}

function fromHsl(h: number, s: number, l: number): string {
  const hue = (p: number, q: number, t: number) => {
    let value = t;
    if (value < 0) value += 1;
    if (value > 1) value -= 1;
    if (value < 1 / 6) return p + (q - p) * 6 * value;
    if (value < 1 / 2) return q;
    if (value < 2 / 3) return p + (q - p) * (2 / 3 - value) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const to = (value: number) => Math.round(value * 255).toString(16).padStart(2, '0');
  return `#${to(hue(p, q, h + 1 / 3))}${to(hue(p, q, h))}${to(hue(p, q, h - 1 / 3))}`;
}

/** Keeps a sampled colour readable as an accent instead of a washed-out or black blob. */
export function readableAccent(hex: string): string {
  const { h, s, l } = toHsl(hex);
  const saturation = Math.min(0.85, Math.max(0.35, s));
  const lightness = Math.min(0.62, Math.max(0.42, l));
  return fromHsl(h, saturation, lightness);
}

/** Text colour to put on top of the brand colour. */
export function onBrand(hex: string): string {
  const { l } = toHsl(hex);
  return l > 0.62 ? '#141414' : '#ffffff';
}

interface Pixels {
  width: number;
  height: number;
  channels: number;
  data: Buffer;
}

/** Minimal PNG reader: 8-bit RGB/RGBA, non-interlaced. Anything else returns null. */
function readPng(bytes: Buffer): Pixels | null {
  if (bytes.length < 8 || bytes.readUInt32BE(0) !== 0x89504e47) return null;

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat: Buffer[] = [];

  while (offset + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }

  if (bitDepth !== 8 || interlace !== 0) return null;
  const channels = colorType === 2 ? 3 : colorType === 6 ? 4 : 0;
  if (!channels || !width || !height || idat.length === 0) return null;

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const out = Buffer.alloc(width * height * channels);
  let previous = Buffer.alloc(stride);
  let position = 0;

  for (let y = 0; y < height; y += 1) {
    const filter = raw[position];
    position += 1;
    const line = Buffer.from(raw.subarray(position, position + stride));
    position += stride;
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? line[x - channels] : 0;
      const up = previous[x];
      const upLeft = x >= channels ? previous[x - channels] : 0;
      let value = line[x];
      if (filter === 1) value += left;
      else if (filter === 2) value += up;
      else if (filter === 3) value += (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left);
        const pb = Math.abs(p - up);
        const pc = Math.abs(p - upLeft);
        value += pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      }
      line[x] = value & 0xff;
    }
    line.copy(out, y * stride);
    previous = line;
  }

  return { width, height, channels, data: out };
}

/** The most common saturated colour in a PNG, as a hex string. */
export function dominantColorOfPng(bytes: Buffer): string | null {
  const png = readPng(bytes);
  if (!png) return null;

  const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();
  const step = Math.max(1, Math.floor((png.width * png.height) / 20000));

  for (let index = 0; index < png.width * png.height; index += step) {
    const at = index * png.channels;
    const r = png.data[at];
    const g = png.data[at + 1];
    const b = png.data[at + 2];
    const alpha = png.channels === 4 ? png.data[at + 3] : 255;
    if (alpha < 200) continue;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const lightness = (max + min) / 2;
    const saturation = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
    if (lightness < 30 || lightness > 235 || saturation < 0.18) continue;

    const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
    const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    bucket.count += 1;
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    buckets.set(key, bucket);
  }

  let best: { count: number; r: number; g: number; b: number } | null = null;
  for (const bucket of buckets.values()) {
    if (!best || bucket.count > best.count) best = bucket;
  }
  if (!best) return null;

  const hex = (value: number) => Math.round(value / best!.count).toString(16).padStart(2, '0');
  return readableAccent(`#${hex(best.r)}${hex(best.g)}${hex(best.b)}`);
}

/** Resolves a stored /api/media/<file> URL to bytes, refusing anything else. */
function readStoredMedia(url: string | null): Buffer | null {
  if (!url) return null;
  const match = /^\/api\/media\/([a-zA-Z0-9._-]+)$/.exec(url.trim());
  if (!match) return null;
  const file = path.join(UPLOAD_DIR, match[1]);
  if (!fs.existsSync(file)) return null;
  try {
    return fs.readFileSync(file);
  } catch {
    return null;
  }
}

/** Shop colour, then the logo's colour, then the default. Never throws. */
export function brandColorFor(merchant: { brand_color: string | null; logo_url: string | null }): string {
  if (isBrandColor(merchant.brand_color)) return normaliseHex(merchant.brand_color);
  try {
    const bytes = readStoredMedia(merchant.logo_url);
    if (bytes) {
      const fromLogo = dominantColorOfPng(bytes);
      if (fromLogo) return fromLogo;
    }
  } catch {
    // a broken or exotic logo must never break the customer menu
  }
  return DEFAULT_BRAND_COLOR;
}
