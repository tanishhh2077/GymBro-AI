// Review queue (/admin), the admin's only screen: coach answers and plans that
// an athlete marked "Not right" or that a guardrail stopped. The admin sees the
// full trace (the question, the answer, what the coach looked up, the safety
// result, or the plan with its checks) and the athlete only as "Athlete #id".

import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText } from '../api/client'
import { keys } from '../api/queries'
import type { ChatDataUsed, InsightFacts, ReviewFlag } from '../api/types'
import { CoachText } from '../components/CoachText'
import { InsightFactsPanel, ToolCallsPanel } from '../components/DataUsed'
import { EmptyState, LoadError, Loading, PageHeader, Pill } from '../components/ui'
import { formatDate, formatDateTime, formatMinutes, formatNumber, sportLabel } from '../lib/format'
import { checkLabel, flagReasonLabel } from '../lib/labels'

type Filter = 'open' | 'reviewed' | 'all'

function MessageTrace({ message }: { message: NonNullable<ReviewFlag['message']> }) {
  const first = message.data_used?.[0] as ChatDataUsed | InsightFacts | undefined
  let parsed: { headline?: string; observations?: { text: string }[]; likely_cause?: string; suggestion?: string } | null = null
  if (message.kind === 'insight') {
    try {
      parsed = JSON.parse(message.content)
    } catch {
      parsed = null
    }
  }
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-sm text-ink-3">
        {message.kind === 'chat' ? 'Chat answer' : message.kind === 'insight' ? 'Post-activity insight' : 'Weekly review'} ·{' '}
        {formatDateTime(message.created_at)}
        {message.safety_triggered && <> · <Pill tone="warning">Safety answer</Pill></>}
      </p>
      {message.activity && (
        <p className="text-sm">
          About: <span className="user-text font-semibold">{message.activity.name}</span> ({sportLabel(message.activity.sport)},{' '}
          {formatDate(message.activity.started_at)})
        </p>
      )}
      {message.question && (
        <div className="rounded-lg bg-accent-wash p-2.5 text-sm">
          <p className="eyebrow mb-0.5">Athlete asked</p>
          <p className="user-text">{message.question}</p>
        </div>
      )}
      <div className="rounded-lg border border-hairline p-2.5 text-sm">
        <p className="eyebrow mb-0.5">Coach answered</p>
        {parsed ? (
          <div className="flex flex-col gap-1">
            <p className="font-semibold">{parsed.headline}</p>
            {parsed.observations?.map((o, i) => <p key={i} className="user-text">• {o.text}</p>)}
            {parsed.likely_cause && <p className="user-text">Likely cause: {parsed.likely_cause}</p>}
            <p className="user-text">Next time: {parsed.suggestion}</p>
          </div>
        ) : (
          <CoachText text={message.content} />
        )}
      </div>
      {first?.source === 'chat_tools' && <ToolCallsPanel tools={first.tools ?? []} whose="the athlete's" />}
      {first?.source === 'insight_facts' && first.facts && (
        <InsightFactsPanel facts={first.facts} cited={new Set()} baselineSessions={first.baseline_sessions ?? 0} />
      )}
    </div>
  )
}

function PlanTrace({ plan }: { plan: NonNullable<ReviewFlag['plan']> }) {
  return (
    <div className="flex flex-col gap-2.5 text-sm">
      <p className="text-ink-3">
        Plan for the week of {formatDate(plan.week_start)} · {plan.source === 'coach' ? 'by the coach' : 'built by rules'} ·
        load {formatNumber(plan.planned_load)} of a {formatNumber(plan.load_cap)} cap
      </p>
      {plan.summary && <p className="user-text">{plan.summary}</p>}
      <ul className="flex flex-wrap gap-1.5">
        {(plan.checks ?? []).map((c) => (
          <li key={c.name}>
            <Pill tone={c.passed ? 'good' : 'critical'}>
              {c.passed ? '✓' : '✗'} {checkLabel(c.name)}: {c.detail}
            </Pill>
          </li>
        ))}
      </ul>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-xs">
          <tbody>
            {plan.workouts.map((w) => (
              <tr key={w.date} className="border-t border-hairline align-top">
                <td className="py-1 pr-2 font-semibold">{formatDate(w.date)}</td>
                <td className="py-1 pr-2">{w.intensity === 'rest' ? 'Rest' : `${sportLabel(w.sport)} · ${w.intensity}`}</td>
                <td className="user-text py-1 pr-2">{w.title}</td>
                <td className="py-1 pr-2">{w.intensity === 'rest' ? '' : formatMinutes(w.duration_min)}</td>
                <td className="py-1">{w.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function FlagCard({ flag }: { flag: ReviewFlag }) {
  const queryClient = useQueryClient()
  const [note, setNote] = useState(flag.admin_note ?? '')
  const update = useMutation({
    mutationFn: (status: 'open' | 'reviewed') =>
      api<ReviewFlag>(`/admin/flags/${flag.id}`, {
        method: 'PATCH',
        json: { status, admin_note: note.trim() || null },
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: keys.flags }),
  })

  return (
    <article className="panel flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{flag.athlete}</span>
        <Pill tone={flag.source === 'athlete' ? 'accent' : 'warning'}>
          {flag.source === 'athlete' ? 'Marked by the athlete' : 'Raised by a guardrail'}
        </Pill>
        <Pill tone={flag.status === 'open' ? 'critical' : 'good'}>{flag.status === 'open' ? 'Open' : 'Reviewed'}</Pill>
        <span className="ml-auto text-xs text-ink-3">#{flag.id} · {formatDateTime(flag.created_at)}</span>
      </div>
      <p className="text-sm font-semibold">{flagReasonLabel(flag.reason)}</p>
      {flag.comment && (
        <p className="user-text rounded-lg bg-plane p-2.5 text-sm">
          <span className="font-semibold">Athlete's comment: </span>
          {flag.comment}
        </p>
      )}
      {flag.message && <MessageTrace message={flag.message} />}
      {flag.plan && <PlanTrace plan={flag.plan} />}
      <div className="flex flex-col gap-2 border-t border-hairline pt-3">
        <TextField
          label="Reviewer's note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          multiline
          minRows={2}
          slotProps={{ htmlInput: { maxLength: 1000 } }}
          helperText={`${note.length} / 1,000${flag.reviewed_at ? ` · reviewed ${formatDateTime(flag.reviewed_at)}` : ''}`}
        />
        <div className="flex gap-2">
          {flag.status === 'open' ? (
            <Button variant="contained" onClick={() => update.mutate('reviewed')} disabled={update.isPending}>
              Mark reviewed
            </Button>
          ) : (
            <>
              <Button variant="outlined" onClick={() => update.mutate('reviewed')} disabled={update.isPending}>
                Save note
              </Button>
              <Button onClick={() => update.mutate('open')} disabled={update.isPending}>
                Reopen
              </Button>
            </>
          )}
        </div>
        {update.isError && <Alert severity="error">{errorText(update.error)}</Alert>}
      </div>
    </article>
  )
}

export default function AdminPage() {
  const [filter, setFilter] = useState<Filter>('open')
  const flags = useQuery({
    queryKey: [...keys.flags, filter],
    queryFn: () => api<ReviewFlag[]>(`/admin/flags?status=${filter}&limit=100`),
  })

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Review queue"
        subtitle="Coach answers and plans that athletes marked “Not right” or that a guardrail stopped. Athletes are shown only by number."
        actions={
          <ToggleButtonGroup
            exclusive
            size="small"
            value={filter}
            onChange={(_, value: Filter | null) => value && setFilter(value)}
            aria-label="Which items"
          >
            <ToggleButton value="open">Open</ToggleButton>
            <ToggleButton value="reviewed">Reviewed</ToggleButton>
            <ToggleButton value="all">All</ToggleButton>
          </ToggleButtonGroup>
        }
      />
      {flags.isPending ? (
        <Loading />
      ) : flags.isError ? (
        <LoadError error={flags.error} onRetry={() => void flags.refetch()} />
      ) : flags.data.length === 0 ? (
        <EmptyState title={filter === 'open' ? 'Nothing waiting for review' : 'No items'}>
          Items appear here when an athlete marks a coach answer or plan “Not right”, or when a
          guardrail replaces or flags an answer.
        </EmptyState>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {flags.data.map((flag) => (
            <FlagCard key={`${flag.id}-${flag.status}`} flag={flag} />
          ))}
        </div>
      )}
    </>
  )
}
