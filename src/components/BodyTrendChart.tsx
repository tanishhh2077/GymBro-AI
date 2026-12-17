import { useId, useMemo, useState } from 'react';
import { bodyTrend } from '@/core/bodyLog';
import { PROGRESS_PERIODS, progressRangeStart, type ProgressPeriod } from '@/core/progressRange';
import type { BodyEntry, BodyTrendKey, LengthUnit } from '@/types/body';
import type { WeightUnit } from '@/types/workout';
import { BODY_MEASUREMENT_NAMES } from '@/core/workouts';
import { countOf } from './trainingDetailText';

const BODY_TREND_LABELS: Record<BodyTrendKey, string> = {
  weight: 'Body weight',
  neck: 'Neck',
  chest: 'Chest',
  waist: 'Waist',
  hips: 'Hips',
  leftArm: 'Left arm',
  rightArm: 'Right arm',
  leftThigh: 'Left thigh',
  rightThigh: 'Right thigh',
};

const ALL_BODY_TREND_KEYS: readonly BodyTrendKey[] = [
  'weight',
  ...BODY_MEASUREMENT_NAMES,
];

/** Fewest decimals that write `value` back exactly, so a label never rounds a logged number. */
function decimalsOf(value: number): number {
  for (let digits = 0; digits < 19; digits++) if (Number(value.toFixed(digits)) === value) return digits;
  return 19;
}

/** Digits in the shortest text that reads back as `value` ("80.25" has 4); a double never needs more than 17. */
function significantDigits(value: number): number {
  return value.toExponential().split('e')[0].replace(/\D/g, '').length;
}

/** `value` with every logged digit in the reader's number format, as the axis writes it ("1,000", "0.0000000001"). */
function exactNumber(value: number): string {
  return new Intl.NumberFormat(undefined, { maximumSignificantDigits: significantDigits(value) }).format(value);
}

/**
 * The value axis runs from the lowest to the highest logged value. A flat series (one entry, or all
 * entries equal) has no span to scale, so it sits on the middle line under its one value; padding
 * a range around it would label values nobody logged.
 */
function valueScale(values: readonly number[]) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const decimals = Math.max(decimalsOf(min), decimalsOf(max));
  const exact = new Intl.NumberFormat(undefined, { maximumFractionDigits: decimals });
  if (min === max) return { min, max, format: exact.format, y: () => 50, ticks: [{ position: 50, label: exact.format(min) }] };
  // The midpoint of two values with d decimals has at most d + 1, so all three labels differ.
  const middle = new Intl.NumberFormat(undefined, { maximumFractionDigits: decimals + 1 });
  return {
    min,
    max,
    format: exact.format,
    y: (value: number) => 96 - 92 * ((value - min) / (max - min)),
    ticks: [
      { position: 4, label: exact.format(max) },
      { position: 50, label: middle.format((max + min) / 2) },
      { position: 96, label: exact.format(min) },
    ],
  };
}

export interface BodyTrendChartProps {
  readonly entries: readonly BodyEntry[];
  readonly initialKey?: BodyTrendKey;
  readonly initialPeriod?: ProgressPeriod;
}

export function BodyTrendChart({
  entries,
  initialKey = 'weight',
  initialPeriod = 'all',
}: BodyTrendChartProps) {
  const id = useId();
  const [key, setKey] = useState<BodyTrendKey>(initialKey);
  const [{ period, now }, setRange] = useState(() => ({ period: initialPeriod, now: Date.now() }));
  const [chosenUnit, setChosenUnit] = useState<WeightUnit | LengthUnit | undefined>(undefined);

  const start = useMemo(() => progressRangeStart(period, now), [period, now]);

  const trend = useMemo(() => {
    const chosen = bodyTrend(entries, key, { start }, chosenUnit);
    // A shorter period can leave no entry in the chosen unit; the unit buttons need two units in range, so
    // keeping it would show an empty chart with no way back. The choice still applies when it has entries.
    return chosenUnit === undefined || chosen.units.includes(chosenUnit) ? chosen : bodyTrend(entries, key, { start });
  }, [entries, key, start, chosenUnit]);

  const label = BODY_TREND_LABELS[key] ?? key;
  const unit = trend.unit;

  function handleKeyChange(nextKey: BodyTrendKey) {
    setKey(nextKey);
    setChosenUnit(undefined);
  }

  function handlePeriodChange(nextPeriod: ProgressPeriod) {
    setRange({ period: nextPeriod, now: Date.now() });
  }

  const hasPoints = trend.points.length > 0;
  const single = trend.points.length === 1;
  const scale = hasPoints ? valueScale(trend.points.map(p => p.value)) : null;

  const coordinates = scale ? trend.points.map((p, index) => ({
    x: single ? 50 : 4 + 92 * (index / (trend.points.length - 1)),
    y: scale.y(p.value),
  })) : [];

  const pointsString = coordinates.map(c => `${c.x.toFixed(3)},${c.y.toFixed(3)}`).join(' ');
  const firstPoint = coordinates[0];

  const summary = !scale ? '' : single
    ? `1 entry of ${scale.format(scale.min)} ${unit}.`
    : `${trend.points.length} entries in date order, ${scale.min === scale.max
      ? `all ${scale.format(scale.min)} ${unit}`
      : `from ${scale.format(scale.min)} to ${scale.format(scale.max)} ${unit}`}.`;

  return (
    <section aria-labelledby={`${id}-heading`} className="min-w-0 space-y-4 border-y border-white/10 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`${id}-heading`} className="text-xl font-semibold text-white">
          {label} trend
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={`${id}-key`} className="sr-only">
            Select body measurement to chart
          </label>
          <select
            id={`${id}-key`}
            value={key}
            onChange={e => handleKeyChange(e.target.value as BodyTrendKey)}
            className="rounded-lg border border-white/15 bg-ink-900 px-2 py-1 text-sm text-white"
          >
            {ALL_BODY_TREND_KEYS.map(k => (
              <option key={k} value={k}>
                {BODY_TREND_LABELS[k]}
              </option>
            ))}
          </select>

          <label htmlFor={`${id}-period`} className="sr-only">
            Select time period
          </label>
          <select
            id={`${id}-period`}
            value={period}
            onChange={e => handlePeriodChange(e.target.value as ProgressPeriod)}
            className="rounded-lg border border-white/15 bg-ink-900 px-2 py-1 text-sm text-white"
          >
            {PROGRESS_PERIODS.map(p => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {trend.units.length > 1 && (
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <span>Unit:</span>
          {trend.units.map(u => (
            <button
              key={u}
              type="button"
              onClick={() => setChosenUnit(u)}
              className={`rounded px-2 py-0.5 font-medium transition-colors ${
                unit === u
                  ? 'bg-accent text-on-accent'
                  : 'bg-white/10 text-slate-300 hover:bg-white/20'
              }`}
              aria-pressed={unit === u}
            >
              {u}
            </button>
          ))}
        </div>
      )}

      {!scale ? (
        <p className="text-sm text-slate-400">
          No {label.toLowerCase()} entries {period === 'all' ? 'yet' : 'in this period'}.
        </p>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-slate-400">
            {single ? `${label} (${unit}), 1 entry.` : `${label} (${unit}) across ${countOf(trend.points.length, 'entry', 'entries')}, oldest to newest.`}
          </p>

          <div className="flex items-start gap-3">
            <div
              aria-hidden="true"
              className="relative h-44 min-w-[3.5rem] shrink-0 text-right text-xs tabular-nums text-slate-400"
            >
              {/* Exact ticks can be long ("987.654321"), so invisible in-flow copies give the column its widest label's width. */}
              <div className="invisible h-0 overflow-hidden leading-tight">
                {scale.ticks.map(tick => (
                  <span key={tick.position} className="block whitespace-nowrap">{tick.label}</span>
                ))}
              </div>
              {scale.ticks.map(tick => (
                <span
                  key={tick.position}
                  className="absolute right-0 -translate-y-1/2 whitespace-nowrap leading-tight"
                  style={{ top: `${tick.position}%` }}
                >
                  {tick.label}
                </span>
              ))}
            </div>

            <div className="min-w-0 flex-1">
              <svg
                role="img"
                aria-labelledby={`${id}-title`}
                aria-describedby={`${id}-desc`}
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="block h-44 w-full"
              >
                <title id={`${id}-title`}>
                  {label} trend ({unit})
                </title>
                <desc id={`${id}-desc`}>
                  {summary} Exact values appear in the table below.
                </desc>
                {scale.ticks.map(tick => (
                  <line
                    key={tick.position}
                    x1={4}
                    x2={96}
                    y1={tick.position}
                    y2={tick.position}
                    stroke="currentColor"
                    vectorEffect="non-scaling-stroke"
                    className="text-white/10"
                  />
                ))}
                {single ? (
                  <path
                    d={`M ${firstPoint.x} ${firstPoint.y} l 0.001 0`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={6}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    className="text-accent"
                  />
                ) : (
                  <polyline
                    points={pointsString}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    className="text-accent"
                  />
                )}
              </svg>

              <div
                aria-hidden="true"
                className={`mt-2 flex gap-3 px-[4%] text-xs text-slate-400 ${
                  single ? 'justify-center' : 'justify-between'
                }`}
              >
                <span>{new Date(trend.points[0].date).toLocaleDateString()}</span>
                {!single && (
                  <span>
                    {new Date(trend.points[trend.points.length - 1].date).toLocaleDateString()}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="sr-only">
            <table>
              <caption>{label} trend values</caption>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Value ({unit})</th>
                </tr>
              </thead>
              <tbody>
                {trend.points.map(pt => (
                  <tr key={pt.id}>
                    <td>{new Date(pt.date).toLocaleDateString()}</td>
                    <td>
                      {exactNumber(pt.value)} {unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {trend.excluded.length > 0 && (
        <p className="text-xs text-slate-400">
          {trend.excluded.length} {trend.excluded.length === 1 ? 'entry' : 'entries'} excluded (different unit)
        </p>
      )}
    </section>
  );
}
