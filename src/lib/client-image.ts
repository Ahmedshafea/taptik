'use client';

/**
 * Shrinks a picture in the browser before it is uploaded: at most `maxSide`
 * pixels on its long side, WebP at quality 80 (JPEG or PNG where the browser
 * cannot write WebP, e.g. older Safari). The server stores what it receives,
 * so this is what keeps phone photos small. Returns the original file when
 * the browser cannot decode it or the result would not be smaller.
 */
export async function shrinkImage(file: File, maxSide: number): Promise<File> {
  if (typeof window === 'undefined' || !/^image\/(png|jpeg|webp)$/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();

    let blob = await toBlob(canvas, 'image/webp', 0.8);
    if (!blob || blob.type !== 'image/webp') {
      blob = file.type === 'image/png' ? await toBlob(canvas, 'image/png') : await toBlob(canvas, 'image/jpeg', 0.82);
    }
    if (!blob || (blob.size >= file.size && scale === 1)) return file;

    const extension = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
    const base = file.name.replace(/\.[^.]+$/, '') || 'image';
    return new File([blob], `${base}.${extension}`, { type: blob.type, lastModified: Date.now() });
  } catch {
    return file;
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Replaces the file chosen in a file input with its shrunk copy, so the form
 * submits the small one. Resolves to the file the input now holds.
 */
export async function shrinkInputFile(input: HTMLInputElement, maxSide: number): Promise<File | null> {
  const original = input.files?.[0];
  if (!original) return null;
  const small = await shrinkImage(original, maxSide);
  if (small !== original && typeof DataTransfer !== 'undefined') {
    try {
      const transfer = new DataTransfer();
      transfer.items.add(small);
      input.files = transfer.files;
      return small;
    } catch {
      return original;
    }
  }
  return original;
}
