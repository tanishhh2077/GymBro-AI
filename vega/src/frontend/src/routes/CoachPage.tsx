// Step 6, Ask your coach (/coach): questions about the athlete's own
// training. The coach answers by calling read-only tools that the server runs
// for the signed-in athlete; every answer shows those calls and what they
// returned. A symptom question gets a fixed "see a professional" answer
// without any model call (docs/plans/chat.md).

import SendIcon from '@mui/icons-material/Send'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import TextField from '@mui/material/TextField'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { api, isMissingEndpoint } from '../api/client'
import { keys } from '../api/queries'
import type { ChatDataUsed, ChatExchange, ChatMessage } from '../api/types'
import { CoachText } from '../components/CoachText'
import { ToolCallsPanel } from '../components/DataUsed'
import { FeedbackButtons } from '../components/FeedbackButtons'
import { EmptyState, LoadError, Loading, PageHeader, StepFooter } from '../components/ui'
import { coachErrorView } from '../lib/coachErrors'
import { formatDateTime } from '../lib/format'

const MAX_CHARS = 1000

const STARTERS = [
  'Why are my long runs falling apart at the end?',
  'How has my training load changed this month?',
  'Am I recovering well enough?',
  'What should I focus on next week?',
]

function toolsOf(message: ChatMessage): ChatDataUsed | null {
  const first = message.data_used?.[0]
  return first && (first as ChatDataUsed).source === 'chat_tools' ? (first as ChatDataUsed) : null
}

function CoachBubble({ message }: { message: ChatMessage }) {
  const used = toolsOf(message)
  return (
    <div className="flex max-w-[52rem] gap-3">
      <span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-md bg-accent-wash text-xs font-bold text-accent">V</span>
      <div className="min-w-0 flex-1">
        <div
          className={`rounded-[10px] border p-3.5 ${
            message.safety_triggered ? 'border-warning bg-warning-wash' : 'border-hairline bg-white'
          }`}
        >
          {message.safety_triggered && (
            <p className="mb-1.5 text-sm font-semibold text-warning-text">Safety first: the coach is not a doctor</p>
          )}
          <CoachText text={message.content} />
        </div>
        <div className="mt-2 flex flex-col gap-2">
          {used && <ToolCallsPanel tools={used.tools} />}
          {!message.safety_triggered && !used && (
            <p className="text-xs text-ink-3">No lookups recorded for this answer.</p>
          )}
          {used?.leak_blocked && (
            <p className="text-xs text-ink-3">The original answer repeated the coach's instructions and was replaced.</p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <FeedbackButtons key={message.id} target={{ message_id: message.id }} initial={message.feedback} />
            <span className="text-xs text-ink-3">
              {formatDateTime(message.created_at)}
              {used?.model && ` · ${used.model}`}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

function AthleteBubble({ text, pending }: { text: string; pending?: boolean }) {
  return (
    <div className="flex justify-end">
      <p
        className={`user-text max-w-[40rem] rounded-[10px] bg-accent px-3.5 py-2.5 text-white ${pending ? 'opacity-80' : ''}`}
      >
        {text}
      </p>
    </div>
  )
}

export default function CoachPage() {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState('')
  const bottom = useRef<HTMLDivElement>(null)
  const thread = useQuery({
    queryKey: keys.chat,
    queryFn: () => api<ChatMessage[]>('/coach/messages'),
  })
  const ask = useMutation({
    mutationFn: (message: string) => api<ChatExchange>('/coach/messages', { json: { message } }),
    onSuccess: (exchange) => {
      queryClient.setQueryData<ChatMessage[]>(keys.chat, (old) => [
        ...(old ?? []),
        exchange.question,
        exchange.answer,
      ])
      setDraft('') // only now: on an error the question stays in the box
    },
  })

  const messages = thread.data ?? []
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, ask.isPending])

  const text = draft.trim()
  const canSend = text.length > 0 && text.length <= MAX_CHARS && !ask.isPending
  const submit = (event?: FormEvent) => {
    event?.preventDefault()
    if (canSend) ask.mutate(text)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      submit()
    }
  }

  const header = (
    <PageHeader
      eyebrow="Step 6 · Ask your coach"
      title="Ask your coach"
      subtitle="Ask about your own training. The coach looks up your sessions and metrics, and shows you exactly what it looked at."
    />
  )
  if (thread.isPending) return <>{header}<Loading /></>
  if (thread.isError) {
    if (isMissingEndpoint(thread.error)) {
      return (
        <>
          {header}
          <EmptyState title="The coach chat isn't available on this server yet">
            The chat's backend is still being merged. Insights and the weekly plan already work.
          </EmptyState>
          <StepFooter step={6} />
        </>
      )
    }
    return <>{header}<LoadError error={thread.error} onRetry={() => void thread.refetch()} /></>
  }

  const failure = ask.isError ? coachErrorView(ask.error) : null
  return (
    <>
      {header}
      <section className="panel flex flex-col gap-4">
        {messages.length === 0 && !ask.isPending ? (
          <div className="py-4 text-center">
            <p className="font-semibold">Ask anything about your training</p>
            <p className="mt-1 text-sm text-ink-2">
              The coach reads your activities, load, goal, plan and recovery; never anyone else's.
              It isn't a doctor: for pain, dizziness or chest symptoms it tells you to stop and see
              a professional.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {messages.map((m) =>
              m.role === 'athlete' ? <AthleteBubble key={m.id} text={m.content} /> : <CoachBubble key={m.id} message={m} />,
            )}
            {ask.isPending && (
              <>
                <AthleteBubble text={ask.variables} pending />
                <p className="flex items-center gap-2 text-ink-2" role="status">
                  <CircularProgress size={16} /> The coach is looking at your data… (up to a minute)
                </p>
              </>
            )}
          </div>
        )}
        <div ref={bottom} />

        {failure && (
          <Alert
            severity={failure.tone}
            action={
              failure.retry && (
                <Button color="inherit" size="small" onClick={() => submit()}>
                  Retry
                </Button>
              )
            }
          >
            {failure.message} Your question is still in the box.
          </Alert>
        )}

        <div className="flex flex-wrap gap-2">
          {STARTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setDraft(s)}
              className="rounded-full border border-hairline bg-plane px-3 py-1 text-sm text-ink-2 hover:border-accent hover:text-accent"
            >
              {s}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="flex items-end gap-2">
          <TextField
            label="Your question"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            multiline
            maxRows={6}
            fullWidth
            error={draft.length > MAX_CHARS}
            helperText={`${draft.length} / ${MAX_CHARS} · Enter to send, Shift+Enter for a new line`}
          />
          <Button type="submit" variant="contained" endIcon={<SendIcon />} disabled={!canSend} sx={{ mb: 3, flexShrink: 0 }}>
            Ask
          </Button>
        </form>
      </section>
      <StepFooter step={6} />
    </>
  )
}
