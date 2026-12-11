import type { VegaActivity, VegaImportResult, VegaInsightResult, VegaSession, VegaWeek } from '@/types/vega';

const MAX_VEGA_FILE_BYTES = 50 * 1024 * 1024;
const VEGA_ORIGIN_REFUSED = 'Request from another site refused';

export class VegaSessionExpired extends Error {
  constructor() {
    super('Your Vega session ended. Sign in again.');
    this.name = 'VegaSessionExpired';
  }
}

async function vegaRequest(path: string, options?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/vega-api${path}`, { ...options, cache: 'no-store', credentials: 'same-origin' });
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    const unavailable = new Error('Could not connect to local Vega. Check that it is running and try again.');
    throw Object.assign(unavailable, { cause: error });
  }
  if (response.status >= 500 && response.status !== 502) {
    throw new Error('Local Vega is unavailable. Try again in a moment.');
  }
  if (response.status === 403) {
    // Vega's origin check (vega/src/backend/app/middleware.py) refuses changes from
    // any page address missing from CORS_ORIGINS; retrying cannot help.
    const body: unknown = await response.clone().json().catch(() => null);
    if (isRecord(body) && body.detail === VEGA_ORIGIN_REFUSED) {
      throw new Error(`Local Vega refused requests from ${window.location.origin}. Add that address to `
        + 'CORS_ORIGINS in vega/.env and run docker compose up again.');
    }
  }
  return response;
}

async function readSession(response: Response): Promise<VegaSession> {
  const body: unknown = await response.json().catch(() => null);
  if (!body || typeof body !== 'object' || !('id' in body) || !Number.isSafeInteger(body.id)
    || typeof body.id !== 'number' || body.id < 1 || !('email' in body) || typeof body.email !== 'string' || !body.email) {
    throw new Error('Local Vega returned an unexpected sign-in response.');
  }
  return { id: body.id, email: body.email };
}

export async function getVegaSession(signal?: AbortSignal): Promise<VegaSession | null> {
  const response = await vegaRequest('/auth/me', { signal });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Could not check your Vega sign-in.');
  return readSession(response);
}

export async function signInToVega(email: string, password: string, signal?: AbortSignal): Promise<VegaSession> {
  const response = await vegaRequest('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    signal,
  });
  if (response.status === 401) throw new Error('Email or password is incorrect.');
  if (response.status === 429) throw new Error('Too many sign-in attempts. Try again later.');
  if (!response.ok) throw new Error('Could not sign in to local Vega.');
  return readSession(response);
}

export async function signOutOfVega(signal?: AbortSignal): Promise<void> {
  const response = await vegaRequest('/auth/logout', { method: 'POST', signal });
  if (response.status !== 204 && response.status !== 401) throw new Error('Could not sign out of local Vega. Try again.');
}

function isVegaActivity(value: unknown): value is VegaActivity {
  if (!value || typeof value !== 'object') return false;
  const activity = value as Record<string, unknown>;
  return typeof activity.id === 'number' && Number.isSafeInteger(activity.id) && activity.id > 0
    && typeof activity.name === 'string' && typeof activity.sport === 'string'
    && typeof activity.started_at === 'string' && Number.isFinite(Date.parse(activity.started_at))
    && typeof activity.source_filename === 'string'
    && (activity.distance_m === null || (typeof activity.distance_m === 'number'
      && Number.isFinite(activity.distance_m) && activity.distance_m >= 0));
}

function isVegaImportResult(value: unknown): value is VegaImportResult {
  if (!value || typeof value !== 'object') return false;
  const result = value as Record<string, unknown>;
  return typeof result.file === 'string'
    && (result.message === null || typeof result.message === 'string')
    && Array.isArray(result.warnings) && result.warnings.every(warning => typeof warning === 'string')
    && (result.status === 'imported' ? isVegaActivity(result.activity) :
      (result.status === 'duplicate' || result.status === 'failed') && result.activity === null);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isVegaWeek(value: unknown): value is VegaWeek {
  return isRecord(value)
    && typeof value.week_start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.week_start)
    && typeof value.load === 'number' && Number.isFinite(value.load)
    && typeof value.activity_count === 'number' && Number.isSafeInteger(value.activity_count) && value.activity_count >= 0;
}

function isVegaInsight(value: unknown): value is VegaInsightResult {
  if (!isRecord(value) || typeof value.id !== 'number' || !Number.isSafeInteger(value.id)
    || typeof value.created_at !== 'string' || !Number.isFinite(Date.parse(value.created_at))
    || !isRecord(value.insight)) return false;
  const copy = value.insight;
  return typeof copy.headline === 'string' && Array.isArray(copy.observations) && copy.observations.length > 0
    && copy.observations.every(observation => isRecord(observation) && typeof observation.text === 'string'
      && Array.isArray(observation.metric_refs) && observation.metric_refs.every(ref => typeof ref === 'string'))
    && (copy.likely_cause === null || typeof copy.likely_cause === 'string') && typeof copy.suggestion === 'string'
    && (copy.confidence === 'low' || copy.confidence === 'medium' || copy.confidence === 'high')
    && typeof copy.thin_data === 'boolean'
    && (value.data_used === null || (Array.isArray(value.data_used) && value.data_used.every(item => isRecord(item)
      && isRecord(item.facts) && Object.values(item.facts).every(fact => typeof fact === 'string'
        || (typeof fact === 'number' && Number.isFinite(fact)))
      && (item.model == null || typeof item.model === 'string')
      && (item.baseline_sessions === undefined || (typeof item.baseline_sessions === 'number'
        && Number.isSafeInteger(item.baseline_sessions) && item.baseline_sessions >= 0)))));
}

async function athleteRequest(athleteId: number, path: string, options?: RequestInit): Promise<Response> {
  const headers = new Headers(options?.headers);
  headers.set('X-Vega-Athlete', String(athleteId));
  const response = await vegaRequest(path, { ...options, headers });
  if (response.status === 401) throw new VegaSessionExpired();
  return response;
}

export async function listVegaActivities(athleteId: number, signal?: AbortSignal): Promise<VegaActivity[]> {
  const response = await athleteRequest(athleteId, '/activities', { signal });
  if (!response.ok) throw new Error('Could not load saved activities from local Vega.');
  const activities: unknown = await response.json().catch(() => null);
  if (!Array.isArray(activities) || !activities.every(isVegaActivity)) {
    throw new Error('Local Vega returned an unexpected activity list.');
  }
  return activities;
}

export async function importVegaActivity(athleteId: number, file: File, signal?: AbortSignal): Promise<VegaImportResult> {
  if (!/\.(fit|gpx|tcx)$/i.test(file.name)) throw new Error('Choose a FIT, GPX, or TCX watch file.');
  if (file.size > MAX_VEGA_FILE_BYTES) throw new Error('Choose a watch file that is 50 MiB or smaller.');
  const body = new FormData();
  body.append('files', file);
  const response = await athleteRequest(athleteId, '/activities/import', { method: 'POST', body, signal });
  if (response.status === 413) throw new Error('That watch file is too large for local Vega.');
  if (!response.ok) throw new Error('Local Vega could not import that watch file.');
  const payload: unknown = await response.json().catch(() => null);
  const results: unknown = payload && typeof payload === 'object' && 'results' in payload ? payload.results : null;
  if (!Array.isArray(results) || results.length !== 1 || !isVegaImportResult(results[0])) {
    throw new Error('Local Vega returned an unexpected import result.');
  }
  return results[0];
}

export async function getVegaTrainingLog(athleteId: number, endDate: string, signal?: AbortSignal): Promise<VegaWeek[]> {
  const query = new URLSearchParams({ end: endDate });
  const response = await athleteRequest(athleteId, '/training-log?' + query, { signal });
  if (!response.ok) throw new Error('Could not load the training log from local Vega.');
  const log: unknown = await response.json().catch(() => null);
  if (!isRecord(log) || log.end !== endDate || !Array.isArray(log.weeks) || !log.weeks.every(isVegaWeek)) {
    throw new Error('Local Vega returned an unexpected training log.');
  }
  return log.weeks;
}

async function fetchVegaInsight(
  athleteId: number, activityId: number, method: 'GET' | 'POST', signal?: AbortSignal,
): Promise<VegaInsightResult | null> {
  const response = await athleteRequest(athleteId, '/activities/' + activityId + '/insight', { method, signal });
  const result: unknown = await response.json().catch(() => null);
  if (method === 'GET' && response.status === 404 && isRecord(result) && result.code === 'no_insight') return null;
  if (response.status === 429) throw new Error('Too many requests for coaching insights. Try again later.');
  if (response.status === 502 && isRecord(result) && result.code === 'coach_bad_output') {
    throw new Error("Vega's coaching insight did not pass its checks. Try again.");
  }
  if (!response.ok) throw new Error('Could not load or generate a coaching insight from local Vega.');
  if (!isVegaInsight(result)) throw new Error('Local Vega returned an unexpected coaching insight.');
  return result;
}

export function getVegaInsight(athleteId: number, activityId: number, signal?: AbortSignal): Promise<VegaInsightResult | null> {
  return fetchVegaInsight(athleteId, activityId, 'GET', signal);
}

export function createVegaInsight(athleteId: number, activityId: number, signal?: AbortSignal): Promise<VegaInsightResult | null> {
  return fetchVegaInsight(athleteId, activityId, 'POST', signal);
}
