import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, NetworkError, api, detailText, isMissingEndpoint, statusText } from './client'

afterEach(() => {
  vi.unstubAllGlobals()
})

function respond(status: number, body: unknown) {
  const text = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body)
  return vi.fn().mockResolvedValue(new Response(status === 204 ? null : text, { status }))
}

describe('detailText', () => {
  it('keeps a string detail', () => {
    expect(detailText('Wrong email or password')).toBe('Wrong email or password')
  })
  it("turns FastAPI's validation list into field: message parts", () => {
    const detail = [
      { loc: ['body', 'days_per_week'], msg: 'Input should be less than or equal to 7' },
      { loc: ['body', 'event_date'], msg: 'Value error, The event date is in the past' },
    ]
    expect(detailText(detail)).toBe(
      'Days per week: Input should be less than or equal to 7 · Event date: The event date is in the past',
    )
  })
  it('returns null for nothing readable', () => {
    expect(detailText(undefined)).toBeNull()
    expect(detailText([])).toBeNull()
    expect(detailText('  ')).toBeNull()
  })
})

describe('api', () => {
  it('calls /api with the cookie and returns the JSON', async () => {
    const fetchMock = respond(200, { status: 'ok' })
    vi.stubGlobal('fetch', fetchMock)
    await expect(api('/health')).resolves.toEqual({ status: 'ok' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/health')
    expect(init.credentials).toBe('include')
    expect(init.method).toBe('GET')
  })

  it('sends JSON bodies as POST by default', async () => {
    const fetchMock = respond(201, { id: 1 })
    vi.stubGlobal('fetch', fetchMock)
    await api('/goals', { json: { name: '10K' } })
    const init = fetchMock.mock.calls[0][1]
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(init.body).toBe('{"name":"10K"}')
  })

  it('returns undefined for 204', async () => {
    vi.stubGlobal('fetch', respond(204, undefined))
    await expect(api('/goals/1', { method: 'DELETE' })).resolves.toBeUndefined()
  })

  it('throws an ApiError with the code and the readable detail', async () => {
    vi.stubGlobal('fetch', respond(503, { detail: 'The coach is offline', code: 'coach_unavailable' }))
    const error = await api('/plans', { method: 'POST' }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 503, code: 'coach_unavailable', message: 'The coach is offline' })
  })

  it('falls back to a status message when the body is not JSON', async () => {
    vi.stubGlobal('fetch', respond(502, '<html>Bad gateway</html>'))
    const error = await api('/health').catch((e: unknown) => e)
    expect(error).toMatchObject({ status: 502, code: null })
    expect((error as Error).message).toMatch(/our side/)
  })

  it('throws a NetworkError when the request never gets an answer', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(api('/health')).rejects.toBeInstanceOf(NetworkError)
  })
})

describe('isMissingEndpoint', () => {
  it('is true for an unknown path or method, false for a missing row', () => {
    expect(isMissingEndpoint(new ApiError(404, { detail: 'Not Found' }, 'Not Found'))).toBe(true)
    expect(isMissingEndpoint(new ApiError(405, null, 'Method Not Allowed'))).toBe(true)
    expect(isMissingEndpoint(new ApiError(404, { detail: 'Activity not found' }, 'Activity not found'))).toBe(false)
    expect(isMissingEndpoint(new ApiError(404, { detail: 'No plan yet', code: 'no_plan' }, 'No plan yet'))).toBe(false)
    // A row-level 404 always carries a code, even if its text were "Not Found".
    expect(isMissingEndpoint(new ApiError(404, { detail: 'Not Found', code: 'no_insight' }, 'Not Found'))).toBe(false)
  })
})

describe('statusText', () => {
  it('says what happened for an answer with no readable detail', () => {
    expect(statusText(401)).toBe('Please sign in again.')
    expect(statusText(403)).toBe("You don't have access to that.")
    expect(statusText(413)).toBe('That upload is too large.')
    expect(statusText(429)).toMatch(/Too many attempts/)
    expect(statusText(502)).toMatch(/on our side/)
    expect(statusText(418)).toBe('That request could not be completed.')
  })
})
