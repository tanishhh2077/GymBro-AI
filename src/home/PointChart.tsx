import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { plainNumber } from '@/core/weightDisplay';
import { chartScale } from './chartScale';
import { shortDate } from './homeText';

const WIDTH = 342, HEIGHT = 168, LEFT = 40, RIGHT = 8, TOP = 30, BOTTOM = 26;

/** One number over time. A finger or the arrow keys read off each point; a table says the same to a screen reader. */
export function PointChart({ name, points, text, columns }: {
  name: string; points: readonly { readonly at: number; readonly value: number }[]; text: (value: number) => string; columns: readonly [when: string, what: string];
}) {
  const end = points.length - 1, fade = useId();
  const [picked, setPicked] = useState<number | null>(null);
  const { low, high, ticks } = chartScale(points.map(point => point.value));
  const from = points[0].at, length = points[end].at - from || 1;
  const x = (at: number) => LEFT + (at - from) / length * (WIDTH - LEFT - RIGHT);
  const y = (value: number) => TOP + (high - value) / (high - low) * (HEIGHT - TOP - BOTTOM);
  const line = points.map(point => `${x(point.at).toFixed(1)},${y(point.value).toFixed(1)}`).join('L');
  const shown = points[Math.min(picked ?? end, end)], sx = x(shown.at), sy = y(shown.value);
  function read(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect(), at = (event.clientX - box.left) / box.width * WIDTH;
    setPicked(points.reduce((best, point, i) => Math.abs(x(point.at) - at) < Math.abs(x(points[best].at) - at) ? i : best, 0));
  }
  function step(event: KeyboardEvent) {
    const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (!by) return;
    event.preventDefault();
    setPicked(Math.max(0, Math.min(end, (picked ?? end) + by)));
  }
  // The label sits above whatever the line does beneath it, so a jagged line never runs through the words.
  const right = Math.min(WIDTH - RIGHT + 5, Math.max(LEFT + 48, sx + (picked === null ? 5 : 40)));
  const label = `${text(shown.value)}${picked === null ? '' : `, ${shortDate(shown.at)}`}`;
  const over = Math.min(sy, ...points.filter(point => x(point.at) <= right && x(point.at) >= right - label.length * 8.5 - 14).map(point => y(point.value)));
  return <div className="home-chart">
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" tabIndex={0} aria-label={`${name}, from ${text(points[0].value)} to ${text(points[end].value)}`}
      onPointerDown={read} onPointerMove={read} onPointerLeave={() => setPicked(null)} onKeyDown={step} onBlur={() => setPicked(null)}>
      <defs><linearGradient id={fade} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#f1ece2" stopOpacity=".22" /><stop offset="1" stopColor="#f1ece2" stopOpacity="0" /></linearGradient></defs>
      {ticks.map(tick => <g key={tick}><line className="home-chart-grid" x1={LEFT} x2={WIDTH - RIGHT} y1={y(tick)} y2={y(tick)} /><text x="0" y={y(tick) + 4}>{plainNumber(tick)}</text></g>)}
      <text x={LEFT} y={HEIGHT - 4}>{shortDate(points[0].at)}</text><text x={WIDTH - RIGHT} y={HEIGHT - 4} textAnchor="end">{shortDate(points[end].at)}</text>
      <path d={`M${line}V${HEIGHT - BOTTOM}H${LEFT}Z`} fill={`url(#${fade})`} />
      <path className="home-chart-line" d={`M${line}`} />
      {picked !== null && <line className="home-chart-cross" x1={sx} x2={sx} y1={TOP} y2={HEIGHT - BOTTOM} />}
      <circle cx={sx} cy={sy} r="5" />
      <text className="home-chart-value" x={right} y={Math.max(14, over - 12)} textAnchor="end">{label}</text>
    </svg>
    <table className="sr-only"><caption>{name}</caption><thead><tr><th scope="col">{columns[0]}</th><th scope="col">{columns[1]}</th></tr></thead>
      <tbody>{points.map(point => <tr key={point.at}><td>{shortDate(point.at)}</td><td>{text(point.value)}</td></tr>)}</tbody></table>
  </div>;
}
