import { beforeEach, expect, it, vi } from 'vitest';
import type { HealthSource } from '@/mobile/healthSource';
import { createHealthStore, healthKey } from './healthStore';

const NOW = new Date(2026, 9, 8, 12).getTime();
const answer = (readAt = NOW) => ({ from: NOW - 86_400_000, readAt, daily: { steps: [{ at: NOW - 86_400_000, value: 9000 }] }, sleep: [], mindful: [], workouts: [], failed: [] });
const fakes = () => ({ state: vi.fn(async () => ({ available: true, asked: false })), ask: vi.fn(async () => {}), read: vi.fn(async (): Promise<unknown> => answer()) });
const source = (over: Partial<HealthSource> = {}) => ({ ...fakes(), ...over });
const refused = (code: string) => Object.assign(new Error('refused'), { code });
beforeEach(() => localStorage.clear());

it('has nothing to offer without Apple Health', async () => {
  const none = createHealthStore(null, 'me'); await none.getState().start(); await none.getState().connect();
  expect(none.getState()).toMatchObject({ available: false, on: false, reading: null });
  const empty = source({ state: async () => ({ available: false, asked: false }) }), store = createHealthStore(empty, 'me'); await store.getState().start();
  expect(store.getState().available).toBe(false); expect(empty.read).not.toHaveBeenCalled();
});

it('reads nothing until the person turns it on, and then again the next time the app opens', async () => {
  const health = source(), store = createHealthStore(health, 'me', () => NOW);
  await store.getState().start(); await store.getState().refresh();
  expect(health.read).not.toHaveBeenCalled(); expect(health.ask).not.toHaveBeenCalled();
  await store.getState().connect();
  expect(store.getState()).toMatchObject({ on: true, busy: false, problem: null }); expect(store.getState().reading!.daily.steps).toHaveLength(1);
  const again = createHealthStore(health, 'me', () => NOW); await again.getState().start();
  expect(again.getState().reading).not.toBeNull(); expect(health.ask).toHaveBeenCalledTimes(1);
  const other = createHealthStore(health, 'someone-else', () => NOW); await other.getState().start();
  expect(other.getState()).toMatchObject({ on: false, reading: null });
});

it('remembers the choice and never the records', async () => {
  const store = createHealthStore(source(), 'me'); await store.getState().connect();
  expect({ ...localStorage }).toEqual({ [healthKey('me')]: 'on' });
  store.getState().disconnect();
  expect({ ...localStorage }).toEqual({}); expect(store.getState()).toMatchObject({ on: false, reading: null });
});

it('drops a reading that arrives after Health was turned off', async () => {
  let give: (value: unknown) => void = () => {};
  const store = createHealthStore(source({ read: () => new Promise(resolve => { give = resolve; }) }), 'me');
  const reading = store.getState().connect(); await vi.waitFor(() => expect(store.getState().on).toBe(true));
  store.getState().disconnect(); give(answer()); await reading;
  expect(store.getState()).toMatchObject({ on: false, reading: null, busy: false });
});

it.each([['NOT_SIGNED', 'signed'], ['FAILED', 'failed']])('stays off when asking fails with %s', async (code, problem) => {
  const store = createHealthStore(source({ ask: async () => { throw refused(code); } }), 'me'); await store.getState().connect();
  expect(store.getState()).toMatchObject({ on: false, busy: false, problem }); expect(localStorage.length).toBe(0);
});

it('keeps the earlier numbers when a later reading fails, and tries again', async () => {
  let time = NOW;
  const health = fakes(), store = createHealthStore(health, 'me', () => time); await store.getState().connect();
  time += 60_000; await store.getState().refresh(); expect(health.read).toHaveBeenCalledTimes(1);
  time += 600_000; health.read.mockRejectedValueOnce(refused('LOCKED')); await store.getState().refresh();
  expect(store.getState()).toMatchObject({ problem: 'locked', on: true }); expect(store.getState().reading).not.toBeNull();
  health.read.mockResolvedValueOnce(answer(time)); await store.getState().refresh();
  expect(store.getState()).toMatchObject({ problem: null }); expect(health.read).toHaveBeenCalledTimes(3);
});

it('refuses an answer it does not know', async () => {
  const store = createHealthStore(source({ read: async () => ({ steps: 5 }) }), 'me'); await store.getState().connect();
  expect(store.getState()).toMatchObject({ on: true, reading: null, problem: 'failed' });
});
