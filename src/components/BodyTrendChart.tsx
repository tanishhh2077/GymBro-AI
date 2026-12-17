import { useId, useMemo, useState } from 'react';
import { bodyTrend } from '@/core/bodyLog';
import { PROGRESS_PERIODS, progressRangeStart, type ProgressPeriod } from '@/core/progressRange';
import type { BodyEntry, BodyTrendKey, LengthUnit } from '@/types/body';
import type { WeightUnit } from '@/types/workout';
import { MOST_PLAIN_DECIMALS } from '@/core/weightDisplay';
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

/** Digits in the shortest text that reads back as `value` ("80.25" has 4); a double never needs more than 17. */
function significantDigits(value: number): number {
  return value.toExponential().split('e')[0].replace(/\D/g, '').length;
}

/** Decimals in the shortest text that reads back as `value` (0 for "80", 10 for "0.0000000001"). */
function decimalsOf(value: number): number {
  return Math.max(0, significantDigits(value) - 1 - Number(value.toExponential().split('e')[1]));
}

/**
 * `value` rounded to `digits` significant digits in the reader's number format. Counted as significant digits rather
 * than decimals: engines older than ES2023, which iOS 15 may run, reject more than 20 decimals. A value that needs
 * more than MOST_PLAIN_DECIMALS keeps scientific notation ("1E-25"), as the entry list writes it, because its zeros
 * alone would push the plot off a phone screen.
 */
function formatDigits(value: number, digits: number, decimals: number): string {
  return new Intl.NumberFormat(undefined, {
    maximumSignificantDigits: digits,
    ...(decimals > MOST_PLAIN_DECIMALS ? { notation: 'scientific' as const } : {}),
  }).format(value);
}

/** `value` with every logged digit ("1,000", "0.0000000001"), so a label never rounds a logged number. */
function exactNumber(value: number): string {
  return formatDigits(value, significantDigits(value), decimalsOf(value));
}

/**
 * The midpoint of two values with at most d decimals has at most d + 1, so its label differs from both ends. A double
 * holds no more than 17 significant digits, so a longer label would only add floating-point noise.
 */
function middleNumber(min: number, max: number): string {
  const middle = (max + min) / 2;
  const exponent = Number(middle.toExponential().split('e')[1]);
  const digits = Math.min(17, exponent + 1 + Math.max(decimalsOf(min), decimalsOf(max)) + 1);
  return formatDigits(middle, digits, digits - 1 - exponent);
}

/**
 * The value axis runs from the lowest to the highest logged value. A flat series (one entry, or all
 * entries equal) has no span to scale, so it sits on the middle line under its one value; padding
 * a range around it would label values nobody logged.
 */
function valueScale(values: readonly number[]) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) return { min, max, y: () => 50, ticks: [{ position: 50, label: exactNumber(min) }] };
  return {
    min,
    max,
    y: (value: number) => 96 - 92 * ((value - min) / (max - min)),
    ticks: [
      { position: 4, label: exactNumber(max) },
      { position: 50, label: middleNumber(min, max) },
      { position: 96, label: exactNumber(min) },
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
    ? `1 entry of ${exactNumber(scale.min)} ${unit}.`
    : `${trend.points.length} entries in date order, ${scale.min === scale.max
      ? `all ${exactNumber(scale.min)} ${unit}`
      : `from ${exactNumber(scale.min)} to ${exactNumber(scale.max)} ${unit}`}.`;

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
                className={`mt-2 flex flex-wrap gap-x-3 px-[4%] text-xs text-slate-400 ${
                  single ? 'justify-center' : 'justify-between'
                }`}
              >
                <span>{new Date(trend.points[0].date).toLocaleDateString()}</span>
                {/* A wide value axis can leave the plot narrower than both dates; wrapped, the newest stays on the right. */}
                {!single && (
                  <span className="ml-auto">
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
