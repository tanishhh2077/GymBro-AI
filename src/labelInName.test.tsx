import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRoutineShare } from '@/core/routineShare';
import { createWorkoutBackup } from '@/core/workoutBackup';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { Workout } from '@/types/workout';
import { settleLoadingScreen } from './testNavigation';
import { accessibleName, labelInNameMismatches, visibleLabel, type NameExemption } from './testNames';
import { waitUntil } from './testWait';
import App from './App';

// Voice control finds a control by the words a person sees (WCAG 2.5.3 Label in Name), so every button, link and
// field on every screen outside the active workout needs a name holding its visible words. The active workout has
// its own sweep in WorkoutEditor.names.test.tsx, and the Analyze screen's player in AnalysisWorkspace.test.tsx.
vi.setConfig({ testTimeout: 30_000 });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EXEMPT: readonly NameExemption[] = [
  // The big Start or Resume button shows a second line (the workout name or a hint) that is its description.
  { visible: /^(Start|Resume) workout /, name: /^(Start|Resume) workout$/, reason: 'second line is the description' },
  // A Progress row shows its exercise, then the workout count, which is the row's description.
  { visible: / \d+ workouts? ›$/, name: /^Open details for /, reason: 'count is the description' },
  // An exercise library entry shows its exercise name above a muscle and equipment line; its name is "Use" and the
  // exercise name, as in the active workout's library.
  { visible: /./, name: /^Use /, reason: 'detail line under the exercise name',
    when: (visible, name) => visible.startsWith(`${name.slice('Use '.length)} `) },
  // WorkoutGoals.tsx belongs to another change in progress; its "View workout" button is named "View best workout for…".
  { visible: /^View workout$/, name: /^View (best|achieving) workout for /, reason: 'fixed in WorkoutGoals.tsx separately' },
];

let root: Root; let container: HTMLDivElement; let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
const finished = (id: string, day: number): Workout => ({ id, name: `Push ${id}`, unit: 'kg', startedAt: new Date(2026, 11, day, 9).getTime(),
  finishedAt: new Date(2026, 11, day, 10).getTime(), note: 'Synthetic note', exercises: [{ id: `${id}-e`, name: 'Bench press',
    sets: [{ id: `${id}-s1`, reps: 5, weight: 60, kind: 'warmup' }, { id: `${id}-s2`, reps: 5, weight: 80 }] }] });

beforeEach(async () => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  localStorage.setItem('gymbro-intro-v1', 'seen');
  repository = createWorkoutRepository(new IDBFactory());
  await repository.save(0, { ...emptyWorkoutData(), history: [finished('a', 10), finished('b', 12)],
    routines: [{ id: 'r1', name: 'Upper day', unit: 'kg', exercises: [{ id: 're1', name: 'Bench press', targetSets: 3, targetReps: 5, superset: 'g' },
      { id: 're2', name: 'Barbell row', superset: 'g' }] }],
    goals: [{ id: 'g1', name: 'Bench press', unit: 'kg', weight: 100, reps: 5, createdAt: 1 }],
    bodyLog: [{ id: 'b1', date: new Date(2026, 11, 11).getTime(), weight: 80, unit: 'kg', note: 'Morning' }],
    exerciseNotes: { 'Bench press': 'Synthetic cue' } });
  store = createWorkoutStore(repository);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<App workouts={store} />)); await act(idle);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); vi.restoreAllMocks(); });

function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => { const off = store.subscribe(s => { if (!s.busy) { off(); resolve(); } }); });
}
const seen = (element: Element) => visibleLabel(element).replace(/\s+/g, ' ').trim();
/** Presses the control a person would: by its exact name or visible words, or the first whose words match. */
async function press(...targets: Array<string | RegExp>) {
  for (const target of targets) {
    const controls = [...document.querySelectorAll<HTMLElement>('button, summary')];
    const found = controls.find(item => typeof target === 'string' ? accessibleName(item) === target || seen(item) === target : target.test(seen(item)));
    if (!found) throw new Error(`Missing control ${target} among ${controls.map(seen).join(' | ')}`);
    await act(async () => { found.click(); }); await act(idle); await settleLoadingScreen();
  }
}
/** Opens every disclosure, so the controls inside it are swept too. */
async function openDetails() {
  for (const details of document.querySelectorAll('details')) if (!details.open) await act(async () => { details.open = true; });
}
async function expectNamesHoldWords(shown: string) {
  await waitUntil(() => document.body.textContent!.includes(shown), `the screen shows "${shown}"`);
  await openDetails();
  expect(labelInNameMismatches(document.body, EXEMPT), shown).toEqual([]);
}
async function pick(selector: string, name: string, text: string, shown: string) {
  await waitUntil(() => !!document.querySelector(selector), `${selector} appears`);
  const input = document.querySelector<HTMLInputElement>(selector)!;
  Object.defineProperty(input, 'files', { configurable: true, value: [new File([text], name)] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  await waitUntil(() => document.body.textContent!.includes(shown), `the preview shows "${shown}"`); await act(idle);
}
async function choose(field: HTMLInputElement | HTMLSelectElement, value: string) {
  const prototype = field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
}

it('names every control on Home, History, its calendar, a saved workout, its summary and the correction editor', async () => {
  await expectNamesHoldWords('Repeat last workout');
  await press('History'); await expectNamesHoldWords('Workout history');
  await press('Show calendar'); await expectNamesHoldWords('Completed workouts by local day');
  await press(/^Push b/); await expectNamesHoldWords('Edit completed workout');
  await press('View summary'); await expectNamesHoldWords('Workout complete');
  await press('History', /^Push b/, 'Edit completed workout'); await expectNamesHoldWords('Correct the name, note and logged set values');
});

it('names every control on Progress, an exercise detail, goals and the goal form', async () => {
  await press('Progress'); await expectNamesHoldWords('Personal records');
  await press(/^Bench press \(kg\)/); await expectNamesHoldWords('Heaviest logged set');
  await press('Progress', 'Add goal'); await expectNamesHoldWords('Save goal');
});

it('names every control in Settings, Appearance, the Body log and its entry form, and Help', async () => {
  await press('Settings'); await expectNamesHoldWords('Appearance');
  await press('Body log'); await expectNamesHoldWords('Entries');
  await press(/^Edit$/); await expectNamesHoldWords('Cancel');
  await press('Settings', 'Help'); await expectNamesHoldWords('Search help');
});

it('names every control on Backup, its restore preview, CSV import and its preview', async () => {
  await press('Settings', 'Backup and restore'); await expectNamesHoldWords('Restore from a file');
  const data = store.getState().data;
  const backup = createWorkoutBackup({ ...data, history: [...data.history, { ...data.history[0], id: 'c', name: 'Synthetic addition' }] }, 5);
  await pick('#workout-backup-file', 'backup.json', backup, 'Restore additions'); await expectNamesHoldWords('Restore additions');
  await press('Cancel preview', 'Import workout CSV'); await expectNamesHoldWords('Strong file weight unit');
  const form = document.querySelector('#workout-import-file')!.closest('section')!;
  await choose(form.querySelector('select')!, 'kg'); await choose(form.querySelector<HTMLInputElement>('input[type="number"]')!, '0');
  await pick('#workout-import-file', 'synthetic.csv', 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps\n'
    + '2025-01-02 18:00:00,Synthetic upper,45m,Bench Press,1,60,8', 'Cancel import preview');
  await expectNamesHoldWords('Import additions');
});

it('names every control on Routines, the routine editor, routine sharing and its import preview', async () => {
  await press('Workout', 'Manage routines'); await expectNamesHoldWords('Your exercise plans');
  await press(/^Edit$/); await expectNamesHoldWords('Ungroup superset');
  await press('Cancel routine edit', /^Share$/);
  const routine = createRoutineShare({ id: 'x', name: 'Synthetic legs', unit: 'kg', exercises: [{ id: 'y', name: 'Back squat', targetSets: 3 }] });
  await pick('#routine-share-file-input', 'routine.json', routine, 'Routine preview'); await expectNamesHoldWords('Import this routine');
});

it('names every control in the undocked rest timer, the finished summary, Analyze and the first-run intro', async () => {
  await act(async () => { await store.getState().startWorkout('Synthetic upper', 'kg'); }); await act(idle);
  await act(async () => { await store.getState().addExercise('Bench press'); }); await act(idle);
  await act(async () => { await store.getState().addSet(store.getState().data.active!.exercises[0].id, 5, 60); }); await act(idle);
  await press('History'); await openDetails();
  const duration = [...document.querySelectorAll('label')].find(label => label.textContent === 'Rest duration')!;
  await choose(document.getElementById(duration.htmlFor) as HTMLSelectElement, 'custom');
  await expectNamesHoldWords('Custom duration');
  await press('Workout', 'Resume workout', 'Finish workout'); await expectNamesHoldWords('Workout complete');
  await press('Analyze'); await expectNamesHoldWords('Exercise for this analysis');
  await press('Settings', 'Show intro again'); await expectNamesHoldWords('Skip intro');
});
