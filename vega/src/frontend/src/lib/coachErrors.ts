// What an AI card shows for each error the coach endpoints answer with
// (docs/spec.md, "Behavior when the model is slow, wrong or unavailable", and
// docs/plans/activity-insight.md, the insight card's error table).

import { ApiError, NetworkError, errorText } from '../api/client'

export type CoachErrorView = {
  /** The sentence to show. */
  message: string
  /** Whether a Retry button makes sense (an offline coach or a failed check may pass next time). */
  retry: boolean
  /** info: an expected state; warning: the coach failed; error: anything else. */
  tone: 'info' | 'warning' | 'error'
}

export const COACH_OFFLINE = 'The coach is offline right now. Your activities and charts still work.'
export const COACH_BAD_OUTPUT = "The coach's answer didn't pass our checks."
export const COACH_REFUSED = "The coach can't help with that one."

export function coachErrorView(error: unknown): CoachErrorView {
  if (error instanceof NetworkError) return { message: error.message, retry: true, tone: 'error' }
  if (!(error instanceof ApiError)) return { message: errorText(error), retry: true, tone: 'error' }
  switch (error.code) {
    case 'coach_unavailable':
      return { message: COACH_OFFLINE, retry: true, tone: 'warning' }
    case 'coach_bad_output':
      return { message: COACH_BAD_OUTPUT, retry: true, tone: 'warning' }
    case 'coach_refused':
      return { message: COACH_REFUSED, retry: false, tone: 'info' }
    case 'rate_limited':
      return { message: error.message, retry: false, tone: 'info' }
  }
  if (error.status === 503) return { message: COACH_OFFLINE, retry: true, tone: 'warning' }
  if (error.status === 504 || error.status === 502) {
    // A proxy timeout or a bad gateway without our code: the coach took too long.
    return { message: 'The coach took too long to answer. Try again.', retry: true, tone: 'warning' }
  }
  return { message: error.message, retry: error.status >= 500, tone: 'error' }
}

/** The line under "Built by rules" on a plan the coach did not write (docs/plans/weekly-plan.md). */
export function fallbackReasonText(reason: string | null | undefined): string | null {
  switch (reason) {
    case 'coach_offline':
      return 'The coach is offline right now.'
    case 'coach_refused':
      return "The coach couldn't plan this week."
    case 'checks_failed':
      return "The coach's plan didn't pass the safety checks."
    default:
      return null
  }
}
