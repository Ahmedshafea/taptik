'use client';

import { useEffect, useState } from 'react';

/** "منذ 4 دقائق" that keeps counting and turns urgent past the target. */
export function Elapsed({ since, warnAfter = 10, labels }: { since: string; warnAfter?: number; labels: { now: string; minutes: string; late: string; hours: string; days?: string } }) {
  const [minutes, setMinutes] = useState(() => Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 60000)));

  useEffect(() => {
    const id = setInterval(() => {
      setMinutes(Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 60000)));
    }, 20000);
    return () => clearInterval(id);
  }, [since]);

  const late = minutes >= warnAfter;
  const text =
    minutes < 1
      ? labels.now
      : minutes < 90
        ? `${minutes} ${labels.minutes}`
        : minutes < 1440 || !labels.days
          ? `${Math.floor(minutes / 60)} ${labels.hours}`
          : labels.days.replace('{n}', String(Math.floor(minutes / 1440)));

  return (
    <span className={`num text-[11px] font-medium ${late ? 'text-destructive' : 'text-muted-foreground'}`} title={late ? labels.late : undefined}>
      {text}
    </span>
  );
}
