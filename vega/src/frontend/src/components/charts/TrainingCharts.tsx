// The training log's two charts: weekly load against each week's cap, and
// fitness, fatigue and form per day. The values are the backend's (Banister
// TRIMP load; fitness and fatigue as 42- and 7-day averages).

import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Day, Week } from '../../api/types'
import { formatShortDate } from '../../lib/format'
import { colors } from '../../theme'

const tick = { fontSize: 12, fill: colors.ink3 }

export function WeeklyLoadChart({ weeks }: { weeks: Week[] }) {
  const data = weeks.map((w) => ({
    week: formatShortDate(w.week_start),
    load: Math.round(w.load),
    cap: w.cap === null ? null : Math.round(w.cap),
    spike: w.load_spike === true,
  }))
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
          <CartesianGrid stroke={colors.grid} vertical={false} />
          <XAxis dataKey="week" tick={tick} interval="preserveStartEnd" />
          <YAxis tick={tick} />
          <Tooltip
            formatter={(value, name) => [value === null ? '–' : value, name]}
            labelFormatter={(label) => `Week of ${label}`}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="load" name="Weekly load" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.week} fill={d.spike ? colors.critical : colors.series1} />
            ))}
          </Bar>
          <Line
            dataKey="cap"
            name="Cap (from the weeks before)"
            type="stepAfter"
            stroke={colors.series2}
            strokeDasharray="5 3"
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

export function FitnessChart({ days }: { days: Day[] }) {
  const data = days
    .filter((d) => d.fitness !== null || d.fatigue !== null)
    .map((d) => ({ day: formatShortDate(d.date), fitness: d.fitness, fatigue: d.fatigue, form: d.form }))
  if (data.length === 0) return <p className="text-ink-3">No training history in these 12 weeks.</p>
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
          <CartesianGrid stroke={colors.grid} vertical={false} />
          <XAxis dataKey="day" tick={tick} interval="preserveStartEnd" minTickGap={30} />
          <YAxis tick={tick} />
          <Tooltip />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <ReferenceLine y={0} stroke={colors.ink3} />
          <Line dataKey="fitness" name="Fitness (42-day)" stroke={colors.series1} dot={false} strokeWidth={2} isAnimationActive={false} />
          <Line dataKey="fatigue" name="Fatigue (7-day)" stroke={colors.series2} dot={false} strokeWidth={2} isAnimationActive={false} />
          <Line dataKey="form" name="Form (fitness − fatigue)" stroke={colors.good} dot={false} strokeWidth={1.5} strokeDasharray="4 3" isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
