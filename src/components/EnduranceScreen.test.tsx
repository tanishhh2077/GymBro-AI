import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore } from '@/store/useWorkoutStore';
import { EnduranceScreen } from './EnduranceScreen';
import { WorkoutImport } from './WorkoutImport';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const firstAthlete = { id: 1, email: 'first@example.test' };
const secondAthlete = { id: 2, email: 'second@example.test' };
const activity = {
  id: 11, name: 'Synthetic easy run', sport: 'run', started_at: '2026-09-17T12:00:00Z',
  source_filename: 'synthetic.gpx', distance_m: 1000,
};
const secondActivity = { ...activity, id: 22, name: 'Second athlete run', source_filename: 'second.gpx' };
const log = { end: '2026-09-17', weeks: [{ week_start: '2026-09-14', load: 30, activity_count: 1 }] };
const insight = {
  id: 31, created_at: '2026-09-17T13:00:00Z',
  insight: {
    headline: 'Synthetic session summary', observations: [{ text: 'A short run.', metric_refs: [] }],
    likely_cause: null, suggestion: 'Keep your usual schedule.', confidence: 'low', thin_data: true,
  },
  data_used: [{ facts: { 'activity.distance_km': '1.0 km' }, model: 'mock', baseline_sessions: 0 }],
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
}

let root: Root;
let container: HTMLDivElement;
let mounted: boolean;
let logReply: ReturnType<typeof deferred<Response>>;
let insightReply: ReturnType<typeof deferred<Response>>;
let logSignal: AbortSignal | undefined;
let insightSignal: AbortSignal | undefined;

beforeEach(() => {
  logReply = deferred<Response>();
  insightReply = deferred<Response>();
  logSignal = undefined;
  insightSignal = undefined;
  // Only the external network is replaced; exercise the real client and screen.
  vi.stubGlobal('fetch', vi.fn(async (input: string, options?: RequestInit) => {
    if (input === '/vega-api/auth/me') return json(firstAthlete);
    if (input === '/vega-api/auth/login') return json(secondAthlete);
    if (input === '/vega-api/activities') {
      const athleteId = new Headers(options?.headers).get('X-Vega-Athlete');
      return json([athleteId === '2' ? secondActivity : activity]);
    }
    if (input === '/vega-api/training-log?end=2026-09-17') {
      logSignal = options?.signal ?? undefined;
      return logReply.promise;
    }
    if (input === '/vega-api/activities/11/insight') {
      insightSignal = options?.signal ?? undefined;
      return insightReply.promise;
    }
    throw new Error(`Unexpected request: ${input}`);
  }));
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  mounted = true;
});

afterEach(async () => {
  if (mounted) await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function button(name: string): HTMLButtonElement {
  const found = [...container.querySelectorAll('button')].find(element => element.textContent?.trim() === name);
  if (!found) throw new Error(`Missing button: ${name}`);
  return found;
}

async function openActivity() {
  await act(async () => root.render(<EnduranceScreen />));
  expect(container.textContent).toContain(firstAthlete.email);
  await act(async () => button('View training and insight').click());
  expect(logSignal).toBeDefined();
  expect(insightSignal).toBeDefined();
}

async function startSignIn(email: string) {
  const login = deferred<Response>();
  vi.mocked(fetch).mockImplementationOnce(() => login.promise);
  const form = container.querySelector('form')!;
  (form.elements.namedItem('email') as HTMLInputElement).value = email;
  (form.elements.namedItem('password') as HTMLInputElement).value = 'synthetic password';
  await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  return login;
}

function weeklyLoad(load: number) {
  return json({ ...log, weeks: [{ ...log.weeks[0], load }] });
}

it.each(['training log', 'insight'] as const)('clears a rejected session without waiting for the %s sibling', async stalled => {
  await openActivity();
  const rejected = stalled === 'training log' ? insightReply : logReply;
  const siblingSignal = stalled === 'training log' ? logSignal : insightSignal;
  await act(async () => rejected.resolve(new Response(null, { status: 401 })));

  expect(container.textContent).not.toContain(firstAthlete.email);
  expect(container.querySelector('li')).toBeNull();
  expect(container.querySelector('input[name=email]')).not.toBeNull();
  expect(container.querySelector('[role=alert]')?.textContent).toContain('Your Vega session ended.');
  expect(button('Sign in to Vega').disabled).toBe(false);
  expect(siblingSignal?.aborted).toBe(true);

  // An old response must not restore data or release a newer sign-in's busy state.
  const login = deferred<Response>();
  vi.mocked(fetch).mockImplementationOnce(() => login.promise);
  const form = container.querySelector('form')!;
  (form.elements.namedItem('email') as HTMLInputElement).value = secondAthlete.email;
  (form.elements.namedItem('password') as HTMLInputElement).value = 'synthetic password';
  await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  expect(button('Sign in to Vega').disabled).toBe(true);
  await act(async () => {
    if (stalled === 'training log') logReply.resolve(json(log));
    else insightReply.resolve(json(insight));
  });
  expect(button('Sign in to Vega').disabled).toBe(true);
  expect(container.textContent).not.toContain(activity.name);

  await act(async () => login.resolve(json(secondAthlete)));
  expect(container.textContent).toContain(secondAthlete.email);
  expect(container.textContent).toContain(secondActivity.name);
  expect(container.textContent).not.toContain(firstAthlete.email);
  expect(container.textContent).not.toContain(insight.insight.headline);
  expect(button('Refresh activities').disabled).toBe(false);
});

it.each(['training log', 'insight'] as const)('preserves the successful result when the %s has a service error', async failed => {
  await openActivity();
  await act(async () => {
    logReply.resolve(failed === 'training log' ? json({}, 503) : json(log));
    insightReply.resolve(failed === 'insight' ? json({}, 503) : json(insight));
  });
  expect(container.textContent).toContain(firstAthlete.email);
  expect(container.querySelector('li')?.textContent).toContain(activity.name);
  expect(container.querySelector('[role=alert]')?.textContent).toContain('Local Vega is unavailable.');
  expect(container.textContent).toContain(failed === 'training log' ? insight.insight.headline : 'Endurance training log');
  expect(button('Sign out of Vega').disabled).toBe(false);
});

it('aborts pending activity requests on unmount and ignores their late replies', async () => {
  await openActivity();
  await act(async () => root.unmount());
  mounted = false;
  expect(logSignal?.aborted).toBe(true);
  expect(insightSignal?.aborted).toBe(true);
  await act(async () => {
    logReply.resolve(json(log));
    insightReply.resolve(json(insight));
  });
  expect(container.textContent).toBe('');
});

it('keeps a new sign-in when the other request also reports an expired session', async () => {
  await openActivity();
  await act(async () => logReply.resolve(new Response(null, { status: 401 })));
  const login = await startSignIn(secondAthlete.email);

  // The first rejection already ended the old task; a second 401 from it must not cancel the new sign-in.
  await act(async () => insightReply.resolve(new Response(null, { status: 401 })));
  expect(button('Sign in to Vega').disabled).toBe(true);

  await act(async () => login.resolve(json(secondAthlete)));
  expect(container.textContent).toContain(secondAthlete.email);
  expect(container.textContent).toContain(secondActivity.name);
});

it('keeps the newer training log when a request from the expired session replies late', async () => {
  await openActivity();
  const staleLog = logReply;
  await act(async () => insightReply.resolve(new Response(null, { status: 401 })));

  logReply = deferred<Response>();
  insightReply = deferred<Response>();
  const login = await startSignIn(firstAthlete.email);
  await act(async () => login.resolve(json(firstAthlete)));
  await act(async () => button('View training and insight').click());
  await act(async () => {
    logReply.resolve(weeklyLoad(222));
    insightReply.resolve(json(insight));
  });
  expect(container.querySelector('tbody')?.textContent).toContain('222');

  await act(async () => staleLog.resolve(weeklyLoad(111)));
  expect(container.querySelector('tbody')?.textContent).toContain('222');
  expect(container.querySelector('tbody')?.textContent).not.toContain('111');
});

it('gives the watch file picker the 44 px touch target and look of the CSV and backup pickers', async () => {
  const store = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
  await act(async () => root.render(<><EnduranceScreen /><WorkoutImport store={store} onClose={() => {}} /></>));
  expect(container.textContent).toContain(firstAthlete.email);
  const picker = container.querySelector<HTMLInputElement>('#vega-watch-file')!;
  // jsdom has no layout, so the 44 px box is measured in a browser; min-h-11 is 2.75rem.
  expect(picker.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-h-11', 'file:min-h-11']));
  expect(picker.className).toBe(container.querySelector<HTMLInputElement>('#workout-import-file')!.className);
  expect([picker.type, picker.accept, picker.labels?.[0]?.textContent]).toEqual(['file', '.fit,.gpx,.tcx', 'Watch activity file']);
});
