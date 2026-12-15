import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AccountService } from '@/core/accountService';
import { emptyWorkoutData } from '@/core/workouts';
import { syncSnapshot, type SharedWorkoutSnapshot, type WorkoutCloud } from '@/core/workoutSync';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { WorkoutGoal } from '@/types/workout';
import { AccountPanel, GoalVersion, RecordVersion, SyncRemovalList } from './AccountPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
let store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
let shared: SharedWorkoutSnapshot;
let cloud: WorkoutCloud;
const goal: WorkoutGoal = { id: 'g1', name: 'Pull-up', unit: 'lb', bodyweight: true, weight: 25, reps: 5, createdAt: 1 };

beforeEach(async () => {
  repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository);
  await repository.save(0, { ...emptyWorkoutData(), goals: [goal] });
  await store.getState().load();
  shared = { revision: 0, data: emptyWorkoutData() };
  cloud = { read: async () => shared, write: vi.fn(async (revision: number, data) => {
    if (revision !== shared.revision) throw new Error('stale');
    shared = { revision: revision + 1, data: syncSnapshot(data) }; return shared;
  }) };
  // Establish a common base, then change the goal differently on each side.
  expect((await store.getState().confirmSync(await store.getState().previewSync(cloud), {}, cloud)).ok).toBe(true);
  expect((await store.getState().updateGoal('g1', store.getState().data.revision, { ...goal, weight: 30 })).ok).toBe(true);
  shared = { revision: shared.revision + 1, data: { ...shared.data, goals: [{ ...goal, weight: -10, reps: 8 }] } };
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });

const service = (): AccountService => ({ namespace: 'test', getAccount: async () => null, subscribe: () => () => {},
  sendCode: async () => {}, verifyCode: async () => ({ id: 'a', email: 'lifter@example.test' }), signOut: async () => {}, cloud: () => cloud });
function button(label: string) {
  const found = [...container.querySelectorAll('button')].find(item => item.textContent?.trim() === label);
  if (!found) throw new Error(`Missing button ${label}`);
  return found;
}
async function settle() { for (let index = 0; index < 5; index++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); }

it('lists goal conflicts with both versions and confirms sync after a choice', async () => {
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  await act(async () => button('Preview sync').click());
  await settle();
  const preview = container.querySelector('[aria-label="Sync preview"]')!;
  expect(preview.textContent).toContain('This device has 0 completed workouts, 0 routines and 1 goal.');
  expect(preview.textContent).toContain('Cloud has 0 completed workouts, 0 routines and 1 goal.');
  const conflict = [...preview.querySelectorAll('fieldset')].find(item => item.querySelector('legend')?.textContent === 'Goal conflict · Pull-up (lb, bodyweight)')!;
  expect(conflict).toBeDefined();
  // With no body log or exercise note conflicts, no empty, unnamed group is left behind.
  expect([...preview.querySelectorAll('fieldset')].map(item => item.querySelector(':scope > legend')?.textContent)).toEqual(['Goal conflict · Pull-up (lb, bodyweight)']);
  expect(conflict.textContent).toContain('Pull-up (lb, bodyweight) · 5 reps × +30 lb');
  expect(conflict.textContent).toContain('Pull-up (lb, bodyweight) · 8 reps × −10 lb assist');
  expect(button('Confirm sync').disabled).toBe(true);
  const cloudChoice = conflict.querySelector<HTMLInputElement>('input[value="cloud"]')!;
  expect(cloudChoice.name).toBe('goal/g1');
  await act(async () => cloudChoice.click());
  expect(button('Confirm sync').disabled).toBe(false);
  await act(async () => button('Confirm sync').click());
  await settle();
  expect(container.textContent).toContain('Sync complete.');
  expect(store.getState().data.goals).toEqual([{ ...goal, weight: -10, reps: 8 }]);
});

it('titles goal conflicts for one exercise name by their exact group, so each title is distinct', async () => {
  // A second Pull-up goal in kg, added on both sides with the same ID but different targets.
  expect((await store.getState().createGoal({ name: 'Pull-up', unit: 'kg', weight: 10, reps: 3 })).ok).toBe(true);
  const kg = store.getState().data.goals!.find(item => item.unit === 'kg')!;
  shared = { revision: shared.revision + 1, data: { ...shared.data, goals: [...shared.data.goals!, { ...kg, weight: 12 }] } };
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  await act(async () => button('Preview sync').click());
  await settle();
  const titles = [...container.querySelectorAll('[aria-label="Sync preview"] fieldset[role="radiogroup"] > legend')].map(legend => legend.textContent);
  expect(titles).toEqual(['Goal conflict · Pull-up (lb, bodyweight)', 'Goal conflict · Pull-up (kg)']);
});

it('names both groups in a goal conflict title when one side moved the goal to another unit', async () => {
  shared = { ...shared, data: { ...shared.data, goals: [{ ...goal, unit: 'kg', weight: -5, reps: 8 }] } };
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  await act(async () => button('Preview sync').click());
  await settle();
  expect(container.querySelector('[aria-label="Sync preview"] fieldset[role="radiogroup"] > legend')?.textContent)
    .toBe('Goal conflict · Pull-up (lb, bodyweight) or Pull-up (kg, bodyweight)');
});

it('tells apart two goal conflicts left in one group by a deletion and a move', async () => {
  repository = createWorkoutRepository(new IDBFactory());
  store = createWorkoutStore(repository);
  const row: WorkoutGoal = { id: 'g2', name: 'Row', unit: 'kg', weight: 80, reps: 8, createdAt: 2 };
  await repository.save(0, { ...emptyWorkoutData(), goals: [goal, row] });
  await store.getState().load();
  shared = { revision: 0, data: emptyWorkoutData() };
  expect((await store.getState().confirmSync(await store.getState().previewSync(cloud), {}, cloud)).ok).toBe(true);
  // This phone deleted the Pull-up goal and moved the Row goal into the Pull-up group; the cloud edited the
  // Pull-up goal and deleted the Row goal. Each conflict then has one version, in the same group.
  expect((await store.getState().deleteGoal('g1')).ok).toBe(true);
  expect((await store.getState().updateGoal('g2', store.getState().data.revision,
    { name: 'Pull-up', unit: 'lb', bodyweight: true, weight: 0, reps: 3 })).ok).toBe(true);
  shared = { revision: shared.revision + 1, data: { ...shared.data, goals: [{ ...goal, weight: 35 }] } };
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  await act(async () => button('Preview sync').click());
  await settle();
  const legends = [...container.querySelectorAll('[aria-label="Sync preview"] fieldset[role="radiogroup"] > legend')].map(item => item.textContent);
  expect(legends).toEqual(['Goal conflict · Pull-up (lb, bodyweight) · 5 reps × +35 lb', 'Goal conflict · Pull-up (lb, bodyweight) · 3 reps × bodyweight']);
});

it('resolves two goals created separately for one exercise', async () => {
  // Same exercise, unit and bodyweight setting with a different ID in the cloud.
  shared = { revision: shared.revision + 1, data: { ...shared.data, goals: [{ ...goal, id: 'g2', weight: 40, createdAt: 2 }] } };
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  await act(async () => button('Preview sync').click());
  await settle();
  const choice = container.querySelector<HTMLInputElement>('input[name="goal-key/[\\"Pull-up\\",\\"lb\\",true]"][value="cloud"]')!;
  expect(choice.closest('fieldset')?.textContent).toContain('5 reps × +40 lb');
  expect(button('Confirm sync').disabled).toBe(true);
  await act(async () => choice.click());
  // The cloud also deleted g1 while this device edited it: a second, ID-keyed conflict.
  expect(button('Confirm sync').disabled).toBe(true);
  await act(async () => container.querySelector<HTMLInputElement>('input[name="goal/g1"][value="cloud"]')!.click());
  await act(async () => button('Confirm sync').click());
  await settle();
  expect(container.textContent).toContain('Sync complete.');
  expect(store.getState().data.goals).toEqual([{ ...goal, id: 'g2', weight: 40, createdAt: 2 }]);
});

it('lists the second goal conflict that appears only after keeping the cloud goal', async () => {
  // This device replaced g1 with a new goal for the same exercise; the cloud edited g1.
  expect((await store.getState().deleteGoal('g1')).ok).toBe(true);
  expect((await store.getState().createGoal({ name: 'Pull-up', unit: 'lb', bodyweight: true, weight: 35, reps: 5 })).ok).toBe(true);
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  await act(async () => button('Preview sync').click());
  await settle();
  const sameExercise = 'input[name="goal-key/[\\"Pull-up\\",\\"lb\\",true]"]';
  expect(container.querySelector(sameExercise)).toBeNull();
  await act(async () => container.querySelector<HTMLInputElement>('input[name="goal/g1"][value="cloud"]')!.click());
  // Keeping the cloud goal leaves two goals for one exercise, so a second choice is needed and must be shown.
  expect(button('Confirm sync').disabled).toBe(true);
  const second = container.querySelector<HTMLInputElement>(`${sameExercise}[value="cloud"]`);
  expect(second).not.toBeNull();
  expect(second!.closest('fieldset')?.textContent).toContain('5 reps × +35 lb');
  // The revealed conflict asks a different question, so its title must not repeat the one that revealed it.
  const titles = [...container.querySelectorAll('[aria-label="Sync preview"] fieldset[role="radiogroup"] > legend')].map(legend => legend.textContent);
  expect(titles).toEqual(['Goal conflict · Pull-up (lb, bodyweight)', 'Two goals for one exercise · Pull-up (lb, bodyweight)']);
  expect(second!.closest('fieldset')?.querySelector('legend')?.textContent).toBe(titles[1]);
  await act(async () => second!.click());
  // Both chosen conflicts stay listed with their selected versions.
  expect(container.querySelector<HTMLInputElement>('input[name="goal/g1"][value="cloud"]')!.checked).toBe(true);
  expect(container.querySelector<HTMLInputElement>(`${sameExercise}[value="cloud"]`)!.checked).toBe(true);
  expect(button('Confirm sync').disabled).toBe(false);
  await act(async () => button('Confirm sync').click());
  await settle();
  expect(container.textContent).toContain('Sync complete.');
  expect(store.getState().data.goals).toEqual([{ ...goal, weight: -10, reps: 8 }]);
});

it('keeps the conflict choices on screen when a choice would leave two active workouts', async () => {
  // Share one active workout, then discard it here and start another while the cloud copy gains a note.
  expect((await store.getState().startWorkout('Push', 'kg')).ok).toBe(true);
  const first = store.getState().data.active!;
  expect((await store.getState().confirmSync(await store.getState().previewSync(cloud), { 'goal/g1': 'device' }, cloud)).ok).toBe(true);
  expect((await store.getState().discardWorkout()).ok).toBe(true);
  expect((await store.getState().startWorkout('Pull', 'kg')).ok).toBe(true);
  shared = { revision: shared.revision + 1, data: { ...shared.data, active: { ...first, note: 'Added on the other device' } } };
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  await act(async () => button('Preview sync').click());
  await settle();
  const choice = (source: string) => container.querySelector<HTMLInputElement>(`input[name="workout/${first.id}"][value="${source}"]`);
  await act(async () => choice('cloud')!.click());
  expect(container.querySelector('[aria-label="Sync preview"] [role="alert"]')?.textContent).toMatch(/two different active workouts/i);
  expect(button('Confirm sync').disabled).toBe(true);
  // The choice that caused the problem can still be changed.
  expect(choice('cloud')?.checked).toBe(true);
  await act(async () => choice('device')!.click());
  expect(container.querySelector('[aria-label="Sync preview"] [role="alert"]')).toBeNull();
  expect(button('Confirm sync').disabled).toBe(false);
  await act(async () => button('Confirm sync').click());
  await settle();
  expect(container.textContent).toContain('Sync complete.');
  expect(store.getState().data.active?.name).toBe('Pull');
});

it('shows schema5 set details so workout versions differing only there are distinguishable', async () => {
  await act(async () => root.render(<RecordVersion value={{ id: 'w', name: 'Pull day', unit: 'lb', startedAt: 1, finishedAt: 2,
    exercises: [{ id: 'e', name: 'Pull-up', bodyweight: true, superset: 'pair1', sets: [{ id: 's', reps: 6, weight: -20, rpe: 8.5 }] }] }} />));
  expect(container.textContent).toContain('Pull-up · Bodyweight · Superset pair1 · Regular 6 reps × −20 lb assist RPE 8.5');
});

it('writes bodyweight in lower case where it continues a set or goal line', async () => {
  await act(async () => root.render(<RecordVersion value={{ id: 'w', name: 'Pull day', unit: 'lb', startedAt: 1, finishedAt: 2,
    exercises: [{ id: 'e', name: 'Pull-up', bodyweight: true, sets: [{ id: 's', reps: 6, weight: 0 }] }] }} />));
  // The exercise's own "Bodyweight" tag starts its part of the line, so it keeps its capital.
  expect(container.textContent).toContain('Pull-up · Bodyweight · Regular 6 reps × bodyweight');
  await act(async () => root.render(<GoalVersion value={{ ...goal, weight: 0 }} />));
  expect(container.textContent).toContain('Pull-up (lb, bodyweight) · 5 reps × bodyweight');
  await act(async () => root.render(<SyncRemovalList removals={{ active: null, workouts: [], routines: [], goals: [{ ...goal, weight: 0 }],
    bodyEntries: [], exerciseNotes: [] }} replaced={null} />));
  expect(container.textContent).toContain('Goal · Pull-up (lb, bodyweight) · 5 reps × bodyweight');
});

it('shows a deleted goal version plainly', async () => {
  await act(async () => root.render(<GoalVersion value={null} />));
  expect(container.textContent).toBe('Deleted');
  await act(async () => root.render(<GoalVersion value={{ ...goal, bodyweight: undefined, unit: 'kg', weight: 100 }} />));
  expect(container.textContent).toContain('Pull-up (kg) · 5 reps × 100 kg');
});

it('provides role="radiogroup", aria-checked and arrow key navigation for conflict radio options', async () => {
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  await act(async () => button('Preview sync').click());
  await settle();
  const preview = container.querySelector('[aria-label="Sync preview"]')!;
  const fieldset = preview.querySelector('fieldset')!;
  expect(fieldset.getAttribute('role')).toBe('radiogroup');
  const legendId = fieldset.querySelector('legend')?.id;
  expect(legendId).toBeTruthy();
  expect(fieldset.getAttribute('aria-labelledby')).toBe(legendId);

  const deviceRadio = fieldset.querySelector<HTMLInputElement>('input[value="device"]')!;
  const cloudRadio = fieldset.querySelector<HTMLInputElement>('input[value="cloud"]')!;
  expect(deviceRadio.getAttribute('aria-checked')).toBe('false');
  expect(cloudRadio.getAttribute('aria-checked')).toBe('false');

  // Navigate using arrow keys
  deviceRadio.focus();
  await act(async () => {
    deviceRadio.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  });
  expect(cloudRadio.checked).toBe(true);
  expect(cloudRadio.getAttribute('aria-checked')).toBe('true');
});

it('restores focus to Preview sync button after canceling sync preview', async () => {
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  const previewBtn = button('Preview sync');
  previewBtn.focus();
  await act(async () => previewBtn.click());
  await settle();

  const cancelBtn = button('Cancel sync');
  await act(async () => cancelBtn.click());
  await settle();

  expect(document.activeElement).toBe(button('Preview sync'));
});


it('resolves every conflict ARIA reference for a spaced and quoted exercise name', async () => {
  const name = 'Bench "wide grip" press';
  expect((await store.getState().updateGoal('g1', store.getState().data.revision, { ...goal, name })).ok).toBe(true);
  shared = { revision: shared.revision + 1, data: { ...shared.data, goals: [{ ...goal, id: 'g2', name, weight: 40 }] } };
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  await act(async () => button('Preview sync').click()); await settle();
  const groups = [...container.querySelectorAll('[role="radiogroup"]')];
  expect(groups.some(group => group.textContent?.includes(name))).toBe(true);
  expect([...container.querySelectorAll('input')].some(input => input.name.startsWith('goal-key/') && input.name.includes('Bench'))).toBe(true);
  for (const group of groups) {
    const labelId = group.getAttribute('aria-labelledby')!;
    expect(labelId.split(/\s+/)).toHaveLength(1);
    expect(document.getElementById(labelId)).toBe(group.querySelector('legend'));
    for (const radio of group.querySelectorAll<HTMLInputElement>('input[type="radio"]')) {
      const detailsId = radio.getAttribute('aria-describedby')!;
      expect(detailsId.split(/\s+/)).toHaveLength(1);
      expect(document.getElementById(detailsId)?.textContent).toBeTruthy();
      expect([...container.querySelectorAll('label')].find(label => label.htmlFor === radio.id)).toBeTruthy();
    }
  }
});

it.each(['sync', 'guest'] as const)('restores focus after the deferred %s save and button re-enable', async action => {
  const guest = createWorkoutRepository(new IDBFactory(), 'guest');
  await guest.save(0, { ...emptyWorkoutData(), goals: [{ ...goal, id: 'guest-goal', name: 'Row' }] });
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }} store={store} guest={guest} />));
  const previewLabel = action === 'sync' ? 'Preview sync' : 'Preview guest copy';
  const confirmLabel = action === 'sync' ? 'Confirm sync' : 'Copy guest records';
  await act(async () => button(previewLabel).click()); await settle();
  if (action === 'sync') await act(async () => container.querySelector<HTMLInputElement>('input[value="cloud"]')!.click());
  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  if (action === 'sync') {
    const save = repository.saveSync;
    vi.spyOn(repository, 'saveSync').mockImplementation(async (...args) => { await pending; return save(...args); });
  } else {
    const save = repository.save;
    vi.spyOn(repository, 'save').mockImplementation(async (...args) => { await pending; return save(...args); });
  }
  const destination = button(previewLabel);
  const focus = destination.focus.bind(destination);
  // Match browsers: focus on a disabled button does nothing, even in DOM fakes.
  const focusAttempts: boolean[] = [];
  vi.spyOn(destination, 'focus').mockImplementation(() => {
    focusAttempts.push(destination.disabled);
    if (!destination.disabled) focus();
  });
  const confirm = button(confirmLabel); confirm.focus();
  await act(async () => confirm.click()); await settle();
  expect(destination.disabled).toBe(true);
  expect(focusAttempts).toEqual([]);
  release(); await settle();
  expect(destination.disabled).toBe(false);
  expect(focusAttempts).toEqual([false]);
  expect(document.activeElement).toBe(destination);
});

it('waits for a required reload before restoring focus after a failed save', async () => {
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  await act(async () => button('Preview sync').click()); await settle();
  await act(async () => container.querySelector<HTMLInputElement>('input[value="cloud"]')!.click());
  vi.spyOn(repository, 'saveSync').mockRejectedValueOnce(new Error('Storage failed'));
  const destination = button('Preview sync');
  const focus = vi.spyOn(destination, 'focus');
  await act(async () => button('Confirm sync').click()); await settle();
  expect(store.getState().needsReload).toBe(true);
  expect(destination.disabled).toBe(true);
  expect(focus).not.toHaveBeenCalled();
  await act(async () => { await store.getState().load(); });
  expect(destination.disabled).toBe(false);
  expect(document.activeElement).toBe(destination);
});

it('does not restore focus after the account panel unmounts during a save', async () => {
  await act(async () => root.render(<AccountPanel service={service()} account={{ id: 'a', email: 'lifter@example.test' }}
    store={store} guest={createWorkoutRepository(new IDBFactory(), 'guest')} />));
  await act(async () => button('Preview sync').click()); await settle();
  await act(async () => container.querySelector<HTMLInputElement>('input[value="cloud"]')!.click());
  let release: () => void = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  const save = repository.saveSync;
  vi.spyOn(repository, 'saveSync').mockImplementation(async (...args) => { await pending; return save(...args); });
  const focus = vi.spyOn(button('Preview sync'), 'focus');
  await act(async () => button('Confirm sync').click()); await settle();
  await act(async () => root.render(<p>Account panel closed</p>));
  release(); await settle();
  expect(focus).not.toHaveBeenCalled();
});
