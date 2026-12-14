import type { CoverFit } from '@/lib/app-settings';

export interface CoverLook {
  x: number;
  y: number;
  fit: CoverFit;
}

export const CENTRED_COVER: CoverLook = { x: 50, y: 50, fit: 'crop' };

/**
 * The menu's cover photo, filling a positioned box (the parent sets its size).
 * crop: the photo fills the box and is cut around the owner's focus point.
 * full: the whole photo shows, over a blurred, enlarged copy of itself, so no part is cut.
 */
export function MenuCover({ src, look = CENTRED_COVER }: { src: string; look?: CoverLook }) {
  if (look.fit === 'full') {
    return (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover opacity-80 blur-2xl" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" className="absolute inset-0 h-full w-full object-contain" data-testid="menu-cover" data-fit="full" />
      </>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className="absolute inset-0 h-full w-full object-cover"
      style={{ objectPosition: `${look.x}% ${look.y}%` }}
      data-testid="menu-cover"
      data-fit="crop"
    />
  );
}

/**
 * The shape of the cover in each header style, on a phone and on a computer, as
 * width / height. The design page draws its previews with these, so they match the menu.
 */
export const COVER_SHAPES: Record<'cover' | 'centered' | 'split' | 'compact', { phone: number; computer: number }> = {
  cover: { phone: 390 / 176, computer: 3 },
  centered: { phone: 390 / 160, computer: 3 },
  split: { phone: 390 / 176, computer: 3 / 2 },
  compact: { phone: 390 / 128, computer: 4 },
};
