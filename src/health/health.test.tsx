import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import App from '@/App';
import { emptyWorkoutData } from '@/core/workouts';
import type { HealthSource } from '@/mobile/healthSource';
import { dateKey, NO_MEMORY, withToday, writeMitraMemory } from '@/core/mitraMemory';
import { healthKey, sleepNeedKey } from '@/store/healthStore';
import { mitraKey } from '@/store/mitraStore';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore } from '@/store/useWorkoutStore';
import type { WorkoutData } from '@/types/workout';
import { settleLoadingScreen } from '@/testNavigation';
import { organPointers } from './organPointers';
import { parseHealthReading } from '@/core/health';
import { metricText, rangeText, sessionText } from './healthText';

// jsdom draws no 3D figure, so the heart and sleep are buttons here, as on a phone that cannot draw it.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const HOUR = 3_600_000;
const day = (ago: number, hour = 0) => { const at = new Date(); at.setHours(0, 0, 0, 0); at.setDate(at.getDate() - ago); return at.getTime() + hour * HOUR; };
const watch = { source: 'Apple Watch', app: 'com.apple.health' };
/** Yesterday's records, so the time of day the tests run at does not matter. */
const records = (over: object = {}) => ({
  from: day(90), readAt: Date.now(), failed: [], mindful: [],
  daily: { restingHeartRate: [{ at: day(2), value: 58 }, { at: day(1), value: 55 }], protein: [{ at: day(1), value: 140 }] },
  sleep: [{ ...watch, stage: 'deep', start: day(1), end: day(1, 1) }, { ...watch, stage: 'light', start: day(1, 1), end: day(1, 6.5) }],
  workouts: [{ source: 'Strava', app: 'strava', id: 'run', kind: 'run', start: day(1, 7), end: day(1, 7.5), seconds: 1800, metres: 5000 }], ...over,
});
const nothing = { daily: {}, sleep: [], workouts: [] };
let root: Root, host: HTMLDivElement;
beforeEach(() => { localStorage.clear(); host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); delete window.sormaTestHealth; });

const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
async function open(source?: Partial<HealthSource>, on = true, data: Partial<WorkoutData> = {}) {
  if (source) window.sormaTestHealth = { state: async () => ({ available: true, asked: on }), ask: async () => {}, read: async () => records(), ...source };
  if (on) localStorage.setItem(healthKey('guest'), 'on');
  const repository = createWorkoutRepository(new IDBFactory()); await repository.save(0, { ...emptyWorkoutData(), ...data });
  const store = createWorkoutStore(repository);
  await act(async () => root.render(<App workouts={store} />));
  for (let i = 0; i < 200 && !store.getState().loaded; i++) await settle();
  await settle();
}
const named = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].filter(item => (item.getAttribute('aria-label') ?? item.textContent!).trim() === name);
async function press(...names: string[]) {
  for (const name of names) {
    const target = named(name).at(-1);
    if (!target) throw new Error(`Missing ${name}`);
    await act(async () => target.click()); await settle(); await settleLoadingScreen();
  }
}
const text = () => document.body.textContent!;

it('offers Apple Health only where there is one', async () => {
  await open(undefined, false); await press('Settings');
  expect(named('Apple Health')).toHaveLength(0); expect(named('Heart')).toHaveLength(0);
});

it('connects from Settings, then shows the records and the two organs on Home', async () => {
  const ask = vi.fn(async () => {}), read = vi.fn(async () => records());
  await open({ ask, read }, false);
  expect(named('Sleep')).toHaveLength(0);
  await press('Settings', 'Apple Health');
  expect(text()).toContain('Your records stay on this iPhone'); expect(read).not.toHaveBeenCalled();
  await press('Connect Apple Health');
  expect(ask).toHaveBeenCalledTimes(1); expect(text()).toContain('140 g'); expect(text()).toContain('55 bpm');
  await press('Back to Home', 'Heart');
  expect(document.querySelector('[role="dialog"] h2')!.textContent).toBe('Heart'); expect(text()).toContain('30 min');
  await press('Sleep');
  expect(document.querySelector('[role="dialog"] h2')!.textContent).toBe('Sleep'); expect(text()).toContain('6 h 30 min');
  await press('Legs');
  expect(document.querySelector('[role="dialog"] h2')!.textContent).toBe('Legs');
});

/** Two weeks of nights ending this morning, the last one as long as given. A day is under way at any hour the test runs. */
const fortnight = (last: number) => { const now = Date.now(); return { readAt: now, sleep: Array.from({ length: 14 }, (_, i) => { const end = now - i * 24 * HOUR - 2 * HOUR; return { ...watch, stage: 'asleep', start: end - (i ? 8 : last) * HOUR, end }; }) }; };
const legDay = (daysAgo: number, done = true) => { const at = Date.now() - daysAgo * 24 * HOUR; return { id: 'w', name: 'Leg Day', unit: 'kg' as const, startedAt: at, finishedAt: done ? at : null,
  exercises: [{ id: 'e', name: 'Back squat', targetSets: 3, targetReps: 5, sets: [1, 2, 3].map(i => ({ id: `s${i}`, reps: 5, weight: 100 })) }] }; };

it('shows sleep debt and offers a lighter workout after a short night, or the one planned', async () => {
  await open({ read: async () => records(fortnight(5)) }, true, { history: [legDay(4)] });
  expect(text()).toContain('Slept 5 h, so go lighter if you like');
  await press('Sleep');
  expect(text()).toContain('3 h of sleep debt'); expect(text()).toContain('You slept 5 h. Many people lift a little less');
  expect(named('As planned')).toHaveLength(1);
  await press('Lighter Leg Day');
  expect(text()).toContain('One set fewer of each after a short night'); expect(text()).toContain('2 × 5');
  // The lighter day is done; the one after it has all its sets again.
  await press('Start workout', 'Done', 'Skip rest', 'Done', 'Finish workout', 'Finish', 'Lift');
  await press([...document.querySelectorAll('button')].map(item => item.textContent!.trim()).find(name => name.startsWith('Leg Day'))!);
  expect(text()).toContain('3 × 5');
});

it('keeps the planned workout after enough sleep, and says nothing of training once it is done', async () => {
  await open({ read: async () => records(fortnight(8)) }, true, { history: [legDay(4)] });
  await press('Sleep');
  expect(text()).toContain('No sleep debt'); expect(named('Open Leg Day')).toHaveLength(1); expect(named('As planned')).toHaveLength(0);
});
it('takes nothing more off a workout Mitra already made lighter', async () => {
  localStorage.setItem(mitraKey('guest'), writeMitraMemory(withToday(NO_MEMORY, Date.now(), 'easier', 'you asked for it')));
  await open({ read: async () => records(fortnight(5)) }, true, { history: [legDay(4)] });
  expect(text()).toContain('Lighter today, because you asked for it');
  await press('Sleep');
  expect(named('Lighter Leg Day')).toHaveLength(0);
  await press('Open Leg Day');
  expect(text()).toContain('2 × 5');
});
it('offers no workout on a day the person keeps free', async () => {
  localStorage.setItem(mitraKey('guest'), writeMitraMemory({ ...NO_MEMORY, datesOff: [dateKey(Date.now())] }));
  await open({ read: async () => records(fortnight(5)) }, true, { history: [legDay(4)] });
  expect(text()).toContain('Rest day'); await press('Sleep');
  expect(text()).toContain('3 h of sleep debt'); expect(named('Lighter Leg Day')).toHaveLength(0);
});
it('offers no workout while one is under way', async () => {
  await open({ read: async () => records(fortnight(5)) }, true, { active: legDay(0, false) });
  await press('Back to Home', 'Sleep');
  expect([...document.querySelectorAll('dt')].some(item => item.textContent!.startsWith('Best time'))).toBe(false); expect(named('Lighter Leg Day')).toHaveLength(0);
});

it('remembers the sleep someone needs, and nothing of their records', async () => {
  await open({ read: async () => records(fortnight(8)) }); await press('Sleep', 'More sleep');
  expect(localStorage.getItem(sleepNeedKey('guest'))).toBe(String(8.25 * HOUR)); expect(text()).toContain('of sleep debt');
  expect(Object.keys(localStorage).filter(key => /sleep|health/.test(key)).sort()).toEqual([healthKey('guest'), sleepNeedKey('guest')].sort());
});

it('shows the nights alone until there are enough for the rest', async () => {
  await open({ read: async () => records() }); await press('Sleep');
  expect(text()).toContain('once there are seven recent nights'); expect(named('Today')).toHaveLength(0);
});

it('names only the organ there are records for', async () => {
  await open({ read: async () => records({ sleep: [] }) });
  expect(named('Heart')).toHaveLength(1); expect(named('Sleep')).toHaveLength(0);
});

it.each([['NOT_SIGNED', 'installed without that permission'], ['LOCKED', 'while the iPhone is locked'], ['FAILED', 'could not be read just now']])('says why Health gave nothing: %s', async (code, words) => {
  await open({ read: async () => { throw Object.assign(new Error('no'), { code }); } });
  await press('Settings', 'Apple Health');
  expect(text()).toContain(words); expect(named('Try again')).toHaveLength(1);
});

it('says when some records could not be read, instead of calling them missing', async () => {
  const read = vi.fn(async () => records({ ...nothing, failed: ['sleep'] })); await open({ read }); await press('Settings', 'Apple Health');
  expect(text()).toContain('Some records could not be read just now.'); expect(text()).not.toContain('Nothing to show yet.');
  await press('Try again'); expect(read).toHaveBeenCalledTimes(2);
});

it('points to the Health app when nothing came, and forgets the numbers when turned off', async () => {
  await open({ read: async () => records(nothing) }); await press('Settings', 'Apple Health');
  expect(text()).toContain('Nothing to show yet.');
  await press('Stop using Apple Health');
  expect(named('Connect Apple Health')).toHaveLength(1); expect(localStorage.getItem(healthKey('guest'))).toBeNull();
});

it('puts a number beside an organ only while it is recent', () => {
  const now = Date.now(), reading = (ago: number) => parseHealthReading(records({ daily: { restingHeartRate: [{ at: day(ago), value: 55 }] } }));
  expect(organPointers(reading(1), now)).toEqual([{ organ: 'heart', value: '55 bpm' }, { organ: 'brain' }]);
  expect(organPointers(reading(3), now)[0]).toEqual({ organ: 'heart' });
  const last = parseHealthReading(records({ readAt: day(0, 8), sleep: [{ ...watch, stage: 'asleep', start: day(0), end: day(0, 7.2) }] }));
  expect(organPointers(last, day(0, 8))[1]).toEqual({ organ: 'brain', value: '7 h 12' });
});

it('gives a range of times to the quarter hour, without dates when it passes midnight', () => {
  expect(rangeText(day(0, 17.8), day(0, 20.2))).toMatch(/^5:45\D+8:15/); expect(rangeText(day(0, 23.3), day(-1, 1.7))).toMatch(/^11:15 PM – 1:45 AM$/);
});

it('gives a swim in yards or metres, like the goals', () => {
  const swim = { id: 's', kind: 'swim', source: 'Watch', app: 'watch', start: 0, end: 1, seconds: 2400, metres: 1900 } as const;
  expect(sessionText(swim, 'lb')).toBe('Swim, 2,080 yards'); expect(sessionText(swim, 'kg')).toBe('Swim, 1,900 m');
  expect(metricText('swimDistance', 1900, 'lb')).toBe('2,080 yards'); expect(sessionText({ ...swim, kind: 'run' }, 'kg')).toBe('Run, 1.9 km');
});
