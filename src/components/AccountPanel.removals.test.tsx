import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AccountService } from '@/core/accountService';
import { emptyWorkoutData } from '@/core/workouts';
import { syncSnapshot, type SharedWorkoutSnapshot, type WorkoutCloud } from '@/core/workoutSync';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { Workout } from '@/types/workout';
import { AccountPanel, SyncRemovalList } from './AccountPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let shared: SharedWorkoutSnapshot;
let cloud: WorkoutCloud;
const finished = (id: string, name: string, finishedAt: number): Workout => ({ id, name, unit: 'kg', startedAt: finishedAt - 3_600_000, finishedAt,
  exercises: [{ id: `${id}-e`, name: 'Bench press', sets: [{ id: `${id}-s`, reps: 5, weight: 100 }] }] });
const push = finished('w1', 'Push day', Date.UTC(2026, 11, 3, 18));
const day = (time: number) => new Date(time).toLocaleDateString();
/** A body entry's date as the Body log screen heads it. */
const bodyDay = (time: number) => new Date(time).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/** Saves the library on this device and syncs it once, so the baseline and the cloud both hold it. */
async function syncedLibrary(history: Workout[], active: Workout | null = null) {
  const repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository);
  await repository.save(0, { ...emptyWorkoutData(), history, active });
  await store.getState().load();
  shared = { revision: 0, data: emptyWorkoutData() };
  cloud = { read: async () => shared, write: vi.fn(async (revision: number, data) => {
    if (revision !== shared.revision) throw new Error('stale');
    shared = { revision: revision + 1, data: syncSnapshot(data) }; return shared;
  }) };
  expect((await store.getState().confirmSync(await store.getState().previewSync(cloud), {}, cloud)).ok).toBe(true);
}
/** Another device's sync: the cloud moves on to a new revision with this content. */
function cloudChanges(history: Workout[]) { shared = { revision: shared.revision + 1, data: { ...shared.data, history } }; }

beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

const service = (): AccountService => ({ namespace: 'test', getAccount: async () => null, subscribe: () => () => {},
  sendCode: async () => {}, verifyCode: async () => ({ id: 'a', email: 'lifter@example.test' }), signOut: async () => {}, cloud: () => cloud });
function button(label: string) {
  const found = [...container.querySelectorAll('button')].find(item => item.textContent?.trim() === label);
  if (!found) throw new Error(`Missing button ${label}`);
  return found;
}
async function settle() { for (let index = 0; index < 5; index++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); }
async function openPreview() {
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  await act(async () => button('Preview sync').click());
  await settle();
  return container.querySelector('[aria-label="Sync preview"]')!;
}
/** The removal list's heading and the section under it, or null when nothing is listed. */
function removalSection() {
  const heading = [...container.querySelectorAll('h3')].find(item => item.textContent === 'Will be removed from this phone');
  return heading?.parentElement ?? null;
}
const items = (section: Element) => [...section.querySelectorAll('ul[role="list"] > li')].map(item => item.textContent);
/** The rows of the list that a heading names, read through the list's own label. */
function listed(heading: string) {
  const found = [...container.querySelectorAll('h3')].find(item => item.textContent === heading);
  if (!found) return null;
  return [...container.querySelectorAll(`ul[aria-labelledby="${found.id}"] > li`)].map(item => item.textContent);
}
const REPLACED = "Will be replaced with the cloud's version";
const nothing = { active: null, workouts: [], routines: [], goals: [], bodyEntries: [], exerciseNotes: [] };
/** The live paragraph that states what Confirm sync does to this phone's records. */
const liveSummary = (preview: Element) => [...preview.querySelectorAll('p[aria-live="polite"]')].find(item => item.textContent?.startsWith('Confirm sync'))!;

it('names a finished workout that Confirm sync would delete before it is confirmed', async () => {
  await syncedLibrary([push]);
  cloudChanges([]);
  await openPreview();
  const section = removalSection()!;
  expect(section).not.toBeNull();
  expect(section.textContent).toContain('Confirm sync deletes 1 completed workout from this phone.');
  expect(items(section)).toEqual([`Workout · Push day · completed ${day(push.finishedAt!)}`]);
  expect(section.textContent).toContain('If you did not expect this change, cancel sync and export a backup from Backup and restore first.');
  expect(button('Confirm sync').disabled).toBe(false);
  await act(async () => button('Confirm sync').click());
  await settle();
  // The list named exactly what Confirm sync deleted.
  expect(container.textContent).toContain('Sync complete.');
  expect(store.getState().data.history).toEqual([]);
});

it('updates the removal list when a conflict choice changes', async () => {
  await syncedLibrary([push]);
  // This device added a note while another device deleted the workout.
  expect((await store.getState().setWorkoutNote('w1', 'Felt strong')).ok).toBe(true);
  cloudChanges([]);
  const preview = await openPreview();
  const summary = liveSummary(preview);
  expect(summary.textContent).toBe('Confirm sync deletes nothing from this phone.');
  expect(removalSection()).toBeNull();
  await act(async () => container.querySelector<HTMLInputElement>('input[name="workout/w1"][value="cloud"]')!.click());
  expect(items(removalSection()!)).toEqual([`Workout · Push day · completed ${day(push.finishedAt!)}`]);
  // The same live paragraph changes, so a screen reader announces the new consequence of the choice.
  expect(summary.isConnected).toBe(true);
  expect(summary.textContent).toBe('Confirm sync deletes 1 completed workout from this phone.');
  await act(async () => container.querySelector<HTMLInputElement>('input[name="workout/w1"][value="device"]')!.click());
  expect(removalSection()).toBeNull();
  expect(summary.textContent).toBe('Confirm sync deletes nothing from this phone.');
});

it('says that nothing is removed when the cloud only adds records', async () => {
  await syncedLibrary([push]);
  cloudChanges([finished('w2', 'Leg day', Date.UTC(2026, 11, 5, 18)), push]);
  const preview = await openPreview();
  expect(preview.textContent).toContain('Merged result has 2 completed workouts');
  expect(preview.textContent).toContain('Confirm sync deletes nothing from this phone.');
  expect(removalSection()).toBeNull();
  expect(preview.querySelector('ul[role="list"]')).toBeNull();
});

it('names records whose content Confirm sync replaces with the cloud version', async () => {
  const logged: Workout = { ...push, exercises: [{ ...push.exercises[0], sets: [1, 2, 3, 4].map(n => ({ id: `s${n}`, reps: 5, weight: 100 })) }] };
  await syncedLibrary([logged]);
  // An older library replaced the cloud at a higher revision, which this phone cannot detect: nothing is
  // removed by ID, but the cloud's older copy of the workout wins the merge.
  cloudChanges([push]);
  const preview = await openPreview();
  expect(removalSection()).toBeNull();
  expect(liveSummary(preview).textContent).toBe("Confirm sync deletes no records from this phone. It replaces 1 record on this phone with the cloud's version.");
  expect(listed(REPLACED)).toEqual([`Workout · Push day · completed ${day(push.finishedAt!)}`]);
  expect(preview.textContent).toContain('If you did not expect this change, cancel sync and export a backup from Backup and restore first.');
  await act(async () => button('Confirm sync').click());
  await settle();
  expect(container.textContent).toContain('Sync complete.');
  expect(store.getState().data.history[0].exercises[0].sets).toHaveLength(1);
});

it('keeps one live summary through a choice that cannot be merged', async () => {
  const started: Workout = { ...push, id: 'w9', name: 'Pull day', finishedAt: null };
  await syncedLibrary([], started);
  // This phone discarded the workout and started another while a second device kept the first one going.
  expect((await store.getState().discardWorkout()).ok).toBe(true);
  expect((await store.getState().startWorkout('Leg day', 'kg')).ok).toBe(true);
  shared = { revision: shared.revision + 1, data: { ...shared.data, active: { ...started, name: 'Pull day, edited' } } };
  const preview = await openPreview();
  const summary = liveSummary(preview);
  expect(summary.textContent).toBe('Confirm sync deletes nothing from this phone.');
  await act(async () => container.querySelector<HTMLInputElement>('input[name="workout/w9"][value="cloud"]')!.click());
  expect(preview.querySelector('[role="alert"]')?.textContent).toContain('two different active workouts');
  // Like the panel's other alert, a merge refusal wraps a long unspaced word on a narrow phone.
  expect(preview.querySelector('[role="alert"]')?.className).toContain('break-words');
  // The same paragraph stays in place, so the restored outcome below is announced when it changes back.
  expect(summary.isConnected).toBe(true);
  expect(summary.textContent).toBe('Confirm sync is unavailable until the problem above is resolved.');
  expect(removalSection()).toBeNull();
  await act(async () => container.querySelector<HTMLInputElement>('input[name="workout/w9"][value="device"]')!.click());
  expect(summary.isConnected).toBe(true);
  expect(summary.textContent).toBe('Confirm sync deletes nothing from this phone.');
});

it('names counts of one in the singular in the preview totals', async () => {
  await syncedLibrary([push]);
  shared = { revision: shared.revision + 1, data: { ...shared.data,
    routines: [{ id: 'r', name: 'Upper A', unit: 'kg', exercises: [{ id: 'e', name: 'Bench press' }] }] } };
  const preview = await openPreview();
  expect(preview.textContent).toContain('This device has 1 completed workout, 0 routines and 0 goals.');
  expect(preview.textContent).toContain('Cloud has 1 completed workout, 1 routine and 0 goals.');
  expect(preview.textContent).toContain('Merged result has 1 completed workout, 1 routine and 0 goals,');
});

it('names counts of one in the singular in the guest copy summary', async () => {
  await syncedLibrary([push]);
  const guest = createWorkoutRepository(new IDBFactory(), 'guest');
  // One new record of each kind, plus one workout this account already has.
  await guest.save(0, { ...emptyWorkoutData(), history: [finished('w2', 'Leg day', Date.UTC(2026, 11, 5, 18)), push],
    routines: [{ id: 'r', name: 'Upper A', unit: 'kg', exercises: [{ id: 'e', name: 'Bench press' }] }],
    goals: [{ id: 'g', name: 'Row', unit: 'kg', weight: 80, reps: 8, createdAt: 1 }],
    bodyLog: [{ id: 'b', date: Date.UTC(2026, 11, 5), weight: 80, unit: 'kg' }], exerciseNotes: { Row: 'Brace first.' } });
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }} store={store} guest={guest} />));
  await act(async () => button('Preview guest copy').click());
  await settle();
  expect(container.textContent).toContain('Add 1 completed workout, 1 routine, 1 goal, 1 body entry, 1 exercise note and no active workout. Skip 1 identical record.');
});

it('names every kind of record the guest copy carries, in the plural, and why a note is skipped', async () => {
  const repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository);
  await repository.save(0, { ...emptyWorkoutData(), exerciseNotes: { Row: 'Account note.' } });
  await store.getState().load();
  const guest = createWorkoutRepository(new IDBFactory(), 'guest');
  await guest.save(0, { ...emptyWorkoutData(),
    bodyLog: [{ id: 'b1', date: Date.UTC(2026, 11, 5), weight: 80, unit: 'kg' }, { id: 'b2', date: Date.UTC(2026, 11, 6), weight: 79.5, unit: 'kg' }],
    exerciseNotes: { Row: 'Guest note.', Squat: 'Knees out.', Dip: 'Lean forward.' } });
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }} store={store} guest={guest} />));
  expect(container.textContent).toContain('Preview a copy of this device’s guest workouts, routines, goals, body log and exercise notes.');
  await act(async () => button('Preview guest copy').click());
  await settle();
  expect(container.textContent).toContain('Add 0 completed workouts, 0 routines, 0 goals, 2 body entries, 2 exercise notes and no active workout.'
    + ' Skip 0 identical records. Skip 1 guest exercise note because this account already has a different note for that exercise.');
  // The counts are said once, in the summary.
  expect(container.textContent).not.toMatch(/added\.|skipped:/);
});

it('caps a long removal list and counts the records it does not name', async () => {
  const many = Array.from({ length: 7 }, (_, index) => finished(`w${index}`, `Session ${index + 1}`, Date.UTC(2026, 10, 20 - index)));
  await syncedLibrary(many);
  cloudChanges([]);
  await openPreview();
  const section = removalSection()!;
  expect(section.textContent).toContain('Confirm sync deletes 7 completed workouts from this phone.');
  expect(items(section)).toEqual(many.slice(0, 5).map(item => `Workout · ${item.name} · completed ${day(item.finishedAt!)}`));
  expect(section.textContent).toContain('Plus 2 more.');
});

it('labels every kind of removed record and leaves no line when nothing is cut', async () => {
  const started = Date.UTC(2026, 11, 12, 17);
  const bodyDate = Date.UTC(2026, 11, 1, 12);
  await act(async () => root.render(<SyncRemovalList removals={{ active: { ...push, id: 'a', name: 'Pull', startedAt: started, finishedAt: null },
    workouts: [push], routines: [{ id: 'r', name: 'Upper A', unit: 'kg', exercises: [] }],
    goals: [{ id: 'g', name: 'Pull-up', unit: 'lb', bodyweight: true, weight: 25, reps: 5, createdAt: 1 }],
    bodyEntries: [{ id: 'b', date: bodyDate, weight: 80, unit: 'kg' }], exerciseNotes: ['Bench press'] }}
    replaced={{ ...nothing, routines: [{ id: 'r2', name: 'Lower B', unit: 'kg', exercises: [] }], exerciseNotes: ['Row'] }} />));
  expect(container.textContent).toContain('Confirm sync deletes 1 active workout, 1 completed workout, 1 routine, 1 goal, 1 body entry'
    + " and 1 exercise note from this phone. It replaces 2 records on this phone with the cloud's versions.");
  expect(container.textContent).toContain('If you did not expect these changes, cancel sync');
  expect(listed('Will be removed from this phone')).toEqual([`Active workout · Pull · started ${day(started)}`,
    `Workout · Push day · completed ${day(push.finishedAt!)}`, 'Routine · Upper A', 'Goal · Pull-up (lb, bodyweight) · 5 reps × +25 lb',
    `Body entry · ${bodyDay(bodyDate)} · 80 kg`]);
  expect(container.textContent).toContain('Plus 1 more.');
  expect(listed(REPLACED)).toEqual(['Routine · Lower B', 'Exercise note · Row']);
  await act(async () => root.render(<SyncRemovalList removals={{ active: null, workouts: [], routines: [], goals: [], bodyEntries: [],
    exerciseNotes: ['Bench press', 'Row'] }} replaced={nothing} />));
  expect(container.textContent).toContain('Confirm sync deletes 2 exercise notes from this phone.');
  expect(items(container)).toEqual(['Exercise note · Bench press', 'Exercise note · Row']);
  expect(container.textContent).not.toContain('more.');
  expect(listed(REPLACED)).toBeNull();
});

it('names replaced records like removed ones and caps a long list', async () => {
  const started = Date.UTC(2026, 11, 12, 17);
  const bodyDate = Date.UTC(2026, 11, 1, 12);
  await act(async () => root.render(<SyncRemovalList removals={nothing} replaced={{
    active: { ...push, id: 'a', name: 'Pull', startedAt: started, finishedAt: null }, workouts: [push],
    routines: [{ id: 'r', name: 'Upper A', unit: 'kg', exercises: [] }],
    goals: [{ id: 'g', name: 'Pull-up', unit: 'lb', bodyweight: true, weight: 25, reps: 5, createdAt: 1 }],
    bodyEntries: [{ id: 'b1', date: bodyDate, weight: 80, unit: 'kg' }, { id: 'b2', date: bodyDate, weight: 81, unit: 'kg', note: 'Evening' }],
    exerciseNotes: ['Row'] }} />));
  expect(container.textContent).toContain("Confirm sync deletes no records from this phone. It replaces 7 records on this phone with the cloud's versions.");
  // No removal heading: nothing is removed.
  expect(listed('Will be removed from this phone')).toBeNull();
  expect(listed(REPLACED)).toEqual([`Active workout · Pull · started ${day(started)}`, `Workout · Push day · completed ${day(push.finishedAt!)}`,
    'Routine · Upper A', 'Goal · Pull-up (lb, bodyweight) · 5 reps × +25 lb', `Body entry · ${bodyDay(bodyDate)} · 80 kg`]);
  expect(container.textContent).toContain('Plus 2 more.');
  expect(container.textContent).toContain('If you did not expect these changes, cancel sync');
});

it('tells apart removed body entries from one day and removed goals for one exercise', async () => {
  const bodyDate = Date.UTC(2026, 11, 1, 12);
  const longNote = 'Weighed after the long Sunday run, before breakfast and coffee';
  await act(async () => root.render(<SyncRemovalList removals={{ active: null, workouts: [], routines: [],
    goals: [{ id: 'g1', name: 'Bench press', unit: 'kg', weight: 100, reps: 5, createdAt: 1 },
      { id: 'g2', name: 'Bench press', unit: 'kg', weight: 90, reps: 1, createdAt: 2 }],
    bodyEntries: [{ id: 'b1', date: bodyDate, weight: 80, unit: 'kg', measurements: { waist: 82, leftArm: 36.5 }, lengthUnit: 'cm' },
      { id: 'b2', date: bodyDate, weight: 80, unit: 'kg', note: longNote },
      { id: 'b3', date: bodyDate, measurements: { chest: 40 }, lengthUnit: 'in' }], exerciseNotes: [] }} replaced={nothing} />));
  // Each row carries the values that differ, so two same-day entries or two goals no longer read as one.
  expect(items(container)).toEqual(['Goal · Bench press (kg) · 5 reps × 100 kg', 'Goal · Bench press (kg) · 1 rep × 90 kg',
    `Body entry · ${bodyDay(bodyDate)} · 80 kg · Waist: 82 cm · Left arm: 36.5 cm`,
    `Body entry · ${bodyDay(bodyDate)} · 80 kg · Note: Weighed after the long Sunday run…`,
    `Body entry · ${bodyDay(bodyDate)} · Chest: 40 in`]);
});

// A screen reader announces a status region when its text changes, not when the region is inserted with its text.
it('says that a sync preview went stale in a region that was already on the page', async () => {
  await syncedLibrary([push]);
  const preview = await openPreview();
  const region = preview.previousElementSibling!;
  expect(region.getAttribute('role')).toBe('status');
  expect(region.textContent).toBe('');
  expect(region.className).toBe('sr-only');
  await act(async () => { await store.getState().startWorkout('Legs', 'kg'); });
  expect(container.querySelector('[aria-label="Sync preview"]')).toBeNull();
  expect(region.isConnected).toBe(true);
  expect(region.textContent).toBe('Workouts changed after the preview. Preview sync again.');
  expect(region.className).toBe('text-sm text-warn');
});

it('says that a guest copy preview went stale in a region that was already in the preview', async () => {
  await syncedLibrary([push]);
  const guest = createWorkoutRepository(new IDBFactory(), 'guest');
  await guest.save(0, { ...emptyWorkoutData(), history: [finished('g1', 'Guest day', Date.UTC(2026, 11, 4, 18))] });
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }} store={store} guest={guest} />));
  await act(async () => button('Preview guest copy').click());
  await settle();
  const region = button('Copy guest records').parentElement!.querySelector('[role="status"]')!;
  expect(region.textContent).toBe('');
  await act(async () => { await store.getState().startWorkout('Legs', 'kg'); });
  expect(button('Copy guest records').parentElement!.querySelector('[role="status"]')).toBe(region);
  expect(region.textContent).toBe('Workouts changed. Preview the guest copy again.');
});

it('names the guest records, not a chosen file, when they do not pass the checks', async () => {
  await syncedLibrary([push]);
  // Saved guest records passed these checks when they were saved, so only a defect in the app reaches this.
  const guest = { ...createWorkoutRepository(new IDBFactory(), 'guest'),
    load: async () => ({ ...emptyWorkoutData(), history: [{ ...finished('w2', 'Leg day', Date.UTC(2026, 11, 5, 18)), name: '' }] }) };
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }} store={store} guest={guest} />));
  await act(async () => button('Preview guest copy').click());
  await settle();
  expect(container.textContent).toContain(
    "The guest records on this device did not pass the workout log's checks, so they cannot be copied into this account. Nothing was changed.");
  expect(container.textContent).not.toContain('Copy guest records');
});

it('names the guest records and this account when a guest edit meets its earlier copy', async () => {
  // Copied into the account once, then edited as a guest: the guest version keeps the same ID.
  await syncedLibrary([push]);
  const guest = createWorkoutRepository(new IDBFactory(), 'guest');
  await guest.save(0, { ...emptyWorkoutData(), history: [{ ...push, exercises: [{ ...push.exercises[0], sets: [{ id: 'w1-s', reps: 6, weight: 100 }] }] }] });
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }} store={store} guest={guest} />));
  await act(async () => button('Preview guest copy').click());
  await settle();
  const finish = new Date(push.finishedAt!);
  const date = `${finish.getFullYear()}-${String(finish.getMonth() + 1).padStart(2, '0')}-${String(finish.getDate()).padStart(2, '0')}`;
  expect(container.textContent).toContain(`This account and the guest records hold different versions of workout "Push day" dated ${date}. ` +
    "Nothing was copied, and this account's records were kept. Delete one of the two versions, then preview the guest copy again. Signing out opens the guest library.");
  expect(container.textContent).not.toContain('Backup conflict');
  expect(container.textContent).not.toContain('Copy guest records');
});

it('does not say the preview went stale while its own Confirm sync saves', async () => {
  // The save changes this phone's revision a render before the panel drops the preview it confirmed. Measured in
  // Chromium on 2026-12-26: that render put "Workouts changed after the preview" into the live region between
  // "Working…" and "Sync complete", a false warning after a sync that worked.
  await syncedLibrary([push]);
  cloudChanges([]);
  await openPreview();
  const said: string[] = [];
  const observer = new MutationObserver(() => {
    for (const region of container.querySelectorAll('[aria-live="polite"]')) if (region.textContent) said.push(region.textContent);
  });
  observer.observe(container, { subtree: true, childList: true, characterData: true });
  // Outside act(), as on a phone: act() would render the save and the dropped preview together.
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    button('Confirm sync').click();
    for (let index = 0; index < 50 && !container.textContent?.includes('Sync complete.'); index++) await new Promise(resolve => setTimeout(resolve, 5));
  } finally { environment.IS_REACT_ACT_ENVIRONMENT = true; }
  observer.disconnect();
  expect(said).toContain('Sync complete. Workout records are saved on this device and in your account.');
  expect(said.filter(text => text.includes('changed after the preview'))).toEqual([]);
});

it('does not say the guest copy preview went stale while its own copy saves', async () => {
  await syncedLibrary([]);
  const guest = createWorkoutRepository(new IDBFactory(), 'guest');
  await guest.save(0, { ...emptyWorkoutData(), history: [push] });
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }} store={store} guest={guest} />));
  await act(async () => button('Preview guest copy').click());
  await settle();
  const said: string[] = [];
  const observer = new MutationObserver(() => {
    for (const region of container.querySelectorAll('[aria-live="polite"]')) if (region.textContent) said.push(region.textContent);
  });
  observer.observe(container, { subtree: true, childList: true, characterData: true });
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  environment.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    button('Copy guest records').click();
    for (let index = 0; index < 50 && !container.textContent?.includes('Guest records copied'); index++) await new Promise(resolve => setTimeout(resolve, 5));
  } finally { environment.IS_REACT_ACT_ENVIRONMENT = true; }
  observer.disconnect();
  expect(said).toContain('Guest records copied into this account’s local library.');
  expect(said.filter(text => text.includes('Preview the guest copy again'))).toEqual([]);
});

it('warns of a preview that went stale during its own operation once that operation ends', async () => {
  // Sign out keeps the sync preview while it runs. A save made meanwhile (another screen's, here the store's own)
  // genuinely makes the preview stale: the warning waits for the panel's work, then speaks when a failed sign-out
  // leaves the stale preview behind.
  await syncedLibrary([push]);
  let release: () => void = () => {};
  const signingOut = new Promise<void>(resolve => { release = resolve; });
  const accounts: AccountService = { ...service(), signOut: async () => { await signingOut; throw new Error('Sign-out could not be confirmed.'); } };
  await act(async () => root.render(<AccountPanel service={accounts} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  await act(async () => button('Preview sync').click());
  await settle();
  const region = container.querySelector('[aria-label="Sync preview"]')!.previousElementSibling!;
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await act(async () => button('Sign out').click());
  await act(async () => { await store.getState().startWorkout('Legs', 'kg'); });
  expect(container.querySelector('[aria-label="Sync preview"]')).toBeNull();
  expect(region.textContent).toBe('');
  await act(async () => release());
  await settle();
  expect(container.querySelector('[role="alert"]')?.textContent).toBe('Sign-out could not be confirmed.');
  expect(region.textContent).toBe('Workouts changed after the preview. Preview sync again.');
});
