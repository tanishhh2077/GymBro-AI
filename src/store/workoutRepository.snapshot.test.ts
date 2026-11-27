import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { emptyWorkoutData, STORAGE_LIMIT_MESSAGE } from '@/core/workouts';
import { fillToLibraryLimit, worstCaseLibrary, worstCaseWorkout } from '../../tests/libraryLimit';
import type { Workout, WorkoutData } from '@/types/workout';
import { createWorkoutRepository } from './workoutRepository';
import { createWorkoutStore } from './useWorkoutStore';

let factory: IDBFactory;
beforeEach(() => { factory = new IDBFactory(); });
function workout(id: string, finishedAt: number | null = 2000): Workout {
  return { id, name: 'Push', unit: 'kg', startedAt: 1000, finishedAt,
    exercises: [{ id: `${id}-e`, name: 'Bench', sets: [{ id: `${id}-s`, reps: 5, weight: 60 }] }] };
}
function library(revision = 0): WorkoutData {
  return { ...emptyWorkoutData(), revision, active: workout('active', null), history: [workout('h1'), workout('h2')] };
}
async function raw(value?: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const open = factory.open('gymbro-workouts', 1);
    open.onupgradeneeded = () => { open.result.createObjectStore('library'); };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result; const tx = db.transaction('library', value === undefined ? 'readonly' : 'readwrite');
      const request = value === undefined ? tx.objectStore('library').get('current') : tx.objectStore('library').put(value, 'current');
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}
function deeplyFrozen(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return true;
  return Object.isFrozen(value) && Object.values(value).every(deeplyFrozen);
}

describe('repository saves with reused validated data', () => {
  it('returns frozen loaded and saved libraries that later saves can reuse', async () => {
    await raw(library(3));
    const repository = createWorkoutRepository(factory);
    const loaded = await repository.load();
    expect(deeplyFrozen(loaded)).toBe(true);
    const saved = await repository.save(3, { ...loaded, active: { ...loaded.active!, name: 'Pull' } });
    expect(deeplyFrozen(saved)).toBe(true);
    expect(saved.history).toBe(loaded.history);
    expect(await raw()).toEqual({ ...library(4), active: { ...workout('active', null), name: 'Pull' } });
  });
  it('stores the values passed to save even if the caller changes its object afterwards', async () => {
    const repository = createWorkoutRepository(factory);
    const next = library() as WorkoutData & { active: { name: string } };
    const pending = repository.save(0, next);
    next.active.name = 'Changed during the transaction';
    expect((await pending).active?.name).toBe('Push');
    expect((await raw() as WorkoutData).active?.name).toBe('Push');
  });
  it('still rejects a corrupt stored record during a save after earlier saves were reused', async () => {
    const repository = createWorkoutRepository(factory);
    const first = await repository.save(0, library());
    const corrupt = { ...library(1), history: [{ ...workout('h1'), unit: 'stone' }, workout('h2')] };
    await raw(corrupt);
    await expect(repository.save(1, { ...first, active: null })).rejects.toMatchObject({ kind: 'storage' });
    expect(await raw()).toEqual(corrupt);
    await expect(repository.load()).rejects.toMatchObject({ kind: 'storage' });
  });
  it.each([
    ['an extra media field', (data: WorkoutData) => ({ ...data, video: 'blob:private' })],
    ['an extra nested field', (data: WorkoutData) => ({ ...data, active: { ...data.active!, pose: [] } })],
    ['a date object instead of a number', (data: WorkoutData) => ({ ...data, active: { ...data.active!, startedAt: new Date(1000) } })],
    ['a missing set value', (data: WorkoutData) => ({ ...data, history: [{ ...data.history[0], exercises: [{ ...data.history[0].exercises[0], sets: [{ id: 'x', reps: 5 }] }] }, data.history[1]] })],
    ['a newer schema', (data: WorkoutData) => ({ ...data, version: 7 })],
  ])('rejects a stored record that differs from the last commit by %s', async (_, change) => {
    const repository = createWorkoutRepository(factory);
    const first = await repository.save(0, library());
    const stored = change(structuredClone(first) as WorkoutData);
    await raw(stored);
    await expect(repository.save(1, { ...first, active: null })).rejects.toMatchObject({ kind: 'storage' });
    expect(await raw()).toEqual(stored);
  });
  it('detects another tab\'s newer revision although this tab reuses its validated library', async () => {
    const tab = createWorkoutRepository(factory), other = createWorkoutRepository(factory);
    const first = await tab.save(0, library());
    await other.save(1, { ...(await other.load()), active: null });
    await expect(tab.save(1, { ...first, active: { ...first.active!, name: 'Late' } })).rejects.toMatchObject({ kind: 'conflict' });
    expect((await raw() as WorkoutData)).toMatchObject({ revision: 2, active: null });
  });
  it('checks the size after the revision increment with reused validated parts', async () => {
    const full = fillToLibraryLimit(worstCaseLibrary(9), worstCaseWorkout);
    await raw(full);
    const repository = createWorkoutRepository(factory);
    const loaded = await repository.load();
    await expect(repository.save(9, loaded)).rejects.toMatchObject({ kind: 'validation', message: STORAGE_LIMIT_MESSAGE });
    expect(await raw()).toEqual(full);
  });
  it('gives the store frozen data so an accidental in-place edit throws instead of drifting', async () => {
    const store = createWorkoutStore(createWorkoutRepository(factory), { id: () => 'id-1', now: () => 5000 });
    await store.getState().load();
    expect(await store.getState().startWorkout('Legs', 'kg')).toEqual({ ok: true });
    const data = store.getState().data;
    expect(deeplyFrozen(data)).toBe(true);
    expect(() => { (data.active as { name: string }).name = 'Changed'; }).toThrow(TypeError);
    expect((await raw() as WorkoutData).active?.name).toBe('Legs');
  });
});
