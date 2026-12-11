// Step 4, Training log (/log): 12 weeks of load against each week's cap,
// fitness and fatigue, and the training flags code found in the numbers (load
// spike, heart-rate drift, fast start, plateau, missed recovery).

import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import { useQuery } from '@tanstack/react-query'
import { Suspense, lazy } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { Activity, TrainingCheck, TrainingLog } from '../api/types'
import { EmptyState, LoadError, Loading, PageHeader, Panel, Pill, SportDot, StatTile, StepFooter } from '../components/ui'
import { formatDate, formatDistance, formatDuration, formatNumber, formatShortDate, sportLabel } from '../lib/format'
import { flagKindLabel } from '../lib/labels'
import { addDays, today } from '../lib/week'

const WeeklyLoadChart = lazy(() =>
  import('../components/charts/TrainingCharts').then((m) => ({ default: m.WeeklyLoadChart })),
)
const FitnessChart = lazy(() =>
  import('../components/charts/TrainingCharts').then((m) => ({ default: m.FitnessChart })),
)

const CHECK_TONE = { flagged: 'warning', clear: 'good', not_enough_data: 'neutral' } as const
const CHECK_TEXT = { flagged: 'Flagged', clear: 'Clear', not_enough_data: 'Not enough data' }

function ChecksPanel({ checks }: { checks: TrainingCheck[] }) {
  return (
    <Panel title="This week's checks" aside="computed in code">
      <ul className="flex flex-col gap-2.5">
        {checks.map((c) => (
          <li key={c.kind} className="flex items-start gap-3">
            <span className="w-[7.5rem] shrink-0">
              <Pill tone={CHECK_TONE[c.status]}>{CHECK_TEXT[c.status]}</Pill>
            </span>
            <span className="text-sm">
              <span className="font-semibold">{flagKindLabel(c.kind)}</span>
              <span className="block text-ink-2">{c.message}</span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function FlagsPanel({ log }: { log: TrainingLog }) {
  const flags = [...log.flags].reverse() // newest first
  return (
    <Panel title="Training flags" aside={`${flags.length} in 12 weeks`}>
      {flags.length === 0 ? (
        <p className="text-ink-2">No flags: no load spike, drift, fast start, plateau or missed recovery found.</p>
      ) : (
        <ul className="flex max-h-[420px] flex-col divide-y divide-hairline overflow-y-auto pr-1">
          {flags.map((f, i) => (
            <li key={`${f.kind}-${f.day ?? f.week_start}-${i}`} className="py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={f.kind === 'load_spike' || f.kind === 'missed_recovery' ? 'critical' : 'warning'}>
                  {flagKindLabel(f.kind)}
                </Pill>
                <span className="text-xs text-ink-3">
                  {f.day ? formatDate(f.day) : `Week of ${formatShortDate(f.week_start)}`}
                  {f.sport && ` · ${sportLabel(f.sport)}`}
                </span>
              </div>
              <p className="mt-1 text-sm">{f.message}</p>
              {f.activity_id !== null && (
                <Link to={`/activities/${f.activity_id}`} className="text-sm font-semibold text-accent">
                  Open the activity →
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function RecentPanel() {
  const recent = useQuery({
    queryKey: [...keys.activities, 'recent', 6],
    queryFn: () => api<Activity[]>('/activities?limit=6'),
  })
  return (
    <Panel title="Recent activities" aside={<Link to="/activities" className="text-accent">All</Link>}>
      {recent.isPending ? (
        <Loading />
      ) : recent.isError ? (
        <LoadError error={recent.error} />
      ) : (
        <ul className="divide-y divide-hairline">
          {recent.data.map((a) => (
            <li key={a.id}>
              <Link to={`/activities/${a.id}`} className="flex items-center gap-2.5 py-2 hover:bg-plane">
                <SportDot sport={a.sport} />
                <span className="user-text min-w-0 flex-1 truncate text-sm font-medium">{a.name}</span>
                <span className="text-xs text-ink-3">
                  {formatShortDate(a.started_at)} · {formatDistance(a.distance_m, a.sport)} ·{' '}
                  {formatDuration(a.moving_s ?? a.elapsed_s)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

export default function TrainingLogPage() {
  const [params, setParams] = useSearchParams()
  const end = params.get('end') ?? today()
  const log = useQuery({
    queryKey: [...keys.trainingLog, end],
    queryFn: () => api<TrainingLog>(`/training-log?end=${encodeURIComponent(end)}`),
  })
  const setEnd = (day: string) => {
    if (!day) return
    setParams(day === today() ? {} : { end: day }, { replace: true })
  }

  const header = (
    <PageHeader
      eyebrow="Step 4 · Check progress"
      title="Training log"
      subtitle="Twelve weeks of training load, fitness and fatigue, and the patterns code found in them."
      actions={
        <div className="flex items-center gap-2">
          <Button size="small" onClick={() => setEnd(addDays(end, -28))}>← 4 weeks</Button>
          <TextField
            type="date"
            label="Up to"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today() } }}
          />
          <Button size="small" onClick={() => setEnd(addDays(end, 28) > today() ? today() : addDays(end, 28))} disabled={end >= today()}>
            4 weeks →
          </Button>
        </div>
      }
    />
  )

  if (log.isPending) return <>{header}<Loading /></>
  if (log.isError) return <>{header}<LoadError error={log.error} onRetry={() => void log.refetch()} /></>

  const data = log.data
  const hasData = data.weeks.some((w) => w.activity_count > 0) || data.days.some((d) => d.fitness !== null)
  const latest = [...data.days].reverse().find((d) => d.fitness !== null)
  const thisWeek = data.weeks[data.weeks.length - 1]

  return (
    <>
      {header}
      {!hasData ? (
        <EmptyState
          title="Nothing to show in these 12 weeks"
          action={<Button component={Link} to="/import" variant="contained">Import activities</Button>}
        >
          Import your activity files or load a sample athlete. The sample athletes trained from
          Sep 7 to Nov 29, 2026; pick an end date in that range to see all of it.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-5">
          <section className="panel grid grid-cols-2 gap-y-4 sm:grid-cols-4 lg:divide-x lg:divide-hairline [&>*]:lg:pl-4">
            <StatTile label="Fitness" value={formatNumber(latest?.fitness, 1)} hint="42-day average load" />
            <StatTile label="Fatigue" value={formatNumber(latest?.fatigue, 1)} hint="7-day average load" />
            <StatTile label="Form" value={formatNumber(latest?.form, 1)} hint="fitness − fatigue; negative is tired" />
            <StatTile
              label="This week"
              value={formatNumber(thisWeek?.load)}
              hint={thisWeek && thisWeek.cap !== null ? `cap ${formatNumber(thisWeek.cap)}` : 'no cap yet (no full week of history)'}
            />
          </section>
          <div className="grid gap-5 xl:grid-cols-2">
            <Panel title="Weekly load" aside="red = over the cap (load spike)">
              <Suspense fallback={<Loading />}>
                <WeeklyLoadChart weeks={data.weeks} />
              </Suspense>
            </Panel>
            <Panel title="Fitness, fatigue and form">
              <Suspense fallback={<Loading />}>
                <FitnessChart days={data.days} />
              </Suspense>
            </Panel>
          </div>
          <div className="grid gap-5 xl:grid-cols-[1fr_1.2fr]">
            <div className="flex flex-col gap-5">
              <ChecksPanel checks={data.checks} />
              <Panel title={`Next week (from ${formatShortDate(data.next_week.week_start)})`}>
                <p className="text-sm text-ink-2">
                  {data.next_week.cap !== null ? (
                    <>
                      Safe load cap: <strong className="text-ink">{formatNumber(data.next_week.cap)}</strong>,{' '}
                      {data.next_week.weeks_used >= 4
                        ? '110% of the average of the last 4 full weeks.'
                        : data.next_week.weeks_used === 1
                          ? 'the load of the one full week so far, with no increase until there are 4.'
                          : `the average of the last ${data.next_week.weeks_used} full weeks, with no increase until there are 4.`}
                    </>
                  ) : (
                    'No cap yet: there is no full week of history.'
                  )}{' '}
                  {data.next_week.planned_load !== null
                    ? `Planned so far: ${formatNumber(data.next_week.planned_load)}.`
                    : 'No plan for it yet.'}
                </p>
                <Button component={Link} to="/plan" variant="outlined" size="small" sx={{ mt: 1.5 }}>
                  Open the weekly plan
                </Button>
              </Panel>
              {data.review && (
                <Panel title="Weekly review from the coach" aside={formatDate(data.review.created_at)}>
                  <p className="user-text text-sm">{data.review.content}</p>
                </Panel>
              )}
              <RecentPanel />
            </div>
            <FlagsPanel log={data} />
          </div>
        </div>
      )}
      <StepFooter step={4} />
    </>
  )
}
