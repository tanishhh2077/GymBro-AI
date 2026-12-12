// Parts of the activity detail screen that show computed metrics: splits,
// heart-rate zones and best efforts. Every number comes from the API.

import type { BestEffort, Split, ZoneTime } from '../api/types'
import { formatDistance, formatDuration, formatSplitPace } from '../lib/format'
import { colors } from '../theme'

/** Splits as bars: a longer bar is a faster split. */
export function SplitBars({ splits }: { splits: Split[] }) {
  if (splits.length === 0) return <p className="text-ink-3">No splits: the file has no distance.</p>
  const speeds = splits.map((s) => (s.pace_s > 0 ? 1 / s.pace_s : 0))
  const max = Math.max(...speeds)
  const min = Math.min(...speeds.filter((v) => v > 0))
  const width = (speed: number) => {
    if (speed <= 0) return 0
    if (max === min) return 100
    return 35 + (65 * (speed - min)) / (max - min) // keep the slowest bar visible
  }
  const unit = splits[0].pace_unit === 's/100m' ? '100 m' : 'km'
  return (
    <div>
      <div className="mb-1 grid grid-cols-[2.5rem_4.5rem_1fr_2.8rem] gap-2 text-xs uppercase tracking-wide text-ink-3">
        <span>{unit}</span>
        <span>Pace</span>
        <span />
        <span className="text-right">BPM</span>
      </div>
      <ol className="flex max-h-[420px] flex-col gap-1 overflow-y-auto pr-1">
        {splits.map((s, i) => (
          <li key={s.index} className="grid grid-cols-[2.5rem_4.5rem_1fr_2.8rem] items-center gap-2 text-sm">
            <span className="text-ink-2">
              {s.index}
              {s.partial && <span title={`Partial: ${formatDistance(s.distance_m)}`}>*</span>}
            </span>
            <span className="font-medium">{formatSplitPace(s.pace_s, s.pace_unit).split(' ')[0]}</span>
            <span className="h-2.5 rounded-full bg-[#f0f2f5]">
              <span
                className="block h-2.5 rounded-full"
                style={{ width: `${width(speeds[i])}%`, background: s.partial ? colors.zones[0] : colors.series1 }}
              />
            </span>
            <span className="text-right text-ink-2">{s.avg_hr ?? '–'}</span>
          </li>
        ))}
      </ol>
      {splits.some((s) => s.partial) && <p className="mt-2 text-xs text-ink-3">* a shorter last split.</p>}
    </div>
  )
}

export function ZoneBars({ zones }: { zones: ZoneTime[] | null | undefined }) {
  if (!zones || zones.length === 0) {
    return (
      <p className="text-ink-3">
        No zones: the file has no heart rate, or Vega doesn't know your max heart rate (set it, or
        your birth year, in Settings).
      </p>
    )
  }
  const total = zones.reduce((sum, z) => sum + z.seconds, 0)
  const max = Math.max(...zones.map((z) => z.seconds), 1)
  return (
    <div className="flex flex-col gap-2">
      {zones.map((z) => (
        <div key={z.zone} className="grid grid-cols-[7.5rem_1fr_3.5rem] items-center gap-3 text-sm">
          <span title={`${z.low_pct}%${z.high_pct ? `–${z.high_pct}%` : '+'} of max heart rate`}>
            Z{z.zone} {z.name}
          </span>
          <span className="h-3 rounded bg-[#f0f2f5]">
            <span
              className="block h-3 rounded"
              style={{ width: `${(z.seconds / max) * 100}%`, background: colors.zones[z.zone - 1] ?? colors.series1 }}
            />
          </span>
          <span className="text-right text-ink-2">{Math.round(z.seconds / 60)} min</span>
        </div>
      ))}
      <p className="mt-1 text-xs text-ink-3">
        Minutes in each zone, by percent of max heart rate. Total {formatDuration(total)}.
      </p>
    </div>
  )
}

const EFFORT_NAMES: Record<number, string> = { 1000: 'Fastest 1 km', 5000: 'Fastest 5 km', 10000: 'Fastest 10 km' }

export function BestEfforts({ efforts }: { efforts: BestEffort[] | undefined }) {
  if (!efforts || efforts.length === 0) {
    return <p className="text-ink-3">No best efforts: this activity is shorter than 1 km or has no distance.</p>
  }
  return (
    <ul className="flex flex-col gap-2">
      {efforts.map((e) => (
        <li key={e.distance_m} className="flex items-center gap-3">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-warning-wash text-xs font-bold text-warning-text">
            ★
          </span>
          <span className="flex-1">{EFFORT_NAMES[e.distance_m] ?? `Fastest ${formatDistance(e.distance_m)}`}</span>
          <span className="font-semibold">{formatDuration(e.elapsed_s)}</span>
        </li>
      ))}
    </ul>
  )
}
