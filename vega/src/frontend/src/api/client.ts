// The one place the browser talks to the backend. Every path is under /api on
// the same origin: Vite (development) or Caddy (production) forwards it to the
// API with the prefix removed. The session is an HttpOnly cookie, so this code
// never sees a token, and no model is ever called from the browser.

/** The JSON body of an error answer: FastAPI's `detail`, plus a `code` on coach and limit errors. */
export type ErrorBody = {
  detail?: unknown
  code?: unknown
  warnings?: unknown
}

/** An answer with a status of 400 or more. `message` is ready to show to the user. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string | null
  readonly body: ErrorBody | null

  constructor(status: number, body: ErrorBody | null, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = typeof body?.code === 'string' ? body.code : null
    this.body = body
  }
}

/** The request never got an answer: offline, DNS, or the server is down. */
export class NetworkError extends Error {
  constructor() {
    super("Can't reach Vega right now. Check your connection and try again.")
    this.name = 'NetworkError'
  }
}

const FIELD_LABELS: Record<string, string> = {
  email: 'Email',
  password: 'Password',
  display_name: 'Name',
  name: 'Name',
  sport: 'Sport',
  event_date: 'Event date',
  target: 'Target',
  days_per_week: 'Days per week',
  available_days: 'Training days',
  notes: 'Notes',
  birth_year: 'Birth year',
  max_hr: 'Max heart rate',
  sex: 'Sex',
  message: 'Question',
  comment: 'Comment',
  admin_note: 'Note',
}

function fieldLabel(path: string): string {
  return FIELD_LABELS[path] ?? path.replace(/_/g, ' ')
}

/**
 * Turns FastAPI's `detail` into one line of text: a string as it is, and a
 * validation list (`[{loc, msg}]`) as "Field: message" parts. Null when there is
 * nothing readable.
 */
export function detailText(detail: unknown): string | null {
  if (typeof detail === 'string') return detail.trim() || null
  if (!Array.isArray(detail)) return null
  const parts: string[] = []
  for (const item of detail) {
    if (!item || typeof item !== 'object' || !('msg' in item)) continue
    const msg = String((item as { msg: unknown }).msg).replace(/^Value error, /, '')
    const loc = (item as { loc?: unknown }).loc
    const field = Array.isArray(loc)
      ? loc.filter((part) => typeof part === 'string' && part !== 'body').join('.')
      : ''
    parts.push(field ? `${fieldLabel(field)}: ${msg}` : msg)
  }
  return parts.length > 0 ? parts.join(' · ') : null
}

/** A plain message for a status whose body said nothing readable. */
export function statusText(status: number): string {
  if (status === 401) return 'Please sign in again.'
  if (status === 403) return "You don't have access to that."
  if (status === 404) return 'Not found.'
  if (status === 413) return 'That upload is too large.'
  if (status === 429) return 'Too many attempts. Try again later.'
  if (status >= 500) return 'Something went wrong on our side. Try again in a moment.'
  return 'That request could not be completed.'
}

/** Text to show for any error thrown by `api()` (or anything else). */
export function errorText(error: unknown): string {
  if (error instanceof ApiError || error instanceof NetworkError) return error.message
  return 'Something went wrong. Try again in a moment.'
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  /** Sent as JSON. */
  json?: unknown
  /** Sent as multipart form data (file uploads). */
  form?: FormData
  signal?: AbortSignal
}

/** Calls the API and returns its JSON (undefined for 204). Throws ApiError or NetworkError. */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  let body: BodyInit | undefined
  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(options.json)
  } else if (options.form) {
    body = options.form // the browser sets the multipart boundary itself
  }

  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? (body === undefined ? 'GET' : 'POST'),
      headers,
      body,
      credentials: 'include',
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new NetworkError()
  }

  if (response.status === 204) return undefined as T
  const text = await response.text()
  let data: unknown = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = null // a proxy error page, for example
    }
  }
  if (!response.ok) {
    const errorBody = data !== null && typeof data === 'object' ? (data as ErrorBody) : null
    throw new ApiError(
      response.status,
      errorBody,
      detailText(errorBody?.detail) ?? statusText(response.status),
    )
  }
  return data as T
}

/** True for an ApiError with this status (and code, when given). */
export function isApiError(error: unknown, status: number, code?: string): error is ApiError {
  return (
    error instanceof ApiError &&
    error.status === status &&
    (code === undefined || error.code === code)
  )
}

/**
 * True when the endpoint itself does not exist on this server (as opposed to a
 * 404 about a missing row): FastAPI answers an unknown path with 404
 * `{"detail": "Not Found"}` and an unknown method with 405.
 */
export function isMissingEndpoint(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  if (error.status === 405) return true
  return error.status === 404 && error.code === null && error.message === 'Not Found'
}
