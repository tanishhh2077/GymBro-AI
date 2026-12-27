import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { MotionGlobalConfig } from 'framer-motion';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRoutineShare } from '@/core/routineShare';
import { createWorkoutBackup } from '@/core/workoutBackup';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { createSessionStore, type SessionStore } from '@/store/useSessionStore';
import type { WorkoutData } from '@/types/workout';
import { createSyncSlot } from '@/store/autoSync';
import { AccountPanel } from '@/components/AccountPanel';
import { prepareNavigation, settleLoadingScreen } from './testNavigation';
import { auditStructure, doubledAnnouncements, watchAnnouncements, type Announcement, type Structure } from './testStructure';
import App from './App';
// Loaded with this file, so their one-time transform finishes before any test's timeout starts.
import '@/components/AnalysisWorkspace';
import '@/components/WorkoutBackup';
import '@/components/WorkoutHistory';
import '@/components/WorkoutRoutines';
import '@/components/WorkoutProgress';
import '@/components/BodyLog';
import '@/components/HelpCenter';

// Screen-reader users move through a screen by its headings and landmarks and hear its live regions. This walks
// every screen and state with synthetic data and checks the structure a screen reader meets on each one.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
let session: SessionStore;
let watch: ReturnType<typeof watchAnnouncements>;

const day = (n: number) => Date.UTC(2026, 11, n, 18);
const library = (active = false): WorkoutData => ({
  version: 7, revision: 0,
  active: active ? { id: 'w-active', name: 'Synthetic push', unit: 'kg', startedAt: day(20), finishedAt: null,
    exercises: [{ id: 'a1', name: 'Bench press', sets: [{ id: 'as1', reps: 5, weight: 60 }, { id: 'as2', reps: 5, weight: 62.5 }] },
      { id: 'a2', name: 'Pull-up', bodyweight: true, sets: [] }] } : null,
  history: [
    { id: 'h1', name: 'Synthetic upper', unit: 'kg', startedAt: day(10), finishedAt: day(10) + 3_600_000, note: 'Felt fine.',
      exercises: [{ id: 'e1', name: 'Bench press', sets: [{ id: 's1', reps: 8, weight: 60 }, { id: 's2', reps: 6, weight: 65, kind: 'regular' }] },
        { id: 'e2', name: 'Row', sets: [{ id: 's3', reps: 10, weight: 50, kind: 'warmup' }] }] },
    { id: 'h2', name: 'Synthetic lower', unit: 'kg', startedAt: day(12), finishedAt: day(12) + 3_600_000,
      exercises: [{ id: 'e3', name: 'Back squat', sets: [{ id: 's4', reps: 5, weight: 100 }] }, { id: 'e4', name: 'Bench press', sets: [{ id: 's5', reps: 5, weight: 70 }] }] },
  ],
  routines: [{ id: 'r1', name: 'Upper day', unit: 'kg', exercises: [{ id: 're1', name: 'Bench press', targetSets: 3, targetReps: 8 }, { id: 're2', name: 'Row' }] }],
  goals: [{ id: 'g1', name: 'Bench press', unit: 'kg', weight: 80, reps: 5, createdAt: day(11) }],
  bodyLog: [{ id: 'b1', date: day(9), weight: 80, unit: 'kg', note: 'Morning' }, { id: 'b2', date: day(15), weight: 79.5, unit: 'kg' }],
});

beforeEach(async () => {
  MotionGlobalConfig.skipAnimations = true;
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  // jsdom cannot load, decode or draw video.
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  localStorage.setItem('gymbro-intro-v1', 'seen');
  repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository);
  session = createSessionStore({ createObjectURL: () => 'blob:synthetic', revokeObjectURL: () => {} });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => {
  watch?.stop();
  await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); vi.restoreAllMocks();
  MotionGlobalConfig.skipAnimations = false;
});

function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => { const off = store.subscribe(s => { if (!s.busy) { off(); resolve(); } }); });
}
const tick = (ms = 0) => act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); });
async function waitFor(done: () => boolean) {
  for (let i = 0; i < 200 && !done(); i++) await tick(10);
  if (!done()) throw new Error('Timed out');
}
/** Render the app and return what its live regions said while the library loaded. */
async function render(data?: WorkoutData, extra: Partial<Parameters<typeof App>[0]> = {}) {
  if (data) await repository.save(0, data);
  watch = watchAnnouncements(document.body);
  await act(async () => root.render(<App workouts={store} session={session} {...extra} />));
  await act(idle); await tick();
  return watch.take();
}
function find(name: string | RegExp) {
  return [...document.querySelectorAll('button, summary')].find(element => {
    const text = element.getAttribute('aria-label') ?? element.textContent?.trim() ?? '';
    return typeof name === 'string' ? text === name : name.test(text);
  }) as HTMLElement | undefined;
}
function button(name: string | RegExp) {
  const found = find(name);
  if (!found) throw new Error(`Missing button: ${name}`); return found;
}
async function press(name: string | RegExp) {
  if (typeof name === 'string') {
    const target = await prepareNavigation(name);
    if (target === null) throw new Error(`Cannot reach ${name}`);
    name = target;
  }
  const target = button(name);
  await act(async () => { target.click(); });
  await act(idle); await settleLoadingScreen(); await tick();
}
async function chooseFile(input: HTMLInputElement, file: File) {
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await tick(50); await tick(50);
}
function type(field: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
function choose(select: HTMLSelectElement, value: string) {
  act(() => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); });
}

/**
 * Check the screen on show and what its live regions said since the last check. A null `h1` is a modal
 * dialog, which is the whole screen while it is open.
 */
function check(label: string, h1: string | RegExp | null): Structure & { heard: Announcement[] } {
  const structure = auditStructure(h1);
  const heard = watch.take();
  expect([...structure.problems, ...doubledAnnouncements(heard)], label).toEqual([]);
  return { ...structure, heard };
}
const spoken = (heard: Announcement[]) => heard.filter(entry => !entry.inserted).map(entry => entry.text);

it('says nothing while the library loads, before the person has done anything', async () => {
  const heard = await render(library());
  expect(spoken(heard)).toEqual([]);
  check('Home', 'Workout');
  // A save the person asked for is still reported.
  await press('Settings');
  await press('Body log');
  await press('Add entry');
  type(container.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!, '81');
  watch.take();
  await act(async () => { button('Save entry').click(); }); await act(idle); await tick();
  expect(spoken(watch.take())).toContain('Logged sets are saved on this device');
});

it('keeps one h1 on Home and a dialog title in the first-run intro', async () => {
  await render(library());
  await press('Show intro again');
  expect(check('Intro', null).headings).toEqual(['[Welcome to Narova] h2 Welcome to Narova', '[Welcome to Narova] h3 Log workouts and routines']);
  await press('Next');
  check('Intro step 2', null);
  await press('Skip intro');
  check('Home after the intro', 'Workout');
});

it('names and describes the Settings sheet', async () => {
  await render(library());
  await press('Settings');
  expect(check('Settings sheet', null).headings).toEqual(['[Settings] h2 Settings']);
});

it('keeps History, its calendar, detail and correction in order and its match count in one region', async () => {
  await render(library());
  await press('History');
  check('History list', 'Workout history');
  await press('Show calendar');
  check('History calendar', 'Workout history');
  await press('Previous month');
  check('History calendar, previous month', 'Workout history');
  const count = [...container.querySelectorAll('[role="status"]')].find(region => region.textContent?.endsWith('workouts match'))!;
  type(container.querySelector<HTMLInputElement>('input[type="search"]')!, 'lower'); await tick();
  expect(spoken(check('History search', 'Workout history').heard)).toEqual(['1 of 2 workouts match']);
  type(container.querySelector<HTMLInputElement>('input[type="search"]')!, ''); await tick();
  const dates = container.querySelectorAll<HTMLInputElement>('input[type="date"]');
  type(dates[0], '2026-12-20'); type(dates[1], '2026-12-01'); await tick();
  const alert = container.querySelector('[role="alert"]');
  expect(alert?.textContent).toBe('From date must be on or before To date.');
  // The alert is its own element: turning the count's region into it would take the status off the page.
  expect(alert).not.toBe(count);
  expect(count.isConnected && count.getAttribute('role')).toBe('status');
  check('History filter error', 'Workout history');
  await press('Clear filters');
  // The count is said from the region that was already there, not from a status that replaced the alert.
  expect(count.isConnected && count.getAttribute('role')).toBe('status');
  expect(spoken(check('History filters cleared', 'Workout history').heard)).toEqual(['2 of 2 workouts match']);
  await press(/^Synthetic upper/);
  check('History detail', 'Synthetic upper');
  await press('Edit completed workout');
  check('History correction', 'Edit completed workout');
});

it('keeps the summary outline, opened from History and after finishing', async () => {
  await render(library());
  await press('History');
  await press(/^Synthetic upper/);
  await press('View summary');
  check('Summary', 'Workout complete');
  await act(async () => root.unmount());
  container.replaceChildren(); root = createRoot(container);
  store = createWorkoutStore(repository = createWorkoutRepository(new IDBFactory()));
  await render(library(true));
  await press('Workout');
  await press('Remove exercise Pull-up');
  await press('Finish workout');
  check('Summary after finishing', 'Workout complete');
});

it('gives Progress records their own heading and says a period change briefly', async () => {
  await render(library());
  await press('Progress');
  check('Progress', 'Progress');
  await press(/^Open details for Bench press/);
  const detail = check('Progress exercise detail', 'Bench press (kg)');
  // The record cards and tables sit under a records heading, not under Goals above them.
  const records = detail.headings.indexOf('h3 Heaviest logged set');
  expect(detail.headings.slice(0, records).filter(entry => entry.startsWith('h2 ')).at(-1)).toBe('h2 All-time records');
  choose(container.querySelector<HTMLSelectElement>('#progress-period')!, 'three-months'); await tick();
  // The period line is said, not every card, chart label and table cell below it.
  expect(spoken(check('Progress detail, period changed', 'Bench press (kg)').heard))
    .toEqual(['Records for Three months from regular sets. Warm-ups are excluded.']);
  choose(container.querySelector<HTMLSelectElement>('#progress-period')!, 'all'); await tick();
  watch.take();
  await press('Add goal');
  check('Progress goal form', 'Bench press (kg)');
  await press('Back to Progress');
  choose(container.querySelector<HTMLSelectElement>('#progress-period')!, 'month'); await tick();
  expect(spoken(check('Progress, period changed', 'Progress').heard)).toEqual(['Records for Last month']);
});

it('keeps each Progress empty state to its message, with its title and actions beside it', async () => {
  const bench = (id: string, finishedAt: number, kind?: 'warmup') => ({ id, name: 'Synthetic old', unit: 'kg' as const, startedAt: finishedAt - 3_600_000, finishedAt,
    exercises: [{ id: `${id}-e`, name: 'Bench press', sets: [{ id: `${id}-s`, reps: 5, weight: 60, ...(kind ? { kind } : {}) }] }] });
  const setHistory = (history: WorkoutData['history']) => act(async () => store.setState({ data: { ...store.getState().data, history, goals: [] } }));
  await render({ ...library(), history: [], goals: [] });
  await press('Progress');
  check('Progress, no workouts', 'Progress');
  expect(container.textContent).toContain('No workouts logged yet');
  await setHistory([bench('w1', day(10), 'warmup')]);
  check('Progress, only warm-ups', 'Progress');
  expect(container.textContent).toContain('No regular sets logged yet');
  // Records older than the shortest period leave that period empty, on the list and in the detail view.
  await setHistory([bench('w1', Date.UTC(2020, 0, 6, 18))]);
  choose(container.querySelector<HTMLSelectElement>('#progress-period')!, 'month'); await tick();
  check('Progress, empty period', 'Progress');
  expect(container.textContent).toContain('No regular sets in this period');
  await press(/^Open details for Bench press/);
  check('Progress detail, empty period', 'Bench press (kg)');
  expect(container.textContent).toContain('No regular sets in this period');
  await setHistory([bench('w1', day(10), 'warmup')]);
  check('Progress detail, only warm-ups', 'Bench press (kg)');
  expect(container.textContent).toContain('Log a regular set of this exercise');
  await setHistory([]);
  check('Progress detail, no workouts left', 'Bench press (kg)');
  expect(container.textContent).toContain('No completed workouts left for this exercise');
});

it('keeps the storage alert and Progress reload notice to their message, with Reload beside them', async () => {
  await render(library());
  await press('Progress');
  await act(async () => store.setState({ needsReload: true, loadFailed: true, error: 'Synthetic saved workouts could not be read.' }));
  check('Progress, reload needed', 'Progress');
  expect(container.textContent).toContain('Workout data unavailable');
});

it('keeps the finish problem to its message, with its fix beside it', async () => {
  await render(library(true));
  await press('Workout');
  await press('Finish workout');
  check('Finish refused, empty exercise', 'Synthetic push');
  expect(container.textContent).toContain('Remove empty exercise and finish');
});

it('keeps the analysis link notices to their message, with Analyze without linking beside them', async () => {
  await render(library(true));
  await press('Workout');
  await press('Analyze video for set 1 of Bench press');
  check('Analyze, set pending', analyzeTitle);
  expect(container.textContent).toContain('For your logged set 1 of Bench press');
  await act(async () => { await store.getState().removeSet('a1', 'as1'); }); await tick();
  check('Analyze, pending set gone', analyzeTitle);
  expect(container.textContent).toContain('That set is no longer available');
});

it('keeps the body log form under Entries', async () => {
  await render(library());
  await press('Body log');
  check('Body log', 'Body log');
  await press('Add entry');
  check('Body log entry form', 'Body log');
  await press('Cancel');
  await press(/^Edit entry for/);
  check('Body log edit form', 'Body log');
});

it('keeps Routines, the editor, sharing and the import preview in order', async () => {
  await render(library());
  await press('Routines');
  check('Routines', 'Routines');
  await press('Edit routine Upper day');
  check('Routine editor', 'Edit routine');
  await press('Cancel routine edit');
  await press('New routine');
  check('New routine', 'New routine');
  await press('Cancel routine edit');
  await press('Share routine Upper day');
  check('Routine export', 'Routines');
  await press('Close routine sharing');
  await press('Import routine file');
  check('Routine import', 'Routines');
  const share = createRoutineShare({ id: 'x', name: 'Shared legs', unit: 'kg', exercises: [{ id: 'x1', name: 'Back squat', targetSets: 3, targetReps: 5 }] });
  // The import screen loads on first use, which can take longer than a tick.
  await waitFor(() => container.querySelector('#routine-share-file-input') !== null);
  await chooseFile(container.querySelector<HTMLInputElement>('#routine-share-file-input')!, new File([share], 'legs.json', { type: 'application/json' }));
  check('Routine import preview', 'Routines');
  await press('Import this routine');
  check('Routine imported', 'Routines');
});

it('keeps Help and its search results in order', async () => {
  await render(library());
  await press('Help');
  check('Help', 'Help');
  const search = container.querySelector<HTMLInputElement>('input[type="search"]')!;
  type(search, 'backup'); await tick();
  expect(spoken(check('Help search', 'Help').heard)).toEqual(['3 help topics']);
  type(search, 'zzqx nothing'); await tick();
  check('Help search, no match', 'Help');
});

it('gives the CSV import screen its own h1, and keeps Backup and its previews in order', async () => {
  await render(library());
  await press('Backup and restore');
  check('Backup', 'Backup and restore');
  const other = { ...library(), history: [{ ...library().history[0], id: 'h9', name: 'Synthetic restored' }], routines: [], goals: [], bodyLog: [] };
  await chooseFile(container.querySelector<HTMLInputElement>('#workout-backup-file')!, new File([createWorkoutBackup(other, 1000)], 'synthetic-backup.json'));
  check('Restore preview', 'Backup and restore');
  await press('Restore additions');
  check('Restore done', 'Backup and restore');
  await press('Import workout CSV');
  await waitFor(() => !container.textContent?.includes('Opening CSV import'));
  check('CSV import', 'Import workout CSV');
  const importer = container.querySelector('section[aria-labelledby="workout-import-title"]')!;
  choose(importer.querySelector('select')!, 'kg');
  type(importer.querySelector<HTMLInputElement>('input[type="number"]')!, '0');
  const csv = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps\n2025-01-02 18:00:00,Synthetic csv,45m,Bench Press,1,60,8';
  await chooseFile(importer.querySelector<HTMLInputElement>('input[type="file"]')!, new File([csv], 'synthetic.csv'));
  expect(check('CSV import preview', 'Import workout CSV').headings).toEqual(['h1 Import workout CSV', 'h2 Import preview']);
});

it('keeps Account in order', async () => {
  await render(library(), { accountPanel: <AccountPanel service={null} sync={createSyncSlot()}
    account={{ id: 'synthetic', email: 'synthetic@example.invalid' }} onAddLeft={() => {}} onSignOut={async () => {}} onDelete={async () => {}} />,
    accountLabel: 'synthetic@example.invalid' });
  await press('Account');
  check('Account', 'Account');
});

it('keeps the active workout and its timer in order with every panel open', async () => {
  await render(library(true));
  await press('Workout');
  check('Active workout', 'Synthetic push');
  await press('Start rest for Bench press');
  check('Rest started', 'Synthetic push');
  await press('Repeat last set for Bench press');
  check('Set repeated', 'Synthetic push');
  await press(/^Edit set 1 for Bench press/);
  check('Set edit', 'Synthetic push');
  await act(async () => { for (const details of container.querySelectorAll('details')) details.open = true; }); await tick();
  check('Active workout with every panel open', 'Synthetic push');
  await act(async () => button('Workout').click()); await tick();
  check('Home with an active workout', 'Workout');
  await act(async () => root.unmount());
  container.replaceChildren(); root = createRoot(container);
  store = createWorkoutStore(repository = createWorkoutRepository(new IDBFactory()));
  await render(library());
  await press('Workout');
  check('Start workout', 'Start a workout');
});

// The h1 is the screen's tagline rather than its name; that wording is a product choice, recorded in the report.
const analyzeTitle = 'See your exercise pose,sample by sample.';

it('keeps Analyze in order, empty and after a clip with no pose', async () => {
  await render(library());
  await press('Analyze');
  check('Analyze, empty', analyzeTitle);
  session.getState().setAnalysisExercise('back-squat');
  await act(async () => session.setState({ clips: [{ id: 'c', name: 'no-person.mp4', url: 'blob:synthetic', source: 'upload', angle: 'side', status: 'no-pose',
    pose: { frames: [], fps: 30, duration: 4, width: 640, height: 360, delegate: 'CPU', coverage: { totalFrames: 120, framesWithPose: 0, detectionRate: 0, meanVisibility: 0 } } }] }));
  await tick();
  check('Analyze, no pose', analyzeTitle);
});

it('keeps labeling in order and says a mark once', async () => {
  const landmarks = Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility: .9 }));
  session.getState().setAnalysisExercise('back-squat');
  session.setState({ clips: [{ id: 'c', name: 'synthetic.mp4', url: 'blob:synthetic', source: 'upload', angle: 'side', status: 'ready',
    pose: { frames: [{ index: 0, time: 0, landmarks, worldLandmarks: null }, { index: 1, time: 1, landmarks, worldLandmarks: null }], fps: 30, duration: 5, width: 640, height: 360, delegate: 'CPU',
      coverage: { totalFrames: 2, framesWithPose: 2, detectionRate: 1, meanVisibility: .9 } } }] });
  await render(library());
  await press('Analyze');
  check('Analyze, ready', analyzeTitle);
  await press('Label reps');
  check('Labeling', analyzeTitle);
  await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 's' })); }); await tick();
  expect(spoken(check('Labeling, mark added', analyzeTitle).heard)).toEqual(['Rep start marked at 0.00 s.']);
});
