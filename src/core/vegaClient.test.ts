import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createVegaInsight, getVegaInsight, getVegaSession, getVegaTrainingLog, importVegaActivity,
  listVegaActivities, signInToVega, signOutOfVega, VegaSessionExpired,
} from './vegaClient';

const activity = {
  id: 7, name: 'Easy run', sport: 'running', started_at: '2026-09-17T12:00:00+00:00',
  source_filename: '2026-09-17_run_easy.gpx', distance_m: 5000,
};
const insight = {
  id: 3, created_at: '2026-09-17T13:00:00+00:00',
  insight: {
    headline: 'Session summary', observations: [{ text: 'Steady pace.', metric_refs: ['activity.distance_km'] }],
    likely_cause: null, suggestion: 'Keep the next run easy.', confidence: 'low', thin_data: true,
  },
  data_used: [{ facts: { 'activity.distance_km': 5 }, model: 'mock' }],
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function answer(...responses: Response[]) {
  const fetchMock = vi.fn<typeof fetch>();
  for (const response of responses) fetchMock.mockResolvedValueOnce(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('Vega session requests', () => {
  it('treats 401 as signed out and reads a valid session', async () => {
    answer(json({ detail: 'Not signed in' }, 401), json({ id: 4, email: 'athlete@example.test', role: 'athlete' }));
    await expect(getVegaSession()).resolves.toBeNull();
    await expect(getVegaSession()).resolves.toEqual({ id: 4, email: 'athlete@example.test' });
  });

  it('rejects a session without a positive whole-number id', async () => {
    answer(json({ id: 0, email: 'athlete@example.test' }), json({ id: '4', email: 'athlete@example.test' }));
    await expect(getVegaSession()).rejects.toThrow('unexpected sign-in response');
    await expect(getVegaSession()).rejects.toThrow('unexpected sign-in response');
  });

  it('sends sign-in to the same-origin proxy without caching', async () => {
    const fetchMock = answer(json({ id: 4, email: 'athlete@example.test' }));
    await signInToVega('athlete@example.test', 'secret password');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/vega-api/auth/login');
    expect(init).toMatchObject({ method: 'POST', cache: 'no-store', credentials: 'same-origin' });
  });

  it('tells a wrong password apart from a server failure and a missing service', async () => {
    answer(json({}, 401), json({}, 500));
    await expect(signInToVega('a@example.test', 'x')).rejects.toThrow('Email or password is incorrect.');
    await expect(signInToVega('a@example.test', 'x')).rejects.toThrow('Local Vega is unavailable');
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(signInToVega('a@example.test', 'x')).rejects.toThrow('Could not connect to local Vega');
  });

  it('passes an abort through instead of reporting Vega as down', async () => {
    const controller = new AbortController();
    controller.abort();
    const aborted = new DOMException('Aborted', 'AbortError');
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockRejectedValue(aborted));
    await expect(getVegaSession(controller.signal)).rejects.toBe(aborted);
  });

  it('says how to fix it when Vega refuses this page address', async () => {
    // Vega's OriginCheckMiddleware answer when the page's origin is not in CORS_ORIGINS.
    const refused = () => json({ detail: 'Request from another site refused' }, 403);
    answer(refused(), refused(), refused());
    const advice = `Local Vega refused requests from ${window.location.origin}. Add that address to `
      + 'CORS_ORIGINS in vega/.env and run docker compose up again.';
    await expect(signInToVega('a@example.test', 'x')).rejects.toThrow(advice);
    await expect(signOutOfVega()).rejects.toThrow(advice);
    await expect(importVegaActivity(4, new File(['<gpx/>'], 'run.gpx'))).rejects.toThrow(advice);
  });

  it('keeps the usual message for any other refusal', async () => {
    answer(json({ detail: 'Admins only' }, 403));
    await expect(signInToVega('a@example.test', 'x')).rejects.toThrow('Could not sign in to local Vega.');
  });

  it('accepts a signed-out answer to sign-out', async () => {
    answer(new Response(null, { status: 204 }), json({}, 401), json({}, 400));
    await expect(signOutOfVega()).resolves.toBeUndefined();
    await expect(signOutOfVega()).resolves.toBeUndefined();
    await expect(signOutOfVega()).rejects.toThrow('Could not sign out');
  });
});

describe('Vega athlete requests', () => {
  it('names the athlete on screen in every request and ends the session on 401', async () => {
    const fetchMock = answer(json([activity]), json({}, 401));
    await expect(listVegaActivities(4)).resolves.toEqual([activity]);
    expect(new Headers(fetchMock.mock.calls[0]![1]!.headers).get('X-Vega-Athlete')).toBe('4');
    await expect(listVegaActivities(4)).rejects.toBeInstanceOf(VegaSessionExpired);
  });

  it.each([
    ['a negative distance', { ...activity, distance_m: -1 }],
    ['an unreadable start time', { ...activity, started_at: 'yesterday' }],
    ['a fractional id', { ...activity, id: 7.5 }],
  ])('rejects an activity list with %s', async (_case, bad) => {
    answer(json([activity, bad]));
    await expect(listVegaActivities(4)).rejects.toThrow('unexpected activity list');
  });

  it('checks the file name and size before sending a watch file', async () => {
    const fetchMock = answer();
    await expect(importVegaActivity(4, new File(['x'], 'clip.mp4'))).rejects.toThrow('FIT, GPX, or TCX');
    const large = new File(['x'], 'ride.fit');
    Object.defineProperty(large, 'size', { value: 50 * 1024 * 1024 + 1 });
    await expect(importVegaActivity(4, large)).rejects.toThrow('50 MiB or smaller');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns each per-file import outcome and rejects inconsistent ones', async () => {
    const file = () => new File(['<gpx/>'], 'run.gpx');
    const result = { file: 'run.gpx', message: null, warnings: [] };
    answer(
      json({ results: [{ ...result, status: 'imported', activity }] }),
      json({ results: [{ ...result, status: 'duplicate', activity: null }] }),
      json({ results: [{ ...result, status: 'duplicate', activity }] }),
      json({ results: [] }),
    );
    await expect(importVegaActivity(4, file())).resolves.toMatchObject({ status: 'imported', activity });
    await expect(importVegaActivity(4, file())).resolves.toMatchObject({ status: 'duplicate' });
    await expect(importVegaActivity(4, file())).rejects.toThrow('unexpected import result');
    await expect(importVegaActivity(4, file())).rejects.toThrow('unexpected import result');
  });

  it('accepts only the training log for the requested end date', async () => {
    const week = { week_start: '2026-09-14', load: 41.5, activity_count: 1 };
    answer(json({ end: '2026-09-17', weeks: [week] }), json({ end: '2026-09-18', weeks: [week] }));
    await expect(getVegaTrainingLog(4, '2026-09-17')).resolves.toEqual([week]);
    await expect(getVegaTrainingLog(4, '2026-09-17')).rejects.toThrow('unexpected training log');
  });

  it('reads saved insights, reports coach failures and rejects malformed evidence', async () => {
    answer(
      json({ code: 'no_insight' }, 404),
      json(insight, 201),
      json({ code: 'coach_bad_output' }, 502),
      json({ ...insight, data_used: [{ facts: { 'activity.distance_km': null } }] }, 201),
    );
    await expect(getVegaInsight(4, 7)).resolves.toBeNull();
    await expect(createVegaInsight(4, 7)).resolves.toEqual(insight);
    await expect(createVegaInsight(4, 7)).rejects.toThrow('did not pass its checks');
    await expect(createVegaInsight(4, 7)).rejects.toThrow('unexpected coaching insight');
  });
});
