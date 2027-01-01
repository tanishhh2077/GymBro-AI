import { IDBFactory } from 'fake-indexeddb';
import { expect, it } from 'vitest';
import { parseSquats, writeSquats } from '@/core/keptSquats';
import { NO_MEMORY, parseMitraMemory, writeMitraMemory } from '@/core/mitraMemory';
import { emptyWorkoutData } from '@/core/workouts';
import type { Workout, WorkoutData } from '@/types/workout';
import { eraseAccountLibrary, moveLibrary } from './deviceLibrary';
import { accountLibrary, GUEST_LIBRARY, type RememberedAccount } from './rememberedAccount';
import { mitraKey } from './mitraStore';
import { squatKey } from './squatStore';
import { createWorkoutRepository } from './workoutRepository';
import { createWorkoutStore } from './useWorkoutStore';

const account: RememberedAccount = { namespace: 'test', id: '11111111-1111-4111-8111-111111111111', email: 'synthetic@example.invalid', ask: [], left: [] };
const scope = `test:${account.id}`;
const workout = (id: string, finishedAt: number | null, reps = 5): Workout => ({ id, name: id, unit: 'kg', startedAt: 1_000, finishedAt,
  exercises: [{ id: `${id}-e`, name: 'Row', sets: [{ id: `${id}-s`, reps, weight: 50 }] }] });
async function setup(source: Partial<WorkoutData>, own: Partial<WorkoutData> = {}) {
  const factory = new IDBFactory(), guest = createWorkoutRepository(factory);
  await guest.save(0, { ...emptyWorkoutData(), ...source });
  const library = createWorkoutRepository(factory, accountLibrary(account));
  await library.save(0, { ...emptyWorkoutData(), ...own });
  const store = createWorkoutStore(library); await store.getState().load();
  return { factory, guest, library, store };
}

it('moves every kind of record, body data included, and empties the old library', async () => {
  const { factory, guest, library, store } = await setup({ active: workout('open', null), history: [workout('done', 2_000)],
    exerciseNotes: { Row: 'Elbows in' }, bodyLog: [{ id: 'b', date: 1_000, weight: 80, unit: 'kg' }], training: { goal: 'muscle' } });
  await moveLibrary(factory, GUEST_LIBRARY, store, scope);
  const moved = await library.load();
  expect(moved).toMatchObject({ active: { id: 'open' }, history: [{ id: 'done' }], exerciseNotes: { Row: 'Elbows in' }, bodyLog: [{ id: 'b' }], training: { goal: 'muscle' } });
  expect(await guest.load()).toMatchObject({ active: null, history: [] });
  expect((await guest.load()).bodyLog ?? []).toHaveLength(0);
});
it('keeps the account\'s own version of a record that an interrupted move already brought', async () => {
  const { factory, library, store } = await setup({ history: [workout('done', 2_000, 5), workout('new', 3_000)] }, { history: [workout('done', 2_000, 8)] });
  await moveLibrary(factory, GUEST_LIBRARY, store, scope);
  const { history } = await library.load();
  expect(history.map(item => item.id).sort()).toEqual(['done', 'new']);
  expect(history.find(item => item.id === 'done')!.exercises[0].sets[0].reps).toBe(8);
});
it('puts an open workout into History when the account already has one open', async () => {
  const { factory, library, store } = await setup({ active: workout('old', null) }, { active: workout('mine', null) });
  await moveLibrary(factory, GUEST_LIBRARY, store, scope);
  expect(await library.load()).toMatchObject({ active: { id: 'mine' }, history: [{ id: 'old', finishedAt: 1_000 }] });
});
it('leaves the old library untouched when the account library cannot take the records', async () => {
  const many = Array.from({ length: 600 }, (_, index) => workout(`a${index}`, 2_000)), more = many.map((_, index) => workout(`b${index}`, 2_000));
  const { factory, guest, store } = await setup({ history: many }, { history: more });
  await expect(moveLibrary(factory, GUEST_LIBRARY, store, scope)).rejects.toThrow(/1000 finished workouts/);
  expect((await guest.load()).history).toHaveLength(600);
});
it('erases one account\'s library and rest defaults only, and can be repeated', async () => {
  const { factory } = await setup({ history: [workout('guest', 2_000)] }, { history: [workout('mine', 2_000)] });
  localStorage.setItem(`gymbro-ai:exercise-rest:test:${account.id}`, '{}'); localStorage.setItem('gymbro-ai:exercise-rest:guest', '{}');
  const care = ['mitra', 'squats'].map(name => `gymbro-ai:${name}:test:${account.id}`); for (const key of care) localStorage.setItem(key, '{}');
  await eraseAccountLibrary(factory, account); await eraseAccountLibrary(factory, account);
  for (const key of care) expect(localStorage.getItem(key)).toBeNull();
  expect((await factory.databases()).map(item => item.name)).toEqual([GUEST_LIBRARY]);
  expect(localStorage.getItem(`gymbro-ai:exercise-rest:test:${account.id}`)).toBeNull();
  expect(localStorage.getItem('gymbro-ai:exercise-rest:guest')).toBe('{}');
});
it('leaves nothing of an earlier account behind, neither after moving it nor after deleting the new account', async () => {
  const { factory, store } = await setup({ history: [workout('guest', 2_000)] });
  const earlier = accountLibrary({ namespace: 'test', id: '22222222-2222-4222-8222-222222222222' });
  const old = createWorkoutRepository(factory, earlier), data = { ...emptyWorkoutData(), history: [workout('earlier', 2_000)] };
  await old.saveSync(0, data, { revision: 3, data });
  await moveLibrary(factory, earlier, store, scope);
  expect((await factory.databases()).map(item => item.name)).not.toContain(earlier);
  await old.saveSync(0, data, { revision: 3, data });
  await eraseAccountLibrary(factory, { ...account, left: [GUEST_LIBRARY, earlier] });
  expect((await factory.databases()).map(item => item.name)).toEqual([GUEST_LIBRARY]);
});
it('takes what Mitra was told and the kept squats along, and keeps the account\'s own', async () => {
  const { factory, store } = await setup({ history: [workout('guest', 2_000)] });
  const squat = (id: string) => ({ id, on: '2026-10-03', seconds: [-1, 0, 1], depth: [0, .8, 0] }), note = (id: string) => ({ id, text: id, at: 1 });
  localStorage.setItem(squatKey('guest'), writeSquats([squat('a')])); localStorage.setItem(squatKey(scope), writeSquats([squat('b')]));
  localStorage.setItem(mitraKey('guest'), writeMitraMemory({ ...NO_MEMORY, daysOff: [5], notes: [note('old')], sore: [{ spot: 'left-knee', at: 1 }] }));
  localStorage.setItem(mitraKey(scope), writeMitraMemory({ ...NO_MEMORY, daysOff: [1], notes: [note('own')] }));
  await moveLibrary(factory, GUEST_LIBRARY, store, scope);
  expect(parseSquats(localStorage.getItem(squatKey(scope))!).map(item => item.id)).toEqual(['a', 'b']);
  expect(parseMitraMemory(localStorage.getItem(mitraKey(scope))!)).toEqual({ ...NO_MEMORY, daysOff: [1, 5], notes: [note('old'), note('own')], sore: [{ spot: 'left-knee', at: 1 }] });
  expect([localStorage.getItem(squatKey('guest')), localStorage.getItem(mitraKey('guest'))]).toEqual([null, null]);
});
