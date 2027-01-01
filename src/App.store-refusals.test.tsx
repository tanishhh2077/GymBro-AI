import { prepareNavigation, settleLoadingScreen } from './testNavigation';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoutineShare } from '@/core/routineShare';
import { createWorkoutBackup } from '@/core/workoutBackup';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { WorkoutData } from '@/types/workout';
import { emulateChromiumDisabledBlur } from './testFocus';
import App from './App';
// These screens load on demand. Import them with the file, so tests wait on rendering, not on loading.
import '@/components/BodyLog';
import '@/components/RoutineShare';
import '@/components/WorkoutBackup';
import '@/components/WorkoutHistory';
import '@/components/WorkoutImport';
import '@/components/WorkoutProgress';
import '@/components/WorkoutRoutines';

/**
 * How every saving action behaves when local storage refuses or cannot save. A save can leave storage needing a
 * reload in two ways: another tab saved first (two stores on one IndexedDB, as two tabs share one), or IndexedDB
 * refused the write (a quota error from put, which jsdom cannot produce). Each action must then claim no success,
 * keep what was typed, hand focus to Reload rather than the page, and work again once saved workouts are reloaded.
 * Every screen must also offer no saving control while a save runs, before saved workouts open, when they could not
 * be opened (a real IndexedDB VersionError), and while a reload is needed.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 20_000 });
let root: Root; let container: HTMLDivElement; let store: WorkoutStore; let factory: IDBFactory;
const DAY = new Date(2023, 10, 14).getTime();
function seed(active: boolean): WorkoutData {
  return { ...emptyWorkoutData(),
    history: [{ id: 'w', name: 'Upper', unit: 'kg', startedAt: 100, finishedAt: 200,
      exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 8, weight: 60 }] }] }],
    active: active ? { id: 'a', name: 'Today', unit: 'kg', startedAt: 300, finishedAt: null,
      exercises: [{ id: 'ae', name: 'Bench press', sets: [{ id: 'as', reps: 5, weight: 50 }] }] } : null,
    routines: [{ id: 'r', name: 'Push', unit: 'kg', exercises: [{ id: 're', name: 'Bench press' }] }],
    goals: [{ id: 'g', name: 'Bench press', unit: 'kg', weight: 100, reps: 5, createdAt: 1 }],
    bodyLog: [{ id: 'b', date: DAY, weight: 80, unit: 'kg' }],
    exerciseNotes: { 'Bench press': 'Tuck elbows.' } };
}
async function setup(active: boolean) {
  factory = new IDBFactory();
  const repository = createWorkoutRepository(factory); await repository.save(0, seed(active));
  store = createWorkoutStore(repository);
  await act(async () => root.render(<App workouts={store} />)); await act(idle);
}
beforeEach(() => {
  localStorage.clear(); vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); vi.restoreAllMocks(); });

function idle() {
  if (!store.getState().busy) return Promise.resolve();
  return new Promise<void>(resolve => { const off = store.subscribe(s => { if (!s.busy) { off(); resolve(); } }); });
}
const tick = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
const named = (el: Element) => el.getAttribute('aria-label') ?? el.textContent?.trim();
function button(name: string, within: ParentNode = container) {
  const found = [...within.querySelectorAll('button')].find(el => named(el) === name);
  if (!found) throw new Error(`Missing button: ${name}`);
  return found;
}
async function go(name: string) {
  const target = await prepareNavigation(name);
  if (target === null) return;
  await act(async () => { button(target, document).click(); }); await act(idle);
  await settleLoadingScreen();
}
/** Focus first, as a keyboard user's Enter would, so Chromium's blur of a disabled control applies. */
async function press(name: string, within?: string) {
  const scope = within ? container.querySelector(`form[aria-label="${within}"]`)! : container;
  await act(async () => { const target = button(name, scope); target.focus(); target.click(); });
  await act(idle); await tick(); await act(idle); await settleLoadingScreen();
}
function field(name: string) {
  const label = [...container.querySelectorAll('label')].find(el => el.textContent?.trim() === name);
  const input = label && document.getElementById(label.htmlFor) as HTMLInputElement | HTMLTextAreaElement | null;
  if (!input) throw new Error(`Missing input: ${name}`);
  return input;
}
async function fill(name: string, value: string) {
  const input = field(name);
  await act(async () => {
    const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function choose(file: File) {
  const input = container.querySelector<HTMLInputElement>('main input[type="file"]')!;
  const read = FileReader.prototype.readAsArrayBuffer;
  const loaded = new Promise<void>(resolve => {
    vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementationOnce(function (this: FileReader, chosen) {
      this.addEventListener('loadend', () => resolve(), { once: true }); read.call(this, chosen);
    });
  });
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await loaded;
  });
  await tick();
}
async function routineFile() {
  await choose(new File([createRoutineShare({ id: 'x', name: 'Pull', unit: 'kg', exercises: [{ id: 'xe', name: 'Row' }] })], 'pull.json'));
}
async function backupFile() {
  const backup = { ...emptyWorkoutData(), history: [{ ...seed(false).history[0], id: 'restored', name: 'Restored' }] };
  await choose(new File([createWorkoutBackup(backup, 1000)], 'backup.json'));
}
async function csvFile() {
  await choose(new File(['Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps\n2025-01-02 18:00:00,Synthetic upper,45m,Bench Press,1,60,8'], 'strong.csv'));
  const importer = container.querySelector('section[aria-labelledby="workout-import-title"]')!;
  await act(async () => importer.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
}
async function openHistoryWorkout() {
  await go('View workout history');
  const row = [...container.querySelectorAll<HTMLButtonElement>('ul button')].find(el => el.querySelector('span')?.textContent === 'Upper')!;
  await act(async () => { row.click(); });
}
/** App's storage error box, placed directly in <main>: its alert message and the Reload button beside it. */
const banner = () => container.querySelector('main > [data-store-error]');
const reload = () => banner()?.querySelector('button');
const data = () => store.getState().data;

interface Case {
  active: boolean;
  /** Opens the screen and types the draft, if the action has one. */
  open: () => Promise<void>;
  save: () => Promise<void>;
  /** Text that would claim the save worked. */
  success?: RegExp;
  /** Chooses the file again: a refusal withdraws a file preview, so choosing it again is the retry. */
  rechoose?: () => Promise<void>;
  /** Typed input still on screen after the refusal. */
  kept?: () => void;
  /** True once the retried save is in the library. */
  saved: () => boolean;
  /** Its editor captured the library revision, so after another tab's save it must be reopened, not saved over. */
  stale?: string;
}
const cases: Record<string, Case> = {
  'start a workout': { active: false, success: /Active workout ·/,
    open: async () => { await go('Workout'); await fill('Workout name', 'Leg day'); },
    save: () => press('Start workout'), kept: () => expect(field('Workout name').value).toBe('Leg day'),
    saved: () => data().active?.name === 'Leg day' },
  'log a set': { active: true, success: /Set \d saved/,
    open: async () => { await go('Workout'); await fill('Reps', '6'); await fill('Weight (kg)', '55'); },
    save: () => press('Log set'), kept: () => { expect(field('Reps').value).toBe('6'); expect(field('Weight (kg)').value).toBe('55'); },
    saved: () => data().active?.exercises[0].sets[1]?.reps === 6 },
  'edit a set': { active: true, success: /Set \d saved/,
    open: async () => { await go('Workout'); await press('Edit set 1 for Bench press'); await fill('Reps', '7'); },
    save: () => press('Save set'), kept: () => expect(field('Reps').value).toBe('7'),
    saved: () => data().active?.exercises[0].sets[0].reps === 7 },
  'remove a set': { active: true,
    open: () => go('Workout'), save: () => press('Remove set 1 for Bench press'),
    saved: () => data().active?.exercises[0].sets.length === 0 },
  'finish a workout': { active: true, success: /Workout saved/,
    open: () => go('Workout'), save: () => press('Finish workout'), saved: () => !data().active && data().history.length === 2 },
  'discard a workout': { active: true, success: /Start a workout/,
    open: () => go('Workout'), save: () => press('Discard workout'), saved: () => !data().active },
  'save the workout note': { active: true, success: /Note saved/,
    open: async () => { await go('Workout'); await fill('Workout note', 'Felt strong'); },
    save: () => press('Save note', 'Active workout note'), kept: () => expect(field('Workout note').value).toBe('Felt strong'),
    saved: () => data().active?.note === 'Felt strong' },
  'save an exercise note': { active: true, success: /Note saved/,
    open: async () => { await go('Workout'); await fill('Exercise note', 'Drive through heels.'); },
    save: () => press('Save note', 'Exercise note for Bench press'), kept: () => expect(field('Exercise note').value).toBe('Drive through heels.'),
    saved: () => data().exerciseNotes?.['Bench press'] === 'Drive through heels.' },
  'correct a completed workout': { active: false, success: /Workout history|Back to history/,
    open: async () => { await openHistoryWorkout(); await press('Edit completed workout'); await fill('Workout name', 'Upper A'); },
    save: () => press('Save corrections'), kept: () => expect(field('Workout name').value).toBe('Upper A'),
    saved: () => data().history[0].name === 'Upper A', stale: 'Cancel and reopen this workout' },
  'delete a completed workout': { active: false, success: /Finish a workout to see it here/,
    open: openHistoryWorkout, save: () => press('Delete workout'), saved: () => data().history.length === 0 },
  'create a routine': { active: false, success: /Routine saved/,
    open: async () => { await go('Routines'); await press('New routine'); await fill('Routine name', 'Legs'); await fill('Exercise 1 name', 'Squat'); },
    save: () => press('Save routine'), kept: () => expect(field('Routine name').value).toBe('Legs'),
    saved: () => !!data().routines?.some(r => r.name === 'Legs') },
  'edit a routine': { active: false, success: /Routine saved/,
    open: async () => { await go('Routines'); await press('Edit routine Push'); await fill('Routine name', 'Push A'); },
    save: () => press('Save routine'), kept: () => expect(field('Routine name').value).toBe('Push A'),
    saved: () => data().routines?.[0].name === 'Push A', stale: 'Reopen this routine' },
  'duplicate a routine': { active: false, success: /Routine duplicated/,
    open: () => go('Routines'), save: () => press('Duplicate routine Push'), saved: () => data().routines?.length === 2 },
  'delete a routine': { active: false, success: /Routine deleted/,
    open: () => go('Routines'), save: () => press('Delete routine Push'), saved: () => data().routines?.length === 0 },
  'import a routine file': { active: false, success: /imported successfully/,
    open: async () => { await go('Routines'); await press('Import routine file'); await routineFile(); }, rechoose: routineFile,
    save: () => press('Import this routine'), saved: () => !!data().routines?.some(r => r.name === 'Pull') },
  'add a goal': { active: false, success: /Goal saved/,
    open: async () => { await go('View progress'); await press('Add goal'); await fill('Exercise name', 'Squat'); await fill('Goal weight (lb)', '140'); await fill('Goal reps', '3'); },
    save: () => press('Save goal'), kept: () => expect(field('Exercise name').value).toBe('Squat'),
    saved: () => !!data().goals?.some(g => g.name === 'Squat') },
  'edit a goal': { active: false, success: /Goal saved/,
    open: async () => { await go('View progress'); await press('Edit goal for Bench press (kg)'); await fill('Goal reps', '4'); },
    save: () => press('Save goal'), kept: () => expect(field('Goal reps').value).toBe('4'),
    saved: () => data().goals?.[0].reps === 4, stale: 'Saved goals changed' },
  'delete a goal': { active: false, success: /Goal deleted/,
    open: () => go('View progress'), save: () => press('Delete goal for Bench press (kg)'), saved: () => data().goals?.length === 0 },
  'add a body entry': { active: false, success: /entry saved/,
    open: async () => { await go('Body log'); await press('Add entry'); await fill('Body weight (lb)', '180'); },
    save: () => press('Save entry'), kept: () => expect(field('Body weight (lb)').value).toBe('180'),
    saved: () => !!data().bodyLog?.some(e => e.weight === 180) },
  'edit a body entry': { active: false, success: /entry saved/,
    open: async () => { await go('Body log'); await press('Edit entry for 2023-11-14'); await fill('Body weight (kg)', '79'); },
    save: () => press('Save entry'), kept: () => expect(field('Body weight (kg)').value).toBe('79'),
    saved: () => data().bodyLog?.find(e => e.id === 'b')?.weight === 79, stale: 'Body log changed' },
  'delete a body entry': { active: false, success: /entry deleted/,
    open: () => go('Body log'), save: () => press('Delete entry for 2023-11-14'), saved: () => !data().bodyLog?.some(e => e.id === 'b') },
  'restore a backup': { active: false, success: /additions saved/,
    open: async () => { await go('Backup and restore'); await backupFile(); }, rechoose: backupFile,
    save: () => press('Restore additions'), saved: () => data().history.some(w => w.id === 'restored') },
  'import a workout CSV': { active: false, success: /additions saved/,
    open: async () => {
      await go('Backup and restore'); await press('Import workout CSV');
      const importer = container.querySelector('section[aria-labelledby="workout-import-title"]')!;
      await act(async () => {
        const unit = importer.querySelector('select')!; unit.value = 'kg'; unit.dispatchEvent(new Event('change', { bubbles: true }));
        const offset = importer.querySelector<HTMLInputElement>('input[type="number"]')!;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(offset, '0');
        offset.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await csvFile();
    },
    rechoose: csvFile,
    kept: () => expect(container.querySelector<HTMLInputElement>('section[aria-labelledby="workout-import-title"] input[type="number"]')!.value).toBe('0'),
    save: () => press('Import additions'), saved: () => data().history.some(w => w.name === 'Synthetic upper') },
};

const refusals = {
  'another tab saved first': {
    message: 'Saved workouts changed in another tab',
    cause: async () => {
      const other = createWorkoutStore(createWorkoutRepository(factory));
      await other.getState().load();
      expect((await other.getState().addBodyEntry({ date: DAY + 86_400_000, weight: 81, unit: 'kg' })).ok).toBe(true);
    },
  },
  'IndexedDB refused the write for lack of room': {
    message: 'This device is out of storage space, so this change was not saved.',
    cause: async () => {
      vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new DOMException('Synthetic quota', 'QuotaExceededError'); });
    },
  },
};

/** Records a failed check by name and carries on, so one run reports every check of an action. */
async function check(name: string, run: () => unknown) {
  try { await run(); } catch (error) { expect.soft(error instanceof Error ? error.message : String(error), name).toBe(''); }
}

for (const [refusal, { message, cause }] of Object.entries(refusals)) {
  describe(`when ${refusal}`, () => {
    for (const [action, test] of Object.entries(cases)) {
      it(`${action}: claims nothing, keeps the draft, offers Reload and recovers`, async () => {
        await setup(test.active);
        await test.open();
        emulateChromiumDisabledBlur();
        const before = data();
        await cause();
        await test.save();
        expect(banner()?.textContent).toContain(message);
        expect(store.getState().needsReload).toBe(true);
        expect(data()).toBe(before);
        await check('no success claim', () => {
          if (test.success) expect(container.querySelector('main > .screen-fade')!.textContent).not.toMatch(test.success);
        });
        await check('draft kept after the refusal', () => test.kept?.());
        // Focus is never left on the page body, where a keyboard or screen-reader user would start again from the top.
        await check('focus on Reload after the refusal', () => {
          expect(document.activeElement).not.toBe(document.body);
          if (document.activeElement?.closest('main > [data-store-error]')) expect(document.activeElement).toBe(reload());
        });

        await act(async () => { reload()!.focus(); reload()!.click(); }); await act(idle); await tick();
        expect(banner()).toBeNull();
        await check('focus kept after Reload', () => expect(document.activeElement).not.toBe(document.body));
        await check('draft kept after Reload', () => test.kept?.());
        await check('works again after Reload', async () => {
          if (refusal === 'another tab saved first' && test.stale) {
            await test.save();
            expect(container.textContent).toContain(test.stale);
            test.kept?.();
            return;
          }
          await test.rechoose?.();
          await test.save();
          expect(test.saved()).toBe(true);
          expect(banner()).toBeNull();
        });
      });
    }
  });
}

/** Controls that only move between screens, filter what is shown or keep device-only settings; none of them saves. */
const NOT_SAVING = /^(Back to (Home|Workout|history)|Cancel (workout|routine) edit|View summary|Check form|Lift|(Legs|Chest|Back|Shoulders|Arms|Core)|.* is next|View workout history|Resume workout|Clear (routine )?filters|(Show|Hide) calendar|Open details for .*|View workout.*|View record .*|Save unreadable data as a file|Reload saved workouts|Upper.*|Remind me to back up weekly)$/;
/** Every enabled, shown control on the screen that could start a save. */
function savingControls() {
  const screen = container.querySelector('main > .screen-fade')!;
  return [...screen.querySelectorAll<HTMLElement>('button, input, select, textarea')]
    .filter(el => !el.matches(':disabled') && !el.closest('[hidden]'))
    .filter(el => el.tagName === 'BUTTON' ? !NOT_SAVING.test(named(el) ?? '') : !!el.closest('form') || (el as HTMLInputElement).type === 'file')
    .map(el => named(el) || `${el.tagName.toLowerCase()} ${el.id}`);
}
const screens: Record<string, () => Promise<void>> = {
  Home: () => go('Home'),
  'active workout': () => go('Workout'),
  'workout history': () => go('View workout history'),
  'saved workout': openHistoryWorkout,
  'completed workout correction': async () => { await openHistoryWorkout(); await press('Edit completed workout'); },
  routines: () => go('Routines'),
  'routine editor': async () => { await go('Routines'); await press('Edit routine Push'); },
  progress: () => go('View progress'),
  'goal editor': async () => { await go('View progress'); await press('Edit goal for Bench press (kg)'); },
  'body log': () => go('Body log'),
  'body entry editor': async () => { await go('Body log'); await press('Edit entry for 2023-11-14'); },
  'backup and restore': () => go('Backup and restore'),
};

describe('while a save is still in progress', () => {
  for (const [screen, open] of Object.entries(screens)) {
    it(`${screen}: offers no control that saves`, async () => {
      await setup(true); await open();
      // A disk that has not answered yet: the open request stays pending until the test lets it fail.
      let held: IDBOpenDBRequest | undefined;
      vi.spyOn(factory, 'open').mockImplementation(() => { held = {} as IDBOpenDBRequest; return held; });
      let saving: Promise<unknown> | undefined;
      await act(async () => { saving = store.getState().setExerciseNote('Row', 'Flat back.'); });
      expect(store.getState().busy).toBe(true);
      expect(savingControls()).toEqual([]);
      await act(async () => { held!.onerror?.(new Event('error')); await saving; });
    });
  }
});

describe('before saved workouts have opened', () => {
  for (const [screen, name] of [['Home', 'Home'], ['workout history', 'View workout history'], ['routines', 'Routines'],
    ['progress', 'View progress'], ['body log', 'Body log'], ['backup and restore', 'Backup and restore']] as const) {
    it(`${screen}: offers no control that saves`, async () => {
      factory = new IDBFactory();
      const repository = createWorkoutRepository(factory); await repository.save(0, seed(true));
      // A disk that has not answered yet: the first load stays open until the test lets it fail.
      let held: IDBOpenDBRequest | undefined;
      vi.spyOn(factory, 'open').mockImplementation(() => { held = {} as IDBOpenDBRequest; return held; });
      store = createWorkoutStore(repository);
      await act(async () => root.render(<App workouts={store} />));
      // go() waits for the store to be idle, which here would last until the repository's timeout fails the load.
      const target = await prepareNavigation(name);
      if (target !== null) await act(async () => { button(target, document).click(); });
      await settleLoadingScreen();
      expect(store.getState()).toMatchObject({ busy: true, loaded: false, loadFailed: false });
      expect(savingControls()).toEqual([]);
      await act(async () => { held!.onerror?.(new Event('error')); await idle(); });
    });
  }
});

describe('when saved workouts could not be opened', () => {
  for (const screen of ['Home', 'workout history', 'routines', 'progress', 'body log', 'backup and restore']) {
    it(`${screen}: offers no control that saves, only Reload`, async () => {
      factory = new IDBFactory();
      // A newer app version upgraded the database; this version cannot open it and IndexedDB reports a VersionError.
      await new Promise<void>((resolve, reject) => {
        const request = factory.open('gymbro-workouts', 2);
        request.onupgradeneeded = () => request.result.createObjectStore('library');
        request.onsuccess = () => { request.result.close(); resolve(); };
        request.onerror = () => reject(request.error);
      });
      store = createWorkoutStore(createWorkoutRepository(factory));
      await act(async () => root.render(<App workouts={store} />)); await act(idle);
      await screens[screen]();
      expect(store.getState().loadFailed).toBe(true);
      expect(banner()?.textContent).toContain('could not be opened');
      expect(reload()?.disabled).toBe(false);
      expect(savingControls()).toEqual([]);
    });
  }
});

describe('after a save left storage needing a reload', () => {
  for (const [screen, open] of Object.entries(screens)) {
    it(`${screen}: offers no control that saves, only Reload`, async () => {
      await setup(true); await open();
      await refusals['another tab saved first'].cause();
      await act(async () => { await store.getState().setExerciseNote('Row', 'Flat back.'); });
      expect(store.getState().needsReload).toBe(true);
      expect(savingControls()).toEqual([]);
    });
  }
});
