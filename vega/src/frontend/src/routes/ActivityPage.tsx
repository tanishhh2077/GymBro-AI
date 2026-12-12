// Step 3, Activity detail (/activities/:id): the numbers code computed for one
// workout (tiles, splits, zones, best efforts, the route and the streams), and
// the coach's insight on it with the data it used.

import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined'
import Button from '@mui/material/Button'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Suspense, lazy, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, isApiError } from '../api/client'
import { keys } from '../api/queries'
import type { ActivityDetail, ActivityStream } from '../api/types'
import { BestEfforts, SplitBars, ZoneBars } from '../components/ActivityParts'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { InsightCard } from '../components/InsightCard'
import { EmptyState, LoadError, Loading, PageHeader, Panel, Pill, StatTile, StepFooter } from '../components/ui'
import {
  formatBpm,
  formatDateTime,
  formatDistance,
  formatDuration,
  formatNumber,
  formatPaceOrSpeed,
  paceLabel,
  sportLabel,
} from '../lib/format'
import { routePoints } from '../lib/route'

const RouteMap = lazy(() => import('../components/RouteMap'))
const StreamChart = lazy(() => import('../components/charts/StreamChart'))

function StreamPanels({ id, sport }: { id: number; sport: string }) {
  const stream = useQuery({
    queryKey: keys.stream(id),
    queryFn: () => api<ActivityStream>(`/activities/${id}/stream`),
  })
  if (stream.isPending) return <Panel title="Route"><Loading /></Panel>
  if (stream.isError) return <Panel title="Route"><LoadError error={stream.error} onRetry={() => void stream.refetch()} /></Panel>
  const points = routePoints(stream.data.samples)
  return (
    <>
      <Panel title="Route" aside={points.length > 1 ? `Start and end hidden (${Math.round(stream.data.hidden_end_m)} m)` : undefined}>
        {points.length > 1 ? (
          <Suspense fallback={<Loading label="Loading the map…" />}>
            <RouteMap points={points} />
          </Suspense>
        ) : (
          <p className="text-ink-3">
            No route to show: the file has no GPS (a pool swim or a strength session), or the whole
            activity is within 200 m of its start and end, which stay hidden.
          </p>
        )}
      </Panel>
      <Panel title="Heart rate and pace" aside={`${stream.data.samples.t?.length ?? 0} of ${stream.data.source_points} samples`}>
        <Suspense fallback={<Loading label="Loading the chart…" />}>
          <StreamChart samples={stream.data.samples} sport={sport} />
        </Suspense>
      </Panel>
    </>
  )
}

export default function ActivityPage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [confirm, setConfirm] = useState(false)
  const activity = useQuery({
    queryKey: keys.activity(id),
    queryFn: () => api<ActivityDetail>(`/activities/${id}`),
    enabled: Number.isInteger(id) && id > 0,
  })
  const remove = useMutation({
    mutationFn: () => api<void>(`/activities/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: keys.activity(id) })
      void queryClient.invalidateQueries({ queryKey: keys.activities })
      void queryClient.invalidateQueries({ queryKey: keys.trainingLog })
      navigate('/activities', { replace: true })
    },
  })

  if (!Number.isInteger(id) || id <= 0 || isApiError(activity.error, 404)) {
    return (
      <EmptyState
        title="Activity not found"
        action={<Button component={Link} to="/activities" variant="contained">All activities</Button>}
      >
        It may have been deleted, or it isn't yours.
      </EmptyState>
    )
  }
  if (activity.isPending) return <Loading />
  if (activity.isError) return <LoadError error={activity.error} onRetry={() => void activity.refetch()} />

  const a = activity.data
  const m = a.metrics ?? {}
  const seconds = a.moving_s ?? a.elapsed_s
  const drift = m.hr_drift

  return (
    <>
      <PageHeader
        eyebrow={<>Step 3 · Review a workout · imported from <span className="normal-case">{a.source_filename}</span></>}
        title={<span className="user-text">{a.name}</span>}
        subtitle={`${formatDateTime(a.started_at)} · ${sportLabel(a.sport)}`}
        actions={
          <Button color="error" startIcon={<DeleteOutlineIcon />} onClick={() => setConfirm(true)}>
            Delete
          </Button>
        }
      />

      <section className="panel mb-5 grid grid-cols-2 gap-y-4 divide-hairline sm:grid-cols-3 lg:grid-cols-6 lg:divide-x [&>*]:lg:pl-4">
        <StatTile label="Distance" value={formatDistance(a.distance_m, a.sport)} />
        <StatTile label="Moving time" value={formatDuration(seconds)} hint={a.moving_s ? `Elapsed ${formatDuration(a.elapsed_s)}` : undefined} />
        <StatTile label={paceLabel(a.sport)} value={formatPaceOrSpeed(a.sport, a.distance_m, seconds)} />
        <StatTile label="Average heart rate" value={formatBpm(a.avg_hr)} hint={a.max_hr ? `Max ${formatBpm(a.max_hr)}` : undefined} />
        <StatTile label="Elevation gain" value={a.elevation_gain_m === null ? '–' : `${formatNumber(a.elevation_gain_m)} m`} />
        <StatTile
          label="Training load"
          value={formatNumber(a.training_load)}
          hint={m.load_method === 'heart_rate' ? 'From heart rate (TRIMP)' : m.load_method === 'duration' ? 'From duration (no heart rate)' : undefined}
        />
      </section>

      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <div className="flex min-w-0 flex-col gap-5">
          <InsightCard activityId={a.id} />
          {drift && (
            <Panel title="Heart-rate drift" aside={drift.flagged ? <Pill tone="warning">Over 5%: flagged</Pill> : <Pill tone="good">Normal</Pill>}>
              <p className="text-sm text-ink-2">
                Ground covered per heartbeat fell <strong className="text-ink">{drift.drift_pct.toFixed(1)}%</strong> from
                the first half ({Math.round(drift.first_half_hr)} bpm) to the second half ({Math.round(drift.second_half_hr)} bpm).
                Over 5% on a steady session usually means the pace was too hard to hold, or heat and fuelling.
              </p>
            </Panel>
          )}
          <div className="grid gap-5 lg:grid-cols-2">
            <StreamPanels id={a.id} sport={a.sport} />
          </div>
          <Panel title="Heart-rate zones" aside="minutes">
            <ZoneBars zones={m.hr_zones} />
          </Panel>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Splits" aside="longer bar = faster">
            <SplitBars splits={m.splits ?? []} />
          </Panel>
          <Panel title="Best efforts in this activity">
            <BestEfforts efforts={m.best_efforts} />
          </Panel>
        </div>
      </div>

      <ConfirmDialog
        open={confirm}
        title="Delete this activity?"
        confirmLabel="Delete activity"
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate()}
        onClose={() => {
          setConfirm(false)
          remove.reset()
        }}
      >
        The activity, its samples and its insight are deleted, and your training load, fitness and
        fatigue are recomputed without it.
      </ConfirmDialog>
      <StepFooter step={3} />
    </>
  )
}
