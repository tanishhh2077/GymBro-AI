import { useId, useState } from 'react';
import type { RecordedSet } from '@/types/progress';
import type { WeightUnit } from '@/types/workout';
import { exactNumber, middleNumber } from './axisNumber';
import { weightParts } from './weightText';
import { countOf } from './trainingDetailText';

function tickAlternate(weight: number, unit: WeightUnit, bodyweight: boolean): string {
  // Plain bodyweight zero has no converted text; show an honest zero in the other unit.
  return weightParts(weight, unit, bodyweight).alternate ?? `0 ${unit === 'kg' ? 'lb' : 'kg'}`;
}

export function WorkoutProgressChart({ workouts, unit, bodyweight = false }: {
  workouts: readonly RecordedSet[];
  unit: WeightUnit;
  /** Weights are added load, which is negative for assisted sets. */
  bodyweight?: boolean;
}) {
  const id = useId(), [over, setOver] = useState<number | null>(null);
  if (workouts.length === 0) return null;

  // Assisted bodyweight sets are negative, so the scale extends below zero when needed. Zero (bodyweight or no
  // load) is always on it; the one-unit floor only gives a flat series near zero a span to draw.
  const scaleMinimum = Math.min(0, ...workouts.map(record => record.weight));
  const scaleMaximum = Math.max(scaleMinimum + 1, 0, ...workouts.map(record => record.weight));
  const singleWorkout = workouts.length === 1;
  const coordinates = workouts.map((record, index) => ({
    x: singleWorkout ? 50 : 4 + 92 * index / (workouts.length - 1),
    y: 96 - 92 * (record.weight - scaleMinimum) / (scaleMaximum - scaleMinimum),
  }));
  // A mouse reads any workout's value; the table below has them all for everyone else.
  const pointed = over === null ? undefined : workouts[over], at = over === null ? undefined : coordinates[over];
  const points = coordinates.map(point => `${point.x.toFixed(3)},${point.y.toFixed(3)}`).join(' ');
  const firstPoint = coordinates[0];
  const ticks = [
    { position: 4, value: scaleMaximum },
    { position: 50, value: (scaleMaximum + scaleMinimum) / 2 },
    { position: 96, value: scaleMinimum },
  ];
  const measure = bodyweight ? 'added load' : 'load';
  // Every logged digit, so a tiny assisted load never reads "−0"; the middle tick gets one decimal more than the ends.
  const labels = ticks.map(tick => {
    const size = tick.position === 50 ? middleNumber(scaleMinimum, scaleMaximum, { unsigned: true }) : exactNumber(Math.abs(tick.value));
    return {
      position: tick.position,
      primary: `${bodyweight && tick.value > 0 ? '+' : tick.value < 0 ? '−' : ''}${size}`,
      alternate: tickAlternate(tick.value, unit, bodyweight),
    };
  });

  return <section aria-labelledby={`${id}-heading`} className="border-t border-white/10 pt-5">
    <h3 id={`${id}-heading`} className="font-semibold text-white">Heaviest {measure} per workout</h3>
    <p className="mt-1 text-sm text-slate-400">Each point is one completed workout, evenly spaced in finish order.</p>
    <p className="mb-3 mt-3 text-xs text-slate-400">{bodyweight ? `Added weight (${unit}); negative values are assistance` : `Logged weight (${unit})`}</p>
    <div className="flex items-start gap-3">
      <div aria-hidden="true" className="relative h-44 min-w-[4rem] shrink-0 text-right text-xs tabular-nums text-slate-400">
        {/* Exact ticks can be long ("+4,999.9375"), so invisible in-flow copies give the column its widest label's width. */}
        <div className="invisible h-0 overflow-hidden leading-tight">
          {labels.map(label => [
            <span key={`${label.position}-primary`} className="block whitespace-nowrap">{label.primary}</span>,
            <span key={`${label.position}-alternate`} className="block whitespace-nowrap text-[0.6875rem]">≈ {label.alternate}</span>,
          ])}
        </div>
        {labels.map(label => <span key={label.position} className="absolute right-0 -translate-y-1/2 leading-tight" style={{ top: `${label.position}%` }}>
          <span className="block whitespace-nowrap">{label.primary}</span>
          <span className="block text-[0.6875rem] text-slate-400 whitespace-nowrap">≈ {label.alternate}</span>
        </span>)}
      </div>
      <div className="relative min-w-0 flex-1" onPointerLeave={() => setOver(null)} onPointerMove={event => {
        if (event.pointerType !== 'mouse') return;
        const box = event.currentTarget.getBoundingClientRect(), x = (event.clientX - box.left) / box.width * 100;
        setOver(singleWorkout ? 0 : Math.min(workouts.length - 1, Math.max(0, Math.round((x - 4) / 92 * (workouts.length - 1)))));
      }}>
        {pointed && at && <p aria-hidden="true" className="chart-pointed pointer-events-none absolute -top-9 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink-700 px-3 py-1.5 text-sm text-slate-300" style={{ left: `clamp(7rem, ${at.x}%, calc(100% - 7rem))` }}>
          <b className="font-medium text-white">{weightParts(pointed.weight, unit, bodyweight).text} × {pointed.reps}</b> {new Date(pointed.finishedAt).toLocaleDateString()}</p>}
        {/* index.css draws the shared focus ring only on buttons, links and summaries, so the chart repeats it.
            Chromium's own SVG style rings any focused SVG, even after a tap, so focus alone draws none. */}
        <svg role="img" tabIndex={0} aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
          viewBox="0 0 100 100" preserveAspectRatio="none" className="block h-44 w-full rounded focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
          <title id={`${id}-title`}>Heaviest logged {measure} per completed workout ({unit})</title>
          <desc id={`${id}-description`}>{countOf(workouts.length, 'completed workout')} in finish order. Exact values and source links appear in the workout table.</desc>
          {ticks.map(tick => <line key={tick.position} x1={4} x2={96} y1={tick.position} y2={tick.position}
            stroke="currentColor" vectorEffect="non-scaling-stroke" className="text-white/10" />)}
          {singleWorkout ? <path d={`M ${firstPoint.x} ${firstPoint.y} l 0.001 0`} fill="none" stroke="currentColor"
            strokeWidth={6} strokeLinecap="round" vectorEffect="non-scaling-stroke" className="text-accent" /> :
            <polyline points={points} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinejoin="round"
              strokeLinecap="round" vectorEffect="non-scaling-stroke" className="text-accent" />}
          {at && <><line x1={at.x} x2={at.x} y1={4} y2={96} stroke="currentColor" vectorEffect="non-scaling-stroke" className="text-white/40" />
            <path d={`M ${at.x} ${at.y} l 0.001 0`} fill="none" stroke="currentColor" strokeWidth={11} strokeLinecap="round" vectorEffect="non-scaling-stroke" className="text-accent" /></>}
          {/* As on Home, each workout is a dot, until there are too many to tell apart. The drawing stretches, so a dot is
              a round-capped line of no length, which keeps its shape. */}
          {!singleWorkout && workouts.length <= 24 && <path d={coordinates.map(({ x, y }) => `M ${x.toFixed(3)} ${y.toFixed(3)} l 0.001 0`).join(' ')}
            fill="none" stroke="currentColor" strokeWidth={7} strokeLinecap="round" vectorEffect="non-scaling-stroke" className="text-accent" />}
        </svg>
        <div aria-hidden="true" className={`mt-2 flex gap-3 px-[4%] text-xs text-slate-400 ${singleWorkout ? 'justify-center' : 'justify-between'}`}>
          <span>{new Date(workouts[0].finishedAt).toLocaleDateString()}</span>
          {!singleWorkout && <span>{new Date(workouts[workouts.length - 1].finishedAt).toLocaleDateString()}</span>}
        </div>
      </div>
    </div>
  </section>;
}
