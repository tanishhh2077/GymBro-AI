// "Helpful" / "Not right" on any coach output (an insight, a chat answer, a
// plan). "Not right" puts it in the admin's review queue; the athlete can add
// a short comment. POST /feedback.

import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorText } from '../api/client'
import type { FeedbackOut, Verdict } from '../api/types'

type Target = { message_id: number } | { plan_id: number }

export function FeedbackButtons({
  target,
  initial = null,
}: {
  target: Target
  initial?: Verdict | null
}) {
  const [verdict, setVerdict] = useState<Verdict | null>(initial)
  const [asking, setAsking] = useState(false)
  const [comment, setComment] = useState('')
  const send = useMutation({
    mutationFn: (body: { verdict: Verdict; comment?: string }) =>
      api<FeedbackOut>('/feedback', { json: { ...target, ...body } }),
    onSuccess: (out) => {
      setVerdict(out.verdict)
      setAsking(false)
    },
  })

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="small"
          variant={verdict === 'helpful' ? 'contained' : 'outlined'}
          color="inherit"
          onClick={() => send.mutate({ verdict: 'helpful' })}
          disabled={send.isPending}
        >
          Helpful
        </Button>
        <Button
          size="small"
          variant={verdict === 'not_right' ? 'contained' : 'outlined'}
          color={verdict === 'not_right' ? 'error' : 'inherit'}
          onClick={() => setAsking((open) => !open)}
          disabled={send.isPending}
        >
          Not right
        </Button>
        {verdict === 'helpful' && <span className="text-sm text-ink-3">Thanks, noted.</span>}
        {verdict === 'not_right' && !asking && (
          <span className="text-sm text-ink-3">Sent to a reviewer. You can add a comment again.</span>
        )}
      </div>
      {asking && (
        <form
          className="flex flex-col gap-2 rounded-lg bg-plane p-3"
          onSubmit={(e) => {
            e.preventDefault()
            send.mutate({ verdict: 'not_right', comment: comment.trim() || undefined })
          }}
        >
          <TextField
            label="What's wrong? (optional)"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            multiline
            minRows={2}
            slotProps={{ htmlInput: { maxLength: 300 } }}
            helperText={`${comment.length} / 300. A reviewer reads this with the coach's answer.`}
          />
          <div className="flex gap-2">
            <Button type="submit" size="small" variant="contained" color="error" disabled={send.isPending}>
              Send to review
            </Button>
            <Button size="small" onClick={() => setAsking(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      {send.isError && <Alert severity="error">{errorText(send.error)}</Alert>}
    </div>
  )
}
