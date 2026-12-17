import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountService } from '@/core/accountService';
import { emptyWorkoutData } from '@/core/workouts';
import { syncSnapshot, type BodySyncConflict, type SharedWorkoutSnapshot, type WorkoutCloud } from '@/core/workoutSync';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { BodyEntry } from '@/types/body';
import type { Workout, WorkoutData, WorkoutGoal } from '@/types/workout';
import { AccountPanel } from './AccountPanel';
import { BodyNoteConflicts } from './BodyNoteConflicts';

// These tests drive the real panel, store, merge and titles; only the cloud is a fake that keeps one snapshot in
// memory. The title cache must keep titles still while the person chooses, and must not outlive the list it was
// built for.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let shared: SharedWorkoutSnapshot;
let cloud: WorkoutCloud;

// Local-time dates, so two workouts meant for one day share a day in every time zone.
const finished = (id: string, name: string, startedAt: Date): Workout => ({ id, name, unit: 'kg', startedAt: startedAt.getTime(),
  finishedAt: startedAt.getTime() + 3_600_000, exercises: [{ id: `${id}-e`, name: 'Bench press', sets: [{ id: `${id}-s`, reps: 5, weight: 100 }] }] });
const day = (time: number) => new Date(time).toLocaleDateString();
const time = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(/ /g, ' ');
const bodyDay = (time: number) => new Date(time).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/**
 * Saves `library` on this phone and syncs it once, so the baseline and the cloud hold it, then applies `device` to
 * this phone's copy and `cloud` to the cloud's copy, so a record both change differently is a conflict.
 */
async function conflicting(library: Partial<WorkoutData>, edits: { device: (data: WorkoutData) => WorkoutData; cloud: (data: WorkoutData) => WorkoutData }) {
  const repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository);
  await repository.save(0, { ...emptyWorkoutData(), ...library });
  await store.getState().load();
  shared = { revision: 0, data: emptyWorkoutData() };
  cloud = { read: async () => shared, write: vi.fn(async (revision: number, data) => {
    if (revision !== shared.revision) throw new Error('stale');
    shared = { revision: revision + 1, data: syncSnapshot(data) }; return shared;
  }) };
  expect((await store.getState().confirmSync(await store.getState().previewSync(cloud), {}, cloud)).ok).toBe(true);
  await repository.save(store.getState().data.revision, edits.device(store.getState().data));
  await store.getState().load();
  shared = { revision: shared.revision + 1, data: edits.cloud(shared.data) };
}
/** Replaces the cloud's library, as another phone's sync would. */
function cloudChanges(edit: (data: WorkoutData) => WorkoutData) { shared = { revision: shared.revision + 1, data: edit(shared.data) }; }
const noted = (note: string) => (data: WorkoutData): WorkoutData => ({ ...data, history: data.history.map(item => ({ ...item, note })) });

beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

const service = (): AccountService => ({ namespace: 'test', getAccount: async () => null, subscribe: () => () => {},
  sendCode: async () => {}, verifyCode: async () => ({ id: 'a', email: 'lifter@example.test' }), signOut: async () => {}, cloud: () => cloud });
async function settle() { for (let index = 0; index < 5; index++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); }
function button(label: string) {
  const found = [...container.querySelectorAll('button')].find(item => item.textContent?.trim() === label);
  if (!found) throw new Error(`Missing button ${label}`);
  return found;
}
async function openPanel() {
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
}
async function previewSync() { await act(async () => button('Preview sync').click()); await settle(); }
/** Every conflict title in the preview, keyed by the conflict's choice name, so a title is followed by its conflict. */
function titles(): Record<string, string> {
  return Object.fromEntries([...container.querySelectorAll('[aria-label="Sync preview"] input[value="device"]')].map(input =>
    [(input as HTMLInputElement).name, input.closest('fieldset')!.querySelector(':scope > legend')!.textContent!]));
}
async function choose(key: string, source: 'device' | 'cloud') {
  const input = [...container.querySelectorAll<HTMLInputElement>(`[aria-label="Sync preview"] input[value="${source}"]`)]
    .find(item => item.name === key)!;
  await act(async () => input.click());
  expect(input.checked).toBe(true);
}

it('keeps two same-day workout conflict titles while each one is chosen', async () => {
  const morning = finished('w1', 'Push day', new Date(2026, 11, 4, 7, 30));
  const evening = finished('w2', 'Push day', new Date(2026, 11, 4, 18, 5));
  await conflicting({ history: [morning, evening] }, { device: noted('Device'), cloud: noted('Cloud') });
  await openPanel();
  await previewSync();
  const expected = {
    'workout/w1': `Conflict · Push day · completed ${day(morning.finishedAt!)} · started ${time(morning.startedAt)}`,
    'workout/w2': `Conflict · Push day · completed ${day(evening.finishedAt!)} · started ${time(evening.startedAt)}`,
  };
  expect(titles()).toEqual(expected);
  await choose('workout/w1', 'cloud');
  expect(titles()).toEqual(expected);
  await choose('workout/w2', 'device');
  expect(titles()).toEqual(expected);
  // Changing a choice back lists the same conflicts again.
  await choose('workout/w1', 'device');
  expect(titles()).toEqual(expected);
  expect(button('Confirm sync').disabled).toBe(false);
});

it('recomputes workout titles for a new sync preview after a same-day sibling stops conflicting', async () => {
  const morning = finished('w1', 'Push day', new Date(2026, 11, 4, 7, 30));
  const evening = finished('w2', 'Push day', new Date(2026, 11, 4, 18, 5));
  await conflicting({ history: [morning, evening] }, { device: noted('Device'), cloud: noted('Cloud') });
  await openPanel();
  await previewSync();
  await choose('workout/w1', 'cloud');
  expect(Object.keys(titles()).sort()).toEqual(['workout/w1', 'workout/w2']);
  // Another phone puts the evening workout back as it was at the last sync, so only this phone changed it.
  cloudChanges(data => ({ ...data, history: data.history.map(item => item.id === 'w2' ? evening : item) }));
  await previewSync();
  // The one conflict left has no same-name sibling, so its short title is no longer the stale long one.
  expect(titles()).toEqual({ 'workout/w1': 'Conflict · Push day' });
});

describe('goal conflicts', () => {
  const pullUp: WorkoutGoal = { id: 'g1', name: 'Pull-up', unit: 'lb', bodyweight: true, weight: 25, reps: 5, createdAt: 1 };
  const row: WorkoutGoal = { id: 'g2', name: 'Row', unit: 'kg', weight: 80, reps: 8, createdAt: 2 };
  // This phone deleted the Pull-up goal and moved the Row goal into the Pull-up group; the cloud edited the Pull-up
  // goal and deleted the Row goal. Both conflicts then name only the Pull-up group.
  async function twoInOneGroup() {
    await conflicting({ goals: [pullUp, row] }, {
      device: data => ({ ...data, goals: [{ ...row, name: 'Pull-up', unit: 'lb', bodyweight: true, weight: 0, reps: 3 }] }),
      cloud: data => ({ ...data, goals: [{ ...pullUp, weight: 35 }] }),
    });
    await openPanel();
    await previewSync();
  }
  const expected = {
    'goal/g1': 'Goal conflict · Pull-up (lb, bodyweight) · 5 reps × +35 lb',
    'goal/g2': 'Goal conflict · Pull-up (lb, bodyweight) · 3 reps × bodyweight',
  };

  it('keeps both titles while a choice reveals, then removes, a third conflict', async () => {
    await twoInOneGroup();
    expect(titles()).toEqual(expected);
    // Keeping both goals puts two goals in one group, which lists a conflict between them.
    await choose('goal/g1', 'cloud');
    const pair = 'goal-key/["Pull-up","lb",true]';
    expect(titles()).toEqual({ ...expected, [pair]: 'Two goals for one exercise · Pull-up (lb, bodyweight)' });
    await choose('goal/g2', 'device');
    expect(titles()).toEqual({ ...expected, [pair]: 'Two goals for one exercise · Pull-up (lb, bodyweight)' });
    // Deleting the Pull-up goal again leaves one goal in the group, so that conflict goes away.
    await choose('goal/g1', 'device');
    expect(titles()).toEqual(expected);
  });

  it('recomputes the titles for a new sync preview after the cloud changes a goal', async () => {
    await twoInOneGroup();
    await choose('goal/g2', 'device');
    expect(titles()).toEqual(expected);
    // This phone deleted the Pull-up goal, so its title shows the cloud's version, which another phone changed.
    cloudChanges(data => ({ ...data, goals: [{ ...pullUp, weight: 40 }] }));
    await previewSync();
    expect(titles()).toEqual({ ...expected, 'goal/g1': 'Goal conflict · Pull-up (lb, bodyweight) · 5 reps × +40 lb' });
  });
});

describe('body entry conflicts', () => {
  // Entries store only a day, so two entries from one day share a base title.
  const date = new Date(2026, 11, 4).getTime();
  const morning: BodyEntry = { id: 'b1', date, weight: 80, unit: 'kg' };
  const evening: BodyEntry = { id: 'b2', date, weight: 81, unit: 'kg' };
  const noteEach = (note: string) => (data: WorkoutData): WorkoutData => ({ ...data, bodyLog: data.bodyLog!.map(entry => ({ ...entry, note })) });
  const expected = { 'body/b1': `Body conflict · ${bodyDay(date)} · 80 kg`, 'body/b2': `Body conflict · ${bodyDay(date)} · 81 kg` };

  it('keeps two same-day body entry titles while each one is chosen in the panel', async () => {
    await conflicting({ bodyLog: [morning, evening] }, { device: noteEach('Device'), cloud: noteEach('Cloud') });
    await openPanel();
    await previewSync();
    expect(titles()).toEqual(expected);
    await choose('body/b1', 'cloud');
    expect(titles()).toEqual(expected);
    await choose('body/b2', 'cloud');
    expect(titles()).toEqual(expected);
    expect(button('Confirm sync').disabled).toBe(false);
  });

  it('recomputes body entry titles in the panel for a new sync preview after a sibling stops conflicting', async () => {
    await conflicting({ bodyLog: [morning, evening] }, { device: noteEach('Device'), cloud: noteEach('Cloud') });
    await openPanel();
    await previewSync();
    await choose('body/b1', 'cloud');
    cloudChanges(data => ({ ...data, bodyLog: data.bodyLog!.map(entry => entry.id === 'b2' ? evening : entry) }));
    await previewSync();
    expect(titles()).toEqual({ 'body/b1': `Body conflict · ${bodyDay(date)}` });
  });

  it('recomputes the titles when a mounted list receives new versions under the same keys', async () => {
    // The panel unmounts this list between previews, but the list must not rely on that: the same keys can come back
    // holding other versions.
    const listed = (device: BodyEntry, other: BodyEntry): BodySyncConflict[] => [
      { key: 'body/b1', date, device, cloud: null }, { key: 'body/b2', date, device: other, cloud: null }];
    const show = (conflicts: BodySyncConflict[]) => act(async () => {
      root.render(<BodyNoteConflicts bodyConflicts={conflicts} noteConflicts={[]} choices={{}} onChoose={vi.fn()} />);
    });
    const legends = () => [...container.querySelectorAll('legend')].map(legend => legend.textContent);
    await show(listed(morning, evening));
    expect(legends()).toEqual([expected['body/b1'], expected['body/b2']]);
    await show(listed({ ...morning, weight: 79 }, evening));
    expect(legends()).toEqual([`Body conflict · ${bodyDay(date)} · 79 kg`, expected['body/b2']]);
  });
});
