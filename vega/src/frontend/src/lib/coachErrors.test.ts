import { describe, expect, it } from 'vitest'
import { ApiError, NetworkError } from '../api/client'
import {
  COACH_BAD_OUTPUT,
  COACH_OFFLINE,
  COACH_REFUSED,
  coachErrorView,
  fallbackReasonText,
} from './coachErrors'

function apiError(status: number, code: string | null, detail = 'server text') {
  return new ApiError(status, code ? { detail, code } : { detail }, detail)
}

describe('coachErrorView', () => {
  it('shows the offline message with Retry for 503 coach_unavailable', () => {
    expect(coachErrorView(apiError(503, 'coach_unavailable'))).toEqual({
      message: COACH_OFFLINE,
      retry: true,
      tone: 'warning',
    })
  })
  it('offers Retry when the answer failed the checks', () => {
    expect(coachErrorView(apiError(502, 'coach_bad_output'))).toMatchObject({
      message: COACH_BAD_OUTPUT,
      retry: true,
    })
  })
  it('offers no Retry when the coach refused', () => {
    expect(coachErrorView(apiError(422, 'coach_refused'))).toMatchObject({
      message: COACH_REFUSED,
      retry: false,
    })
  })
  it("shows the server's limit text without Retry on 429", () => {
    expect(coachErrorView(apiError(429, 'rate_limited', 'Try again in an hour.'))).toMatchObject({
      message: 'Try again in an hour.',
      retry: false,
    })
  })
  it('tells a validation 422 (no code) apart from a refusal', () => {
    const view = coachErrorView(apiError(422, null, 'Question: too long'))
    expect(view.message).toBe('Question: too long')
    expect(view.retry).toBe(false)
  })
  it('treats a 503 or a proxy timeout without our code as the coach being unavailable', () => {
    expect(coachErrorView(apiError(503, null)).message).toBe(COACH_OFFLINE)
    expect(coachErrorView(apiError(504, null)).retry).toBe(true)
  })
  it('offers Retry after a network failure', () => {
    expect(coachErrorView(new NetworkError())).toMatchObject({ retry: true, tone: 'error' })
  })
})

describe('fallbackReasonText', () => {
  it('explains each reason the plan was built by rules', () => {
    expect(fallbackReasonText('coach_offline')).toBe('The coach is offline right now.')
    expect(fallbackReasonText('coach_refused')).toBe("The coach couldn't plan this week.")
    expect(fallbackReasonText('checks_failed')).toBe("The coach's plan didn't pass the safety checks.")
    expect(fallbackReasonText(null)).toBeNull()
  })
})
