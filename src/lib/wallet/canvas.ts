import { encodePng, hexToRgba, type Rgba } from '../png';

/** A tiny software raster canvas: just enough to draw the stamp images. */
export interface Canvas {
  width: number;
  height: number;
  pixels: Uint8Array;
}

export function createCanvas(width: number, height: number, background: string): Canvas {
  const pixels = new Uint8Array(width * height * 4);
  const colour = hexToRgba(background);
  for (let i = 0; i < width * height; i += 1) {
    pixels[i * 4] = colour.r;
    pixels[i * 4 + 1] = colour.g;
    pixels[i * 4 + 2] = colour.b;
    pixels[i * 4 + 3] = 255;
  }
  return { width, height, pixels };
}

function blend(canvas: Canvas, x: number, y: number, colour: Rgba, alpha: number) {
  if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return;
  const index = (y * canvas.width + x) * 4;
  const a = Math.max(0, Math.min(1, alpha));
  const pixels = canvas.pixels;
  pixels[index] = Math.round(colour.r * a + pixels[index] * (1 - a));
  pixels[index + 1] = Math.round(colour.g * a + pixels[index + 1] * (1 - a));
  pixels[index + 2] = Math.round(colour.b * a + pixels[index + 2] * (1 - a));
  pixels[index + 3] = 255;
}

export function fillRect(canvas: Canvas, x: number, y: number, width: number, height: number, hex: string, alpha = 1) {
  const colour = hexToRgba(hex);
  for (let py = y; py < y + height; py += 1) {
    for (let px = x; px < x + width; px += 1) blend(canvas, px, py, colour, alpha);
  }
}

export function fillCircle(canvas: Canvas, cx: number, cy: number, radius: number, hex: string, alpha = 1) {
  const colour = hexToRgba(hex);
  const r2 = radius * radius;
  for (let py = Math.floor(cy - radius); py <= Math.ceil(cy + radius); py += 1) {
    for (let px = Math.floor(cx - radius); px <= Math.ceil(cx + radius); px += 1) {
      const dx = px - cx;
      const dy = py - cy;
      if (dx * dx + dy * dy <= r2) blend(canvas, px, py, colour, alpha);
    }
  }
}

export function strokeCircle(canvas: Canvas, cx: number, cy: number, radius: number, thickness: number, hex: string, alpha = 1) {
  const colour = hexToRgba(hex);
  const outer = radius * radius;
  const inner = (radius - thickness) * (radius - thickness);
  for (let py = Math.floor(cy - radius); py <= Math.ceil(cy + radius); py += 1) {
    for (let px = Math.floor(cx - radius); px <= Math.ceil(cx + radius); px += 1) {
      const dx = px - cx;
      const dy = py - cy;
      const d = dx * dx + dy * dy;
      if (d <= outer && d >= inner) blend(canvas, px, py, colour, alpha);
    }
  }
}

export function toPng(canvas: Canvas): Buffer {
  return encodePng(canvas.width, canvas.height, canvas.pixels);
}
