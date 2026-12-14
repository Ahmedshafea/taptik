/** Server-rendered SVG line chart: no chart library, real dates on the x axis. */
export function VisitsChart({
  series: allSeries,
  locale,
  compact = false,
}: {
  series: { day: string; visits: number }[];
  locale: string;
  compact?: boolean;
}) {
  // on a phone the full month squeezes the labels to about 6px, so it shows a week
  const series = compact ? allSeries.slice(-7) : allSeries;
  const W = compact ? 360 : 720;
  const H = compact ? 200 : 240;
  const font = compact ? 12 : 11;
  const max = Math.max(1, ...series.map((s) => s.visits));
  const niceMax = max <= 4 ? 4 : Math.ceil(max / 4) * 4;
  // room on the left for the widest axis number (sales run to 5 or 6 digits)
  const axisRoom = String(Math.round(niceMax)).length * font * 0.62 + 10;
  const pad = compact ? { l: Math.max(30, axisRoom), r: 10, t: 14, b: 30 } : { l: Math.max(40, axisRoom), r: 16, t: 16, b: 36 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;
  const x = (i: number) => pad.l + (series.length <= 1 ? innerW / 2 : (i / (series.length - 1)) * innerW);
  const y = (v: number) => pad.t + innerH - (v / niceMax) * innerH;

  const fmt = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const label = (day: string) => fmt.format(new Date(`${day}T12:00:00Z`));

  const step = Math.max(1, Math.ceil(series.length / 8));
  const lastIdx = series.length - 1;
  // label every `step` days, plus the last day unless that would collide with the tick before it
  const labelIdx = series.map((_, i) => i).filter((i) => i % step === 0);
  if (labelIdx.length === 0 || lastIdx - labelIdx[labelIdx.length - 1] >= Math.max(1, Math.ceil(step / 2))) {
    labelIdx.push(lastIdx);
  }
  const anchor = (i: number) => (i === 0 ? 'start' : i === lastIdx ? 'end' : 'middle');
  const ticks = [0, 1, 2, 3, 4].map((i) => (niceMax / 4) * i);
  const line = series.map((s, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(s.visits).toFixed(1)}`).join(' ');
  const area = `${line} L${x(series.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`;

  return (
    <div dir="ltr">
    <svg
      data-testid="visits-chart"
      viewBox={`0 0 ${W} ${H}`}
      className={compact ? "h-auto w-full" : "h-auto w-full"}
      role="img"
      aria-label="visits per day"
    >
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e2e8f0" strokeWidth="1" />
          <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize={font} fill="#64748b">
            {Math.round(t)}
          </text>
        </g>
      ))}
      <path d={area} fill="#0f172a" opacity="0.07" />
      <path d={line} fill="none" stroke="#0f172a" strokeWidth="2" strokeLinejoin="round" />
      {series.map((s, i) => (
        <g key={s.day}>
          {series.length <= 31 ? <circle cx={x(i)} cy={y(s.visits)} r="2.5" fill="#0f172a" /> : null}
          <title>{`${s.day}: ${s.visits}`}</title>
          {labelIdx.includes(i) ? (
            <text x={x(i)} y={H - 14} textAnchor={anchor(i)} fontSize={font} fill="#64748b">
              {label(s.day)}
            </text>
          ) : null}
        </g>
      ))}
    </svg>
    </div>
  );
}
