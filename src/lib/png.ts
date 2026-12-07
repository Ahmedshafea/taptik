import zlib from 'node:zlib';
import qrcode from 'qrcode-generator';

/**
 * Everything here is generated inside the app process: no external QR service,
 * no image library, no native build. A QR code is a grid of black squares and a
 * PNG is a header plus deflated scanlines, so both fit in a few dozen lines.
 */

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function hexToRgba(hex: string, alpha = 255): Rgba {
  const clean = (hex || '').trim().replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const int = Number.parseInt(full, 16);
  if (Number.isNaN(int)) return { r: 0, g: 0, b: 0, a: alpha };
  return { r: (int >> 16) & 0xff, g: (int >> 8) & 0xff, b: int & 0xff, a: alpha };
}

/** Minimal RGBA PNG encoder (8 bit, no interlace). */
export function encodePng(width: number, height: number, pixels: Uint8Array): Buffer {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(pixels.buffer, pixels.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export interface QrOptions {
  size?: number;
  margin?: number;
  dark?: string;
  light?: string;
  level?: 'L' | 'M' | 'Q' | 'H';
}

/** QR code as a PNG buffer, generated in-process. */
export function qrPng(text: string, options: QrOptions = {}): Buffer {
  const size = options.size ?? 512;
  const margin = options.margin ?? 4;
  const dark = hexToRgba(options.dark ?? '#000000');
  const light = hexToRgba(options.light ?? '#ffffff');

  const qr = qrcode(0, options.level ?? 'M');
  qr.addData(text);
  qr.make();

  const count = qr.getModuleCount();
  const modules = count + margin * 2;
  const scale = Math.max(1, Math.floor(size / modules));
  const dimension = modules * scale;

  const pixels = new Uint8Array(dimension * dimension * 4);
  for (let y = 0; y < dimension; y += 1) {
    for (let x = 0; x < dimension; x += 1) {
      const col = Math.floor(x / scale) - margin;
      const row = Math.floor(y / scale) - margin;
      const isDark = col >= 0 && row >= 0 && col < count && row < count && qr.isDark(row, col);
      const color = isDark ? dark : light;
      const offset = (y * dimension + x) * 4;
      pixels[offset] = color.r;
      pixels[offset + 1] = color.g;
      pixels[offset + 2] = color.b;
      pixels[offset + 3] = color.a;
    }
  }

  return encodePng(dimension, dimension, pixels);
}

/** App icon: a loyalty card shape drawn by hand, supersampled for smooth edges. */
export function iconPng(size: number, background: string, foreground = '#ffffff'): Buffer {
  const scale = 4;
  const dim = size * scale;
  const bg = hexToRgba(background);
  const fg = hexToRgba(foreground);
  const radius = dim * 0.22;

  const insideRounded = (x: number, y: number, left: number, top: number, w: number, h: number, r: number) => {
    const rx = Math.min(Math.max(x, left + r), left + w - r);
    const ry = Math.min(Math.max(y, top + r), top + h - r);
    return (x - rx) ** 2 + (y - ry) ** 2 <= r * r || (x >= left + r && x <= left + w - r && y >= top && y <= top + h) || (y >= top + r && y <= top + h - r && x >= left && x <= left + w);
  };

  const big = new Uint8Array(dim * dim * 4);
  for (let y = 0; y < dim; y += 1) {
    for (let x = 0; x < dim; x += 1) {
      const inSquare = insideRounded(x, y, 0, 0, dim, dim, radius);
      const inCard = insideRounded(x, y, dim * 0.16, dim * 0.3, dim * 0.68, dim * 0.4, dim * 0.07);
      let color = inSquare ? bg : { r: 0, g: 0, b: 0, a: 0 };
      if (inCard) color = fg;
      const dotY = dim * 0.5;
      for (const dotX of [dim * 0.32, dim * 0.5, dim * 0.68]) {
        if ((x - dotX) ** 2 + (y - dotY) ** 2 <= (dim * 0.055) ** 2) color = { ...bg, a: 255 };
      }
      const offset = (y * dim + x) * 4;
      big[offset] = color.r;
      big[offset + 1] = color.g;
      big[offset + 2] = color.b;
      big[offset + 3] = color.a;
    }
  }

  // box filter down to the requested size
  const out = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let dy = 0; dy < scale; dy += 1) {
        for (let dx = 0; dx < scale; dx += 1) {
          const offset = ((y * scale + dy) * dim + (x * scale + dx)) * 4;
          const alpha = big[offset + 3] / 255;
          r += big[offset] * alpha;
          g += big[offset + 1] * alpha;
          b += big[offset + 2] * alpha;
          a += big[offset + 3];
        }
      }
      const count = scale * scale;
      const offset = (y * size + x) * 4;
      const alphaAvg = a / count;
      const weight = alphaAvg > 0 ? alphaAvg / 255 : 1;
      out[offset] = Math.round(r / count / weight);
      out[offset + 1] = Math.round(g / count / weight);
      out[offset + 2] = Math.round(b / count / weight);
      out[offset + 3] = Math.round(alphaAvg);
    }
  }

  return encodePng(size, size, out);
}
