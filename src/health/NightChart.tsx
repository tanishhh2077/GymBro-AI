import type { KeyboardEvent, PointerEvent } from 'react';
import type { Night } from '@/core/health';
import { shortDate } from '@/home/homeText';
import { lengthText } from './healthText';

const WIDTH = 342, HEIGHT = 120, LEFT = 34, BOTTOM = 20, TOP = 6, HOUR = 3_600_000;
const sleptOf = (night: Night) => night.asleep ?? night.inBed ?? 0;

/** One bar a day, with a gap where nothing was recorded. Pointing at a bar, or the arrow keys, pick that night. */
export function NightChart({ nights, days, end, picked, onPick }: {
  nights: readonly Night[]; days: number; /** When the last day shown began. */ end: number; picked: Night; onPick: (night: Night) => void;
}) {
  const slots = Array.from({ length: days }, (_, i) => { const day = new Date(end); day.setDate(day.getDate() - (days - 1 - i)); return day.getTime(); });
  const shown = slots.flatMap((at, slot) => { const night = nights.find(item => item.at === at); return night ? [{ night, slot }] : []; });
  const most = Math.max(8, ...shown.map(({ night }) => Math.ceil(sleptOf(night) / HOUR))), top = Math.ceil(most / 4) * 4;
  const wide = (WIDTH - LEFT) / days, y = (hours: number) => TOP + (1 - hours / top) * (HEIGHT - TOP - BOTTOM), x = (slot: number) => LEFT + (slot + .5) * wide;
  const at = shown.findIndex(({ night }) => night.at === picked.at);
  function point(event: PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect(), where = (event.clientX - box.left) / box.width * WIDTH;
    onPick(shown.reduce((best, item) => Math.abs(x(item.slot) - where) < Math.abs(x(best.slot) - where) ? item : best).night);
  }
  function step(event: KeyboardEvent) {
    const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (!by) return;
    event.preventDefault();
    onPick(shown[Math.max(0, Math.min(shown.length - 1, at + by))].night);
  }
  return <div className="home-chart health-nights">
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" tabIndex={0} aria-label={`Sleep over ${days} nights, ${shortDate(picked.at)}: ${lengthText(sleptOf(picked))}`} onPointerDown={point} onKeyDown={step}>
      {[0, top / 2, top].map(hours => <g key={hours}><line className="home-chart-grid" x1={LEFT} x2={WIDTH} y1={y(hours)} y2={y(hours)} /><text x="0" y={y(hours) + 4}>{hours} h</text></g>)}
      {shown.map(({ night, slot }) => <rect key={night.at} x={x(slot) - wide * .32} width={wide * .64} rx="3" y={y(sleptOf(night) / HOUR)} height={Math.max(1, y(0) - y(sleptOf(night) / HOUR))}
        data-picked={night.at === picked.at || undefined} data-bed={night.asleep === undefined || undefined} />)}
      <text x={LEFT} y={HEIGHT - 3}>{shortDate(slots[0])}</text><text x={WIDTH} y={HEIGHT - 3} textAnchor="end">{shortDate(slots[days - 1])}</text>
    </svg>
    <table className="sr-only"><caption>Sleep</caption><thead><tr><th scope="col">Night ending</th><th scope="col">Time</th></tr></thead>
      <tbody>{shown.map(({ night }) => <tr key={night.at}><td>{shortDate(night.at)}</td><td>{lengthText(sleptOf(night))}{night.asleep === undefined ? ' in bed' : ''}</td></tr>)}</tbody></table>
  </div>;
}
