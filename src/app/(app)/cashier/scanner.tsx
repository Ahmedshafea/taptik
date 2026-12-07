'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface Props {
  label: string;
  title: string;
  hint: string;
  starting: string;
  permissionTitle: string;
  permissionHint: string;
  cameraTitle: string;
  cameraHint: string;
  cancel: string;
}

const READER_ID = 'cashier-qr-reader';

/** A scanned QR is usually the card URL; keep only the card code. */
export function extractCardCode(raw: string): string {
  const text = raw.trim();
  try {
    const url = new URL(text);
    const segments = url.pathname.split('/').filter(Boolean);
    const cardIndex = segments.indexOf('card');
    if (cardIndex >= 0 && segments[cardIndex + 1]) return decodeURIComponent(segments[cardIndex + 1]);
    if (segments.length > 0) return decodeURIComponent(segments[segments.length - 1]);
  } catch {
    // not a URL: the QR already holds the code
  }
  return text;
}

interface Scanner {
  start: (
    camera: { facingMode: string },
    config: { fps: number; qrbox: { width: number; height: number } },
    onDecoded: (text: string) => void,
    onMiss: () => void
  ) => Promise<void>;
  stop: () => Promise<void>;
  clear: () => void;
}

/** Stop camera tracks the library may have left attached to the video element. */
function releaseCameraTracks() {
  const root = document.getElementById(READER_ID);
  if (!root) return;
  root.querySelectorAll('video').forEach((video) => {
    const stream = video.srcObject as MediaStream | null;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    }
  });
}

/**
 * html5-qrcode starts playing the camera into the <video> before start() resolves, and removes
 * that <video> when it stops. Removing it while play() is still pending makes the browser throw
 * an AbortError nobody catches, so a stop waits for the element to settle first (briefly).
 */
function waitForVideoToSettle(timeoutMs = 1200): Promise<void> {
  const video = document.querySelector<HTMLVideoElement>(`#${READER_ID} video`);
  if (!video || (!video.paused && video.readyState >= 2)) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      video.removeEventListener('playing', finish);
      video.removeEventListener('loadeddata', finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    video.addEventListener('playing', finish, { once: true });
    video.addEventListener('loadeddata', finish, { once: true });
  });
}

function failureKind(error: unknown): 'permission' | 'camera' {
  const name = (error as { name?: string } | null)?.name ?? '';
  const text = String((error as { message?: string } | null)?.message ?? error ?? '');
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || /permission|denied|not allowed/i.test(text)) {
    return 'permission';
  }
  return 'camera';
}

/**
 * QR scanner for the cashier. html5-qrcode throws when stop() is called while it is not
 * scanning (a dialog closed during start, a second stop, a start that failed), so this
 * component keeps its own phase and only ever stops a scanner that reached "scanning".
 */
export function CardScanner(props: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'starting' | 'scanning' | 'stopping' | 'failed'>('idle');
  const [failure, setFailure] = useState<'permission' | 'camera' | null>(null);

  const phaseRef = useRef<'idle' | 'starting' | 'scanning' | 'stopping' | 'failed'>('idle');
  const scannerRef = useRef<Scanner | null>(null);
  const handledRef = useRef(false);

  const stopPromiseRef = useRef<Promise<void> | null>(null);

  const setPhaseBoth = useCallback((next: 'idle' | 'starting' | 'scanning' | 'stopping' | 'failed') => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  /**
   * Idempotent, and callers share one in-flight stop: a second call (the cancel button and the
   * Escape key arriving together), a call after a failed start, or a call before scanning all
   * resolve without touching a scanner that is not running.
   */
  const stopScanner = useCallback((): Promise<void> => {
    if (stopPromiseRef.current) return stopPromiseRef.current;
    const scanner = scannerRef.current;
    const current = phaseRef.current;
    if (!scanner || current !== 'scanning') {
      releaseCameraTracks();
      return Promise.resolve();
    }
    setPhaseBoth('stopping');
    const run = (async () => {
      await waitForVideoToSettle();
      try {
        await scanner.stop();
      } catch {
        // already stopped, or never really started: nothing left to release
      }
      try {
        scanner.clear();
      } catch {
        // the reader element may already be gone
      }
      if (scannerRef.current === scanner) scannerRef.current = null;
      releaseCameraTracks();
      if (phaseRef.current === 'stopping') setPhaseBoth('idle');
    })();
    stopPromiseRef.current = run.finally(() => {
      stopPromiseRef.current = null;
    });
    return stopPromiseRef.current;
  }, [setPhaseBoth]);

  /**
   * html5-qrcode calls video.play() and drops the returned promise, then removes the <video> when
   * it stops. Removing an element whose play() is still pending rejects that promise with
   * AbortError, and because nobody holds it the browser reports it as an uncaught error. While
   * this scanner is open, attach a handler to every play() promise so the removal case is
   * expected and anything else is logged normally.
   */
  useEffect(() => {
    if (!open) return;
    const proto = HTMLMediaElement.prototype;
    const original = proto.play;
    proto.play = function playWithHandler(this: HTMLMediaElement) {
      const result = original.call(this);
      if (result && typeof result.catch === 'function') {
        void result.catch((error: unknown) => {
          if ((error as { name?: string } | null)?.name !== 'AbortError') {
            console.error('camera video could not play', error);
          }
        });
      }
      return result;
    };
    return () => {
      proto.play = original;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    handledRef.current = false;
    setFailure(null);
    setPhaseBoth('starting');

    const start = (async () => {
      // the dialog renders in a portal; wait for its reader element before starting
      let element: HTMLElement | null = null;
      for (let attempt = 0; attempt < 20 && !cancelled; attempt += 1) {
        element = document.getElementById(READER_ID);
        if (element) break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (cancelled || !element) return;

      let scanner: Scanner | null = null;
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (cancelled) return;
        scanner = new Html5Qrcode(READER_ID, { verbose: false }) as unknown as Scanner;
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (decoded: string) => {
            if (handledRef.current) return;
            handledRef.current = true;
            const code = extractCardCode(decoded);
            // stop first, then close: removing the <video> while play() is still pending
            // is what makes the browser throw an AbortError
            void stopScanner().finally(() => {
              setOpen(false);
              router.push(`/cashier?q=${encodeURIComponent(code)}`);
            });
          },
          () => {
            // per-frame decode misses are normal
          }
        );
        if (cancelled) return; // the cleanup below stops it
        setPhaseBoth('scanning');
      } catch (error) {
        if (scannerRef.current === scanner) scannerRef.current = null;
        if (scanner) {
          try {
            scanner.clear();
          } catch {
            // nothing to clear
          }
        }
        releaseCameraTracks();
        if (!cancelled) {
          setFailure(failureKind(error));
          setPhaseBoth('failed');
        }
      }
    })();

    return () => {
      cancelled = true;
      // a start still in flight is awaited, then stopped once; a failed one is never stopped
      void start.finally(() => stopScanner());
    };
  }, [open, router, setPhaseBoth, stopScanner]);

  /** Stop the camera first, then unmount the dialog, so the video is never pulled out mid-play(). */
  const close = useCallback(async () => {
    await stopScanner();
    setOpen(false);
  }, [stopScanner]);

  const message =
    failure === 'permission'
      ? { title: props.permissionTitle, hint: props.permissionHint }
      : failure === 'camera'
        ? { title: props.cameraTitle, hint: props.cameraHint }
        : null;

  return (
    <>
      <Button type="button" variant="outline" className="h-14 w-full text-base" onClick={() => setOpen(true)}>
        {props.label}
      </Button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (next) setOpen(true);
          else void close();
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{props.title}</DialogTitle>
            <DialogDescription>{props.hint}</DialogDescription>
          </DialogHeader>

          <div className="relative overflow-hidden rounded-xl bg-black">
            <div id={READER_ID} className="min-h-[240px] w-full [&_video]:w-full" />
            {phase === 'starting' ? (
              <p className="absolute inset-x-0 bottom-2 text-center text-xs text-white/80">{props.starting}</p>
            ) : null}
          </div>

          {message ? (
            <div role="status" data-testid="scanner-error" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-medium">{message.title}</p>
              <p className="mt-1 text-xs">{message.hint}</p>
            </div>
          ) : null}

          <Button type="button" variant="outline" className="h-12 w-full" onClick={() => void close()} data-testid="scanner-cancel">
            {props.cancel}
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
