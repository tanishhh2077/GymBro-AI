import type { LiftSession, Range } from '@/core/forecast';
import { weightFor } from '@/core/forecast';
import { plainNumber } from '@/core/weightDisplay';
import { chartScale } from '@/home/chartScale';
import { shortDate } from '@/home/homeText';

const WIDTH = 342, HEIGHT = 190, LEFT = 40, RIGHT = 8, TOP = 12, BOTTOM = 26;
export interface Ahead { readonly at: number; readonly left: Range; readonly right: Range }

/** What was lifted, then the two ranges ahead of it. The screen says the same numbers in words. */
export function FutureChart({ label, sessions, reps, ahead, picked }: { label: string; sessions: readonly LiftSession[]; reps: number; ahead: readonly Ahead[]; picked: number }) {
  const from = sessions[0].at, end = ahead.at(-1)!.at, done = sessions.map(({ at, strength }) => ({ at, value: weightFor(strength, reps) }));
  // The picture ends where the numbers do; the round lines only mark the way.
  const values = [...done.map(point => point.value), ...ahead.flatMap(({ left, right }) => [left.low, left.high, right.low, right.high])], low = Math.min(...values), high = Math.max(...values);
  const ticks = chartScale(values).ticks.filter(tick => tick >= low && tick <= high);
  const x = (at: number) => LEFT + (at - from) / (end - from) * (WIDTH - LEFT - RIGHT), y = (value: number) => TOP + (high - value) / (high - low) * (HEIGHT - TOP - BOTTOM);
  const path = (points: readonly (readonly [number, number])[]) => points.map(([at, value]) => `${x(at).toFixed(1)},${y(value).toFixed(1)}`).join('L');
  const band = (side: 'left' | 'right') => `M${path(ahead.map(point => [point.at, point[side].high] as const))}L${path([...ahead].reverse().map(point => [point.at, point[side].low] as const))}Z`;
  const middle = (side: 'left' | 'right') => `M${path(ahead.map(point => [point.at, point[side].middle] as const))}`;
  const today = x(ahead[0].at);
  return <svg className="future-chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label}>
    {ticks.map(tick => <g key={tick}><line className="home-chart-grid" x1={LEFT} x2={WIDTH - RIGHT} y1={y(tick)} y2={y(tick)} /><text x="0" y={y(tick) + 4}>{plainNumber(tick)}</text></g>)}
    <path className="future-band" d={band('left')} /><path className="future-band future-band--other" d={band('right')} />
    <path className="future-line future-line--now" d={middle('left')} /><path className="future-line" d={middle('right')} />
    <path className="future-done" d={`M${path(done.map(point => [point.at, point.value] as const))}`} />
    {done.map(point => <circle key={point.at} cx={x(point.at)} cy={y(point.value)} r="2" />)}
    <line className="home-chart-cross" x1={x(picked)} x2={x(picked)} y1={TOP} y2={HEIGHT - BOTTOM} />
    <text x={Math.max(LEFT, Math.min(today, WIDTH - 130))} y={HEIGHT - 4} textAnchor={today < LEFT + 24 ? 'start' : 'middle'}>Today</text><text x={WIDTH - RIGHT} y={HEIGHT - 4} textAnchor="end">{shortDate(end)}</text>
  </svg>;
}
