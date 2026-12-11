// The coach's insight on one activity (docs/plans/activity-insight.md, "Insight
// card"). Generated only when the athlete asks ("Get insight", "Regenerate"),
// never on opening the page, so browsing activities never spends the hourly
// limit. Every number in it was checked in code against the facts shown in
// "Data the coach used".

import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, isApiError } from '../api/client'
import { keys } from '../api/queries'
import type { InsightOut } from '../api/types'
import { coachErrorView } from '../lib/coachErrors'
import { formatDateTime } from '../lib/format'
import { InsightFactsPanel } from './DataUsed'
import { FeedbackButtons } from './FeedbackButtons'
import { LoadError, Pill } from './ui'

const CONFIDENCE_TONE = { low: 'warning', medium: 'neutral', high: 'good' } as const

function CoachMark() {
  return (
    <span className="grid h-6 w-6 place-items-center rounded-md bg-accent-wash text-xs font-bold text-accent">V</span>
  )
}

export function InsightCard({ activityId }: { activityId: number }) {
  const queryClient = useQueryClient()
  const insight = useQuery({
    queryKey: keys.insight(activityId),
    queryFn: async (): Promise<InsightOut | null> => {
      try {
        return await api<InsightOut>(`/activities/${activityId}/insight`)
      } catch (error) {
        if (isApiError(error, 404, 'no_insight')) return null
        throw error
      }
    },
  })
  const generate = useMutation({
    mutationFn: () => api<InsightOut>(`/activities/${activityId}/insight`, { method: 'POST' }),
    onSuccess: (out) => queryClient.setQueryData(keys.insight(activityId), out),
  })

  const body = (() => {
    if (insight.isPending) return <p className="text-ink-3">Loading the insight…</p>
    if (insight.isError) return <LoadError error={insight.error} onRetry={() => void insight.refetch()} />
    const data = insight.data
    if (!data) {
      return (
        <div className="flex flex-col items-start gap-3">
          <p className="text-ink-2">
            The coach can read this workout against your last four weeks and tell you what happened,
            the likely cause and one thing to do next. It uses only the numbers computed in code.
          </p>
          {!generate.isPending && !generate.isError && (
            <Button variant="contained" onClick={() => generate.mutate()}>
              Get insight
            </Button>
          )}
        </div>
      )
    }
    const { insight: out, data_used } = data
    const facts = data_used?.[0]
    const cited = new Set(out.observations.flatMap((o) => o.metric_refs))
    return (
      <div className="flex flex-col gap-3">
        <p className="text-lg font-semibold leading-snug">{out.headline}</p>
        {out.thin_data && (
          <Alert severity="info" sx={{ py: 0 }}>
            Not enough history yet: fewer than 3 earlier sessions of this sport in the last 4 weeks,
            so the coach doesn't compare with your usual.
          </Alert>
        )}
        <ul className="flex flex-col gap-1.5">
          {out.observations.map((o, i) => (
            <li key={i} className="user-text flex gap-2">
              <span className="text-accent">•</span>
              <span>{o.text}</span>
            </li>
          ))}
        </ul>
        {out.likely_cause && (
          <p className="user-text">
            <span className="font-semibold">Likely cause: </span>
            {out.likely_cause}
          </p>
        )}
        <p className="user-text">
          <span className="font-semibold">Next time: </span>
          {out.suggestion}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
          <Pill tone={CONFIDENCE_TONE[out.confidence] ?? 'neutral'}>Confidence: {out.confidence}</Pill>
          <span>Written {formatDateTime(data.created_at)}</span>
          {facts?.model && <span>· {facts.model}</span>}
        </div>
        {facts?.facts && (
          <InsightFactsPanel facts={facts.facts} cited={cited} baselineSessions={facts.baseline_sessions ?? 0} />
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <FeedbackButtons key={data.id} target={{ message_id: data.id }} />
          {!generate.isPending && (
            <Button size="small" onClick={() => generate.mutate()}>
              Regenerate
            </Button>
          )}
        </div>
      </div>
    )
  })()

  const failure = generate.isError ? coachErrorView(generate.error) : null
  return (
    <section className="panel border-l-4 border-l-accent">
      <div className="mb-3 flex items-center gap-2">
        <CoachMark />
        <h2 className="panel-title">Coach insight</h2>
      </div>
      {body}
      {generate.isPending && (
        <p className="mt-3 flex items-center gap-2 text-ink-2" role="status">
          <CircularProgress size={16} /> The coach is reading this workout… (up to 30 seconds)
        </p>
      )}
      {failure && (
        <Alert
          severity={failure.tone}
          sx={{ mt: 2 }}
          action={
            failure.retry && (
              <Button color="inherit" size="small" onClick={() => generate.mutate()}>
                Retry
              </Button>
            )
          }
        >
          {insight.data ? '' : 'Insight unavailable: '}
          {failure.message}
        </Alert>
      )}
    </section>
  )
}
