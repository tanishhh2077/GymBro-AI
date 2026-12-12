// Heart rate and pace (or speed) over the activity, from the downsampled
// stream (at most 1,000 points). Pace is smoothed over a few samples so GPS
// noise doesn't hide the trend; the numbers in the tiles and splits are the
// exact ones computed by the backend.

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatClock } from '../../lib/format'
import { colors } from '../../theme'

type Point = { x: number; hr: number | null; pace: number | null }

/**
 * Speed in m/s for each sample: the file's own speed channel when it has one,
 * else distance over time across a few samples either side (GPX and TCX files
 * often record only positions and distance).
 */
function speedOf(samples: Record<string, (number | null)[]>): (number | null)[] {
  if (samples.speed?.some((v) => v !== null)) return samples.speed
  const d = samples.distance ?? []
  const t = samples.t ?? []
  return d.map((_, i) => {
    const a = Math.max(0, i - 3)
    const b = Math.min(d.length - 1, i + 3)
    const dd = (d[b] ?? NaN) - (d[a] ?? NaN)
    const dt = (t[b] ?? NaN) - (t[a] ?? NaN)
    return Number.isFinite(dd) && Number.isFinite(dt) && dt > 0 ? dd / dt : null
  })
}

function smooth(values: (number | null)[], window = 5): (number | null)[] {
  return values.map((_, i) => {
    let sum = 0
    let n = 0
    for (let j = Math.max(0, i - window); j <= Math.min(values.length - 1, i + window); j++) {
      const v = values[j]
      if (v !== null && Number.isFinite(v)) {
        sum += v
        n++
      }
    }
    return n > 0 ? sum / n : null
  })
}

export default function StreamChart({
  samples,
  sport,
}: {
  samples: Record<string, (number | null)[]>
  sport: string
}) {
  const distance = samples.distance ?? []
  const time = samples.t ?? []
  const byDistance = distance.some((d) => d !== null && d > 0)
  const xs = byDistance ? distance : time
  const speed = smooth(speedOf(samples))
  const isRide = sport === 'ride'
  // Pace in seconds per km (or km/h for rides); stops (under 1 m/s) are left out.
  const paceOf = (v: number | null) => {
    if (v === null || v < 1) return null
    return isRide ? v * 3.6 : 1000 / v
  }
  const points: Point[] = []
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]
    if (x === null) continue
    points.push({
      x: byDistance ? x / 1000 : x / 60,
      hr: samples.hr?.[i] ?? null,
      pace: sport === 'swim' || sport === 'strength' ? null : paceOf(speed[i] ?? null),
    })
  }
  const hasHr = points.some((p) => p.hr !== null)
  const hasPace = points.some((p) => p.pace !== null)
  if (points.length < 2 || (!hasHr && !hasPace)) {
    return <p className="text-ink-3">No heart rate or speed samples in this file.</p>
  }
  const paceLabel = isRide ? 'km/h' : 'min/km'

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <LineChart data={points} margin={{ top: 8, right: 8, bottom: 8, left: 0 }}>
          <CartesianGrid stroke={colors.grid} vertical={false} />
          <XAxis
            dataKey="x"
            type="number"
            domain={['dataMin', 'dataMax']}
            tickFormatter={(v: number) => `${v.toFixed(byDistance ? 0 : 0)}${byDistance ? ' km' : ' min'}`}
            tick={{ fontSize: 12, fill: colors.ink3 }}
          />
          {hasHr && (
            <YAxis yAxisId="hr" domain={['auto', 'auto']} tick={{ fontSize: 12, fill: colors.ink3 }} width={40} />
          )}
          {hasPace && (
            <YAxis
              yAxisId="pace"
              orientation="right"
              reversed={!isRide}
              domain={['auto', 'auto']}
              tickFormatter={(v: number) => (isRide ? v.toFixed(0) : formatClock(v))}
              tick={{ fontSize: 12, fill: colors.ink3 }}
              width={44}
            />
          )}
          <Tooltip
            formatter={(value, name) => {
              const v = typeof value === 'number' ? value : Number(value)
              if (name === 'Heart rate') return [`${Math.round(v)} bpm`, name]
              return [isRide ? `${v.toFixed(1)} km/h` : `${formatClock(v)} /km`, name]
            }}
            labelFormatter={(v) => `${Number(v).toFixed(2)} ${byDistance ? 'km' : 'min'}`}
          />
          {hasHr && (
            <Line yAxisId="hr" dataKey="hr" name="Heart rate" stroke={colors.critical} dot={false} strokeWidth={1.6} isAnimationActive={false} connectNulls />
          )}
          {hasPace && (
            <Line yAxisId="pace" dataKey="pace" name={isRide ? 'Speed' : 'Pace'} stroke={colors.series1} dot={false} strokeWidth={1.6} isAnimationActive={false} connectNulls />
          )}
        </LineChart>
      </ResponsiveContainer>
      <p className="-mt-1 text-xs text-ink-3">
        <span style={{ color: colors.critical }}>■</span> heart rate (bpm, left){hasPace && <> · <span style={{ color: colors.series1 }}>■</span> {isRide ? 'speed' : 'pace'} ({paceLabel}, right{isRide ? '' : ', faster is higher'})</>}
      </p>
    </div>
  )
}
