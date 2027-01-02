import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { phaseAt, type EnergyDay } from '@/core/sleepEnergy';
import { aboutText, PHASE_NAMES, rangeText, timeText } from './healthText';

const WIDTH = 342, HEIGHT = 156, TOP = 34, BOTTOM = 24;

/** The day from waking to bedtime, without numbers because the model has none worth reading. A finger or the arrow keys move through it. */
export function EnergyChart({ day, now, onPick }: { day: EnergyDay; now: number; /** The moment under the finger, or null once it is let go. */ onPick: (at: number | null) => void }) {
  const { points, wake, stretches } = day, last = points.length - 1, end = points[last].at, fade = useId();
  const [picked, setPicked] = useState<number | null>(null);
  const near = (at: number) => Math.max(0, Math.min(last, Math.round((at - wake) / (points[1].at - wake))));
  const low = Math.min(...points.map(point => point.level)), high = Math.max(...points.map(point => point.rested));
  const x = (at: number) => 6 + (at - wake) / (end - wake) * (WIDTH - 12), y = (level: number) => TOP + (high - level) / (high - low) * (HEIGHT - TOP - BOTTOM - 4);
  const path = (kind: 'level' | 'rested', from = 0, to = last) => `M${points.slice(from, to + 1).map(point => `${x(point.at).toFixed(1)},${y(point[kind]).toFixed(1)}`).join('L')}`;
  const today = near(now), at = picked ?? today, point = points[at], owed = points.some(item => item.rested - item.level > .4);
  const named = stretches.flatMap(({ phase, start, end: until }) => phase === 'first' || phase === 'dip' || phase === 'second' ? [{ phase, at: (start + until) / 2 }] : []);
  const phase = phaseAt(day, point.at)?.phase, said = `${timeText(picked === null ? now : point.at)}, ${phase ? PHASE_NAMES[phase].toLowerCase() : points[Math.min(last, at + 1)].level > points[Math.max(0, at - 1)].level ? 'rising' : 'falling'}`;
  function pick(next: number | null) { setPicked(next); onPick(next === null ? null : points[next].at); }
  function read(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    pick(near(wake + ((event.clientX - box.left) / box.width * WIDTH - 6) / (WIDTH - 12) * (end - wake)));
  }
  function step(event: KeyboardEvent) {
    const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -6, PageUp: 6, Home: -last, End: last }[event.key];
    if (!by) return;
    event.preventDefault(); pick(Math.max(0, Math.min(last, at + by)));
  }
  // The words follow the line and stop at the edges.
  const label = picked === null ? 'Now' : said, half = label.length * 4.8, spot = x(point.at), side = spot < half ? 'start' : spot > WIDTH - half ? 'end' : 'middle';
  return <div className="home-chart health-energy">
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="slider" tabIndex={0} aria-label="Energy today" aria-valuemin={0} aria-valuemax={last} aria-valuenow={at} aria-valuetext={said}
      onPointerDown={read} onPointerMove={read} onPointerLeave={() => pick(null)} onPointerCancel={() => pick(null)} onKeyDown={step} onBlur={() => pick(null)}>
      <defs><linearGradient id={fade} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#f1ece2" stopOpacity=".2" /><stop offset="1" stopColor="#f1ece2" stopOpacity="0" /></linearGradient></defs>
      <path d={`${path('level')}V${HEIGHT - BOTTOM}H${x(wake)}Z`} fill={`url(#${fade})`} />
      {owed && <path className="health-rested" d={path('rested')} />}
      <path className="home-chart-line" data-past="" d={path('level', 0, today)} />
      {today < last && <path className="home-chart-line" d={path('level', today)} />}
      {named.map(item => <text key={item.phase} x={x(item.at)} y={HEIGHT - 4} textAnchor="middle">{aboutText(item.at)}</text>)}
      <line className="home-chart-cross" x1={x(point.at)} x2={x(point.at)} y1={TOP - 8} y2={HEIGHT - BOTTOM} />
      <circle cx={x(point.at)} cy={y(point.level)} r="5" />
      <text className="home-chart-value" x={side === 'start' ? 0 : side === 'end' ? WIDTH : spot} y="15" textAnchor={side}>{label}</text>
    </svg>
    {owed && <p className="health-key"><i aria-hidden="true" />The same day without sleep debt</p>}
    <div className="sr-only"><table><caption>Energy today</caption><thead><tr><th scope="col">Part of the day</th><th scope="col">Time</th></tr></thead>
      <tbody>{stretches.map(item => <tr key={item.phase}><td>{PHASE_NAMES[item.phase]}</td><td>{rangeText(item.start, item.end)}</td></tr>)}</tbody></table></div>
  </div>;
}
