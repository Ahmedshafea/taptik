'use client';

import { useRef, useState } from 'react';
import type { CoverFit } from '@/lib/app-settings';
import { MenuCover } from '@/components/menu-cover';

interface Labels {
  pickTitle: string;
  pickHint: string;
  fitCrop: string;
  fitCropHint: string;
  fitFull: string;
  fitFullHint: string;
  phone: string;
  computer: string;
  save: string;
}

/**
 * Where the cover is cut: the owner taps the part of the photo that must stay in
 * view, or chooses to show the whole photo. The two previews use the exact shapes
 * of the menu's header on a phone and on a computer.
 */
export function CoverEditor({
  src,
  initial,
  shape,
  labels,
  action,
}: {
  src: string;
  initial: { x: number; y: number; fit: CoverFit };
  shape: { phone: number; computer: number };
  labels: Labels;
  action: (formData: FormData) => Promise<void>;
}) {
  const [x, setX] = useState(initial.x);
  const [y, setY] = useState(initial.y);
  const [fit, setFit] = useState<CoverFit>(initial.fit);
  const box = useRef<HTMLDivElement>(null);
  const look = { x, y, fit };
  const changed = x !== initial.x || y !== initial.y || fit !== initial.fit;

  function pick(clientX: number, clientY: number) {
    const rect = box.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    setX(Math.round(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100))));
    setY(Math.round(Math.min(100, Math.max(0, ((clientY - rect.top) / rect.height) * 100))));
    setFit('crop');
  }

  function nudge(key: string) {
    const step = 5;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = moves[key];
    if (!move) return false;
    setX((v) => Math.min(100, Math.max(0, v + move[0])));
    setY((v) => Math.min(100, Math.max(0, v + move[1])));
    setFit('crop');
    return true;
  }

  return (
    <div className="mt-4 space-y-4 border-t pt-4" data-testid="cover-editor">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <p className="text-sm font-semibold">{labels.pickTitle}</p>
          <p className="hint-text">{labels.pickHint}</p>
          <div className="flex justify-center rounded-lg border bg-muted p-2">
            <div
              ref={box}
              role="slider"
              tabIndex={0}
              aria-label={labels.pickTitle}
              aria-valuetext={`${x}% / ${y}%`}
              aria-valuenow={x}
              aria-valuemin={0}
              aria-valuemax={100}
              data-testid="cover-focus-pad"
              className={`relative inline-block cursor-crosshair overflow-hidden rounded-md outline-none focus-visible:ring-2 focus-visible:ring-primary ${fit === 'full' ? 'opacity-60' : ''}`}
              onClick={(event) => pick(event.clientX, event.clientY)}
              onKeyDown={(event) => {
                if (nudge(event.key)) event.preventDefault();
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" draggable={false} className="block max-h-72 w-auto max-w-full select-none" />
              <span
                aria-hidden
                className="pointer-events-none absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-primary/50 shadow-[0_0_0_2px_rgba(0,0,0,0.45)]"
                style={{ left: `${x}%`, top: `${y}%` }}
              />
            </div>
          </div>

          <fieldset className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ['crop', labels.fitCrop, labels.fitCropHint],
                ['full', labels.fitFull, labels.fitFullHint],
              ] as const
            ).map(([value, title, hint]) => (
              <label
                key={value}
                className={`flex cursor-pointer gap-2 rounded-lg border p-3 text-sm transition ${fit === value ? 'border-primary bg-primary/5' : 'hover:bg-muted/60'}`}
              >
                <input type="radio" name="fit_choice" value={value} checked={fit === value} onChange={() => setFit(value)} className="mt-1" data-testid={`cover-fit-${value}`} />
                <span>
                  <span className="block font-semibold">{title}</span>
                  <span className="hint-text">{hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </div>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground">{labels.phone}</p>
            <div className="mx-auto w-full max-w-[16rem] overflow-hidden rounded-[1.25rem] border-4 border-foreground/80 bg-background">
              <div className="relative w-full overflow-hidden bg-muted" style={{ aspectRatio: String(shape.phone) }} data-testid="cover-preview-phone">
                <MenuCover src={src} look={look} />
              </div>
              <div className="space-y-1.5 p-2.5">
                <div className="h-2 w-2/3 rounded bg-muted" />
                <div className="h-2 w-1/2 rounded bg-muted" />
              </div>
            </div>
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground">{labels.computer}</p>
            <div className="overflow-hidden rounded-lg border bg-background p-2">
              <div className="relative w-full overflow-hidden rounded-md bg-muted" style={{ aspectRatio: String(shape.computer) }} data-testid="cover-preview-computer">
                <MenuCover src={src} look={look} />
              </div>
            </div>
          </div>
        </div>
      </div>

      <form action={action} className="flex justify-end">
        <input type="hidden" name="focus_x" value={x} />
        <input type="hidden" name="focus_y" value={y} />
        <input type="hidden" name="fit" value={fit} />
        <button
          type="submit"
          disabled={!changed}
          data-testid="cover-look-save"
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {labels.save}
        </button>
      </form>
    </div>
  );
}
