import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { MainLift } from '@/core/muscleProgress';
import { plainNumber } from '@/core/weightDisplay';
import { chartScale } from './chartScale';
import { measured, shortDate } from './homeText';

const WIDTH = 342, HEIGHT = 168, LEFT = 40, RIGHT = 8, TOP = 30, BOTTOM = 26;

/** One lift over time. A finger or the arrow keys read off each workout; a table says the same to a screen reader. */
export function LiftChart({ lift }: { lift: MainLift }) {
  const { points, measure, name } = lift, end = points.length - 1, fade = useId();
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
  const label = `${measured(shown.value, measure)}${picked === null ? '' : `, ${shortDate(shown.at)}`}`;
  return <div className="home-chart">
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" tabIndex={0} aria-label={`${name}, from ${measured(points[0].value, measure)} to ${measured(points[end].value, measure)}`}
      onPointerDown={read} onPointerMove={read} onPointerLeave={() => setPicked(null)} onKeyDown={step} onBlur={() => setPicked(null)}>
      <defs><linearGradient id={fade} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#f1ece2" stopOpacity=".22" /><stop offset="1" stopColor="#f1ece2" stopOpacity="0" /></linearGradient></defs>
      {ticks.map(tick => <g key={tick}><line className="home-chart-grid" x1={LEFT} x2={WIDTH - RIGHT} y1={y(tick)} y2={y(tick)} /><text x="0" y={y(tick) + 4}>{plainNumber(tick)}</text></g>)}
      <text x={LEFT} y={HEIGHT - 4}>{shortDate(points[0].at)}</text><text x={WIDTH - RIGHT} y={HEIGHT - 4} textAnchor="end">{shortDate(points[end].at)}</text>
      <path d={`M${line}V${HEIGHT - BOTTOM}H${LEFT}Z`} fill={`url(#${fade})`} />
      <path className="home-chart-line" d={`M${line}`} />
      {picked !== null && <line className="home-chart-cross" x1={sx} x2={sx} y1={TOP} y2={HEIGHT - BOTTOM} />}
      <circle cx={sx} cy={sy} r="5" />
      <text className="home-chart-value" x={Math.min(WIDTH - RIGHT + 5, Math.max(LEFT + 48, sx + (picked === null ? 5 : 40)))} y={Math.max(14, sy - 12)} textAnchor="end">{label}</text>
    </svg>
    <table className="sr-only"><caption>{name}</caption><thead><tr><th scope="col">Workout</th><th scope="col">{measure === 'reps' ? 'Most reps' : 'Heaviest set'}</th></tr></thead>
      <tbody>{points.map(point => <tr key={point.at}><td>{shortDate(point.at)}</td><td>{measured(point.value, measure)}</td></tr>)}</tbody></table>
  </div>;
}
