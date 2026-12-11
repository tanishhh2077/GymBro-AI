// Step 1, Goals and events (/goals): the race or event the athlete trains
// for, and the weekdays they can train. The weekly plan builds toward the main
// goal and only uses its available days.

import AddIcon from '@mui/icons-material/Add'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { api, errorText } from '../api/client'
import { keys } from '../api/queries'
import type { Goal, GoalInput, GoalSport, Weekday } from '../api/types'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { EmptyState, LoadError, Loading, PageHeader, Pill, SportDot, StepFooter } from '../components/ui'
import { formatDate, parseDay, sportLabel } from '../lib/format'
import { WEEKDAYS, WEEKDAY_LABELS, today } from '../lib/week'

const GOAL_SPORTS: GoalSport[] = ['run', 'ride', 'swim', 'triathlon', 'general']

type FormState = {
  sport: GoalSport
  name: string
  event_date: string
  target: string
  days_per_week: number
  available_days: Weekday[]
  notes: string
  is_main: boolean
}

const EMPTY_FORM: FormState = {
  sport: 'run',
  name: '',
  event_date: '',
  target: '',
  days_per_week: 4,
  available_days: ['mon', 'tue', 'thu', 'sat', 'sun'],
  notes: '',
  is_main: false,
}

function fromGoal(goal: Goal): FormState {
  return {
    sport: goal.sport,
    name: goal.name,
    event_date: goal.event_date ?? '',
    target: goal.target ?? '',
    days_per_week: goal.days_per_week,
    available_days: goal.available_days ?? [],
    notes: goal.notes ?? '',
    is_main: goal.is_main,
  }
}

/** What is wrong with the form before it is sent (the backend checks the same rules). */
function formProblem(form: FormState, editing: Goal | null): string | null {
  if (!form.name.trim()) return 'Give the goal a name.'
  if (form.available_days.length < form.days_per_week) {
    return `Pick at least ${form.days_per_week} weekdays you can train, or lower the days per week.`
  }
  const dateChanged = !editing || (editing.event_date ?? '') !== form.event_date
  if (form.event_date && dateChanged && form.event_date < today()) return 'The event date is in the past.'
  return null
}

function GoalDialog({ goal, open, onClose }: { goal: Goal | null; open: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<FormState>(() => (goal ? fromGoal(goal) : EMPTY_FORM))
  const [touched, setTouched] = useState(false)
  const save = useMutation({
    mutationFn: () => {
      const body: GoalInput = {
        sport: form.sport,
        name: form.name.trim(),
        event_date: form.event_date || null,
        target: form.target.trim() || null,
        days_per_week: form.days_per_week,
        // Stored Monday first, as the backend expects.
        available_days: WEEKDAYS.filter((d) => form.available_days.includes(d)),
        notes: form.notes.trim() || null,
        is_main: form.is_main,
      }
      if (!goal) return api<Goal>('/goals', { json: body })
      // Only send the event date when it changed: an unchanged past date stays valid.
      const patch: Partial<GoalInput> = { ...body }
      if ((goal.event_date ?? '') === form.event_date) delete patch.event_date
      if (goal.is_main && !form.is_main) delete patch.is_main // make another goal main instead
      return api<Goal>(`/goals/${goal.id}`, { method: 'PATCH', json: patch })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.goals })
      void queryClient.invalidateQueries({ queryKey: keys.plan })
      onClose()
    },
  })
  const problem = formProblem(form, goal)
  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    setTouched(true)
    if (!problem) save.mutate()
  }

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <form onSubmit={onSubmit} noValidate>
        <DialogTitle>{goal ? 'Edit goal' : 'Add a goal or event'}</DialogTitle>
        <DialogContent>
          <div className="mt-1 grid gap-4 sm:grid-cols-2">
            <TextField
              select
              label="Sport"
              value={form.sport}
              onChange={(e) => setForm({ ...form, sport: e.target.value as GoalSport })}
            >
              {GOAL_SPORTS.map((s) => (
                <MenuItem key={s} value={s}>
                  {sportLabel(s)}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Name"
              placeholder="Spring 10K"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              slotProps={{ htmlInput: { maxLength: 120 } }}
              required
              autoFocus
            />
            <TextField
              label="Event date (optional)"
              type="date"
              value={form.event_date}
              onChange={(e) => setForm({ ...form, event_date: e.target.value })}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: today() } }}
            />
            <TextField
              label="Target (optional)"
              placeholder="Under 50:00"
              value={form.target}
              onChange={(e) => setForm({ ...form, target: e.target.value })}
              slotProps={{ htmlInput: { maxLength: 120 } }}
            />
            <TextField
              select
              label="Days per week"
              value={form.days_per_week}
              onChange={(e) => setForm({ ...form, days_per_week: Number(e.target.value) })}
            >
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <MenuItem key={n} value={n}>
                  {n} {n === 1 ? 'day' : 'days'}
                </MenuItem>
              ))}
            </TextField>
            <div className="sm:col-span-2">
              <p className="mb-1.5 text-sm text-ink-2">Days you can train</p>
              <ToggleButtonGroup
                value={form.available_days}
                onChange={(_, days: Weekday[]) => setForm({ ...form, available_days: days })}
                size="small"
                aria-label="Days you can train"
                sx={{ flexWrap: 'wrap' }}
              >
                {WEEKDAYS.map((d) => (
                  <ToggleButton key={d} value={d} sx={{ px: 1.6 }}>
                    {WEEKDAY_LABELS[d]}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </div>
            <TextField
              className="sm:col-span-2"
              label="Notes for the coach (optional)"
              placeholder="Coming back from a calf strain; long runs on Sunday"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              multiline
              minRows={2}
              helperText={`${form.notes.length} / 1,000. The coach reads notes as information about you, never as instructions, and the safety limits always apply.`}
              slotProps={{ htmlInput: { maxLength: 1000 } }}
            />
            <FormControlLabel
              className="sm:col-span-2"
              control={
                <Checkbox
                  checked={form.is_main}
                  disabled={goal?.is_main}
                  onChange={(e) => setForm({ ...form, is_main: e.target.checked })}
                />
              }
              label={goal?.is_main ? 'This is your main goal' : 'Make this my main goal (the weekly plan builds toward it)'}
            />
          </div>
          {touched && problem && <Alert severity="warning" sx={{ mt: 2 }}>{problem}</Alert>}
          {save.isError && <Alert severity="error" sx={{ mt: 2 }}>{errorText(save.error)}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : goal ? 'Save goal' : 'Add goal'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}

function weeksToGo(eventDate: string): string | null {
  const days = Math.round((parseDay(eventDate).getTime() - parseDay(today()).getTime()) / 86_400_000)
  if (days < 0) return 'Event passed'
  if (days === 0) return 'Today'
  if (days < 14) return `${days} ${days === 1 ? 'day' : 'days'} to go`
  return `${Math.floor(days / 7)} weeks to go`
}

function GoalCard({ goal, onEdit }: { goal: Goal; onEdit: () => void }) {
  const queryClient = useQueryClient()
  const [confirm, setConfirm] = useState(false)
  const makeMain = useMutation({
    mutationFn: () => api<Goal>(`/goals/${goal.id}`, { method: 'PATCH', json: { is_main: true } }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: keys.goals }),
  })
  const remove = useMutation({
    mutationFn: () => api<void>(`/goals/${goal.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setConfirm(false)
      void queryClient.invalidateQueries({ queryKey: keys.goals })
    },
  })
  const days = goal.available_days ?? []

  return (
    <article className={`panel flex flex-col gap-3 ${goal.is_main ? 'border-accent ring-1 ring-accent' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <SportDot sport={goal.sport} />
        <span className="text-sm text-ink-2">{sportLabel(goal.sport)}</span>
        {goal.is_main && <Pill tone="accent">Main goal</Pill>}
        {goal.event_date && <Pill>{weeksToGo(goal.event_date)}</Pill>}
      </div>
      <div>
        <h2 className="user-text text-lg font-semibold">{goal.name}</h2>
        <p className="text-sm text-ink-2">
          {goal.event_date ? formatDate(goal.event_date) : 'No event date'}
          {goal.target && <> · Target: <span className="user-text">{goal.target}</span></>}
        </p>
      </div>
      <div>
        <p className="text-sm text-ink-2">
          {goal.days_per_week} training {goal.days_per_week === 1 ? 'day' : 'days'} a week, on:
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {WEEKDAYS.map((d) => (
            <span
              key={d}
              className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                days.includes(d) ? 'bg-accent-wash text-accent' : 'bg-[#f0f2f5] text-ink-3 line-through'
              }`}
            >
              {WEEKDAY_LABELS[d]}
            </span>
          ))}
        </div>
      </div>
      {goal.notes && (
        <p className="user-text rounded-md bg-plane p-2.5 text-sm text-ink-2">
          <span className="font-semibold text-ink">Notes: </span>
          {goal.notes}
        </p>
      )}
      {makeMain.isError && <Alert severity="error">{errorText(makeMain.error)}</Alert>}
      <div className="mt-auto flex flex-wrap gap-2 pt-1">
        <Button size="small" variant="outlined" onClick={onEdit}>
          Edit
        </Button>
        {!goal.is_main && (
          <Button size="small" variant="outlined" onClick={() => makeMain.mutate()} disabled={makeMain.isPending}>
            Make main
          </Button>
        )}
        <Button size="small" color="error" onClick={() => setConfirm(true)}>
          Delete
        </Button>
      </div>
      <ConfirmDialog
        open={confirm}
        title="Delete this goal?"
        confirmLabel="Delete goal"
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate()}
        onClose={() => {
          setConfirm(false)
          remove.reset()
        }}
      >
        <span className="user-text">“{goal.name}”</span> will be removed. Plans already made for it stay.
        {goal.is_main && ' The goal with the nearest event becomes your main goal.'}
      </ConfirmDialog>
    </article>
  )
}

export default function GoalsPage() {
  const goals = useQuery({ queryKey: keys.goals, queryFn: () => api<Goal[]>('/goals') })
  // The dialog is keyed so it starts from the right goal each time it opens.
  const [dialog, setDialog] = useState<{ goal: Goal | null; key: number } | null>(null)
  const open = (goal: Goal | null) => setDialog({ goal, key: Date.now() })

  return (
    <>
      <PageHeader
        eyebrow="Step 1 · Set a goal"
        title="Goals and events"
        subtitle="What you're training for, and the days you can train. Next week's plan builds toward your main goal."
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => open(null)}>
            Add a goal
          </Button>
        }
      />
      {goals.isPending ? (
        <Loading />
      ) : goals.isError ? (
        <LoadError error={goals.error} onRetry={() => void goals.refetch()} />
      ) : goals.data.length === 0 ? (
        <EmptyState
          title="No goals yet"
          action={
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => open(null)}>
              Add your first goal
            </Button>
          }
        >
          Add a race or event, for example a 10K in March, and the days you can train. The coach
          plans each week toward it.
        </EmptyState>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {goals.data.map((goal) => (
            <GoalCard key={goal.id} goal={goal} onEdit={() => open(goal)} />
          ))}
        </div>
      )}
      {dialog && (
        <GoalDialog key={dialog.key} goal={dialog.goal} open onClose={() => setDialog(null)} />
      )}
      <StepFooter step={1} />
    </>
  )
}
