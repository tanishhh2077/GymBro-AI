// Step 5, Weekly plan (/plan): next week's workouts for the main goal. The
// coach writes them as structured JSON; code computes each workout's load and
// checks the week against the safety rules before saving it, or builds the
// week by rules when the coach is offline or fails the checks. The athlete
// stays in control: Done, Skip and Move on any workout, and "Not right".

import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Menu from '@mui/material/Menu'
import MenuItem from '@mui/material/MenuItem'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { ApiError, api, errorText, isApiError, isMissingEndpoint } from '../api/client'
import { keys } from '../api/queries'
import type { Goal, Plan, PlanCheck, PlannedWorkout } from '../api/types'
import { FeedbackButtons } from '../components/FeedbackButtons'
import { EmptyState, LoadError, Loading, PageHeader, Pill, SportDot, StepFooter } from '../components/ui'
import { fallbackReasonText } from '../lib/coachErrors'
import { formatDate, formatMinutes, formatNumber, parseDay, sportLabel } from '../lib/format'
import { checkLabel } from '../lib/labels'
import { today, weekDays } from '../lib/week'

const INTENSITY_TONE = { rest: 'neutral', easy: 'good', moderate: 'accent', hard: 'critical' } as const

function dayHeading(day: string): string {
  const date = parseDay(day)
  const label = date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  return day === today() ? `${label} · today` : label
}

function ChecksGrid({ checks }: { checks: PlanCheck[] }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {checks.map((c) => (
        <li
          key={c.name}
          className={`flex gap-2.5 rounded-lg p-2.5 ${c.passed ? 'bg-good-wash' : 'bg-critical-wash'}`}
        >
          <span
            aria-hidden
            className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-bold text-white ${
              c.passed ? 'bg-good' : 'bg-critical'
            }`}
          >
            {c.passed ? '✓' : '!'}
          </span>
          <span className="text-sm">
            <span className={`font-semibold ${c.passed ? 'text-good-text' : 'text-critical-text'}`}>
              {checkLabel(c.name)}
            </span>
            <span className="block text-ink-2">{c.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

type Change = { status?: PlannedWorkout['status']; date?: string; confirm?: boolean }

/** The failed checks a change would cause, from a 409 or 422 answer of PATCH /planned-workouts. */
function warningsOf(error: unknown): PlanCheck[] {
  if (!(error instanceof ApiError) || (error.status !== 409 && error.status !== 422)) return []
  const warnings = error.body?.warnings
  return Array.isArray(warnings) ? (warnings as PlanCheck[]) : []
}

function WorkoutCard({ workout, week, onChanged }: { workout: PlannedWorkout; week: string[]; onChanged: (plan: Plan) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [pending, setPending] = useState<Change | null>(null)
  const change = useMutation({
    mutationFn: (body: Change) =>
      api<Plan>(`/planned-workouts/${workout.id}`, { method: 'PATCH', json: body }),
    onSuccess: (plan) => {
      setPending(null)
      onChanged(plan)
    },
  })
  const send = (body: Change) => {
    setPending(body)
    change.mutate(body)
  }
  const warnings = warningsOf(change.error)
  const rest = workout.intensity === 'rest'
  const faded = workout.status === 'skipped'

  return (
    <article
      className={`flex min-h-[290px] flex-col gap-2 rounded-[10px] border bg-white p-3 ${
        workout.date === today() ? 'border-accent ring-1 ring-accent' : 'border-hairline'
      } ${faded ? 'opacity-60' : ''}`}
    >
      <p className="eyebrow">{dayHeading(workout.date)}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f0f2f5] px-2 py-0.5 text-xs font-semibold text-ink-2">
          <SportDot sport={workout.sport} /> {rest ? 'Rest' : sportLabel(workout.sport)}
        </span>
        {!rest && <Pill tone={INTENSITY_TONE[workout.intensity]}>{workout.intensity}</Pill>}
        {workout.status === 'done' && <Pill tone="good">Done</Pill>}
        {workout.status === 'skipped' && <Pill tone="critical">Skipped</Pill>}
        {workout.moved_from && <Pill tone="accent">Moved from {parseDay(workout.moved_from).toLocaleDateString('en-US', { weekday: 'short' })}</Pill>}
      </div>
      <h3 className="user-text font-semibold leading-snug">{workout.title}</h3>
      {workout.details && <p className="user-text text-sm text-ink-2">{workout.details}</p>}
      {!rest && (
        <p className="text-xs text-ink-3">
          {formatMinutes(workout.duration_min)} · load {formatNumber(workout.planned_load)}
        </p>
      )}
      {workout.reason && (
        <p className="user-text mt-auto rounded-md bg-plane p-2 text-xs text-ink-2">
          <span className="font-semibold text-ink">Why: </span>
          {workout.reason}
        </p>
      )}
      {!rest && (
        <div className={`flex flex-wrap gap-1 ${workout.reason ? '' : 'mt-auto'}`}>
          {workout.status === 'planned' ? (
            <>
              <Button size="small" variant="outlined" onClick={() => send({ status: 'done' })} disabled={change.isPending}>
                Done
              </Button>
              <Button size="small" variant="outlined" color="inherit" onClick={() => send({ status: 'skipped' })} disabled={change.isPending}>
                Skip
              </Button>
              <Button size="small" color="inherit" onClick={(e) => setAnchor(e.currentTarget)} disabled={change.isPending}>
                Move
              </Button>
            </>
          ) : (
            <Button size="small" color="inherit" onClick={() => send({ status: 'planned' })} disabled={change.isPending}>
              Undo
            </Button>
          )}
          <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)}>
            {week
              .filter((d) => d !== workout.date)
              .map((d) => (
                <MenuItem
                  key={d}
                  onClick={() => {
                    setAnchor(null)
                    send({ date: d })
                  }}
                >
                  Move to {dayHeading(d)}
                </MenuItem>
              ))}
          </Menu>
        </div>
      )}
      {change.isPending && <CircularProgress size={16} />}
      {change.isError && warnings.length > 0 && (
        <Alert severity="warning" sx={{ fontSize: 13 }}>
          This change breaks {warnings.length === 1 ? 'a safety check' : 'safety checks'}:{' '}
          {warnings.map((w) => `${checkLabel(w.name)} (${w.detail})`).join('; ')}.
          <div className="mt-1 flex gap-1">
            <Button size="small" color="warning" variant="contained" onClick={() => pending && send({ ...pending, confirm: true })}>
              Save anyway
            </Button>
            <Button size="small" onClick={() => change.reset()}>
              Cancel
            </Button>
          </div>
        </Alert>
      )}
      {change.isError && warnings.length === 0 && (
        <Alert severity="info" sx={{ fontSize: 13 }} onClose={() => change.reset()}>
          {isMissingEndpoint(change.error)
            ? "Changing workouts isn't available on this server yet."
            : errorText(change.error)}
        </Alert>
      )}
    </article>
  )
}

export default function PlanPage() {
  const queryClient = useQueryClient()
  const plan = useQuery({
    queryKey: keys.plan,
    queryFn: async (): Promise<Plan | null> => {
      try {
        return await api<Plan>('/plans/current')
      } catch (error) {
        if (isApiError(error, 404, 'no_plan')) return null
        throw error
      }
    },
  })
  const goals = useQuery({ queryKey: keys.goals, queryFn: () => api<Goal[]>('/goals') })
  const mainGoal = goals.data?.find((g) => g.is_main)
  // fallback_reason comes only in the POST answer, so keep the latest one here.
  const [lastReason, setLastReason] = useState<{ planId: number; reason: string | null } | null>(null)
  const generate = useMutation({
    mutationFn: () => api<Plan>('/plans', { method: 'POST' }),
    onSuccess: (out) => {
      setLastReason({ planId: out.id, reason: out.fallback_reason })
      queryClient.setQueryData(keys.plan, out)
      void queryClient.invalidateQueries({ queryKey: keys.trainingLog })
    },
  })
  const onChanged = (updated: Plan) => {
    queryClient.setQueryData(keys.plan, updated)
    void queryClient.invalidateQueries({ queryKey: keys.trainingLog })
  }

  const generateButton = (label: string) => (
    <Button variant="contained" onClick={() => generate.mutate()} disabled={generate.isPending}>
      {generate.isPending ? 'Planning… (up to a minute)' : label}
    </Button>
  )
  const generateError = generate.isError && (
    <Alert severity={isApiError(generate.error, 409, 'no_goal') ? 'info' : 'error'} sx={{ mb: 2 }}>
      {isApiError(generate.error, 409, 'no_goal') ? (
        <>
          Add a main goal first: the plan builds toward it and uses only its training days.{' '}
          <Link to="/goals" className="font-semibold underline">Go to Goals</Link>
        </>
      ) : (
        errorText(generate.error)
      )}
    </Alert>
  )

  if (plan.isPending) return <Loading />
  if (plan.isError) return <LoadError error={plan.error} onRetry={() => void plan.refetch()} />

  const p = plan.data
  if (!p) {
    return (
      <>
        <PageHeader eyebrow="Step 5 · Get next week's plan" title="Weekly plan" />
        {generateError}
        <EmptyState title="No plan yet" action={generateButton("Plan next week")}>
          The coach writes next Monday to Sunday for your main goal
          {mainGoal ? <> (<span className="user-text">{mainGoal.name}</span>)</> : ''}, using only your
          training days. Code checks the week against your load cap and the safety rules before you
          see it; if the coach is offline or its plan fails, Vega builds a safe week by rules.
        </EmptyState>
        <StepFooter step={5} />
      </>
    )
  }

  const week = weekDays(p.week_start)
  const reason = lastReason?.planId === p.id ? lastReason.reason : null
  const checks = p.checks ?? []
  const failed = checks.filter((c) => !c.passed)
  const end = week[6]

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            Step 5 · Get next week's plan
            {mainGoal && <> · toward <span className="normal-case">{mainGoal.name}</span></>}
          </>
        }
        title="Weekly plan"
        subtitle={`${formatDate(p.week_start)} – ${formatDate(end)} · planned load ${formatNumber(p.planned_load)} of a ${formatNumber(p.load_cap)} cap`}
        actions={generateButton('Ask for a new plan')}
      />
      {generateError}

      <section className="panel mb-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {p.source === 'coach' ? <Pill tone="accent">Planned by the coach</Pill> : <Pill tone="warning">Built by rules</Pill>}
          <span className="text-sm text-ink-2">
            {p.source === 'coach'
              ? 'Written by the coach, then checked in code before it was saved.'
              : (fallbackReasonText(reason) ?? 'The coach was offline or its plan did not pass the checks.') +
                ' This week was built by fixed rules that always pass the same checks.'}
          </span>
        </div>
        {p.summary && <p className="user-text mb-4">{p.summary}</p>}
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="panel-title">Safety checks</h2>
          <span className="text-sm text-ink-3">
            Run in code on every plan before it is saved{failed.length ? `; ${failed.length} failing after your changes` : ''}.
          </span>
        </div>
        <ChecksGrid checks={checks} />
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
        {p.workouts.map((w) => (
          <WorkoutCard key={w.id} workout={w} week={week} onChanged={onChanged} />
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-ink-2">
          You stay in control: mark a workout done, skip it, or move it to another day. A change that
          would break a safety check shows a warning and is saved only if you confirm.
        </p>
        <FeedbackButtons key={p.id} target={{ plan_id: p.id }} />
      </div>
      <StepFooter step={5} />
    </>
  )
}
