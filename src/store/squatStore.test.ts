import { beforeEach, expect, it, vi } from 'vitest';
import { MOST_SQUATS, parseSquats, writeSquats, type KeptSquat } from '@/core/keptSquats';
import { createSquatStore, squatKey } from './squatStore';

const one = (id: string): KeptSquat => ({ id, on: '2026-10-03', seconds: [-1, 0, 1], depth: [0, .8, 0] });
const stored = (scope = 'me') => window.localStorage.getItem(squatKey(scope));
beforeEach(() => window.localStorage.clear());

it('keeps squats for one account, and deletes one', () => {
  const store = createSquatStore('me');
  expect(store.getState().keep(one('a'))).toBe(true); expect(store.getState().keep(one('b'))).toBe(true);
  expect(createSquatStore('me').getState().squats.map(item => item.id)).toEqual(['a', 'b']);
  expect(createSquatStore('you').getState().squats).toEqual([]);
  store.getState().remove('a');
  expect(parseSquats(stored()!).map(item => item.id)).toEqual(['b']);
});
it('keeps what another window saved in the meantime', () => {
  const here = createSquatStore('me'), there = createSquatStore('me');
  there.getState().keep(one('a')); here.getState().keep(one('b'));
  expect(here.getState().squats.map(item => item.id)).toEqual(['a', 'b']);
});
it('never writes over squats it cannot read, until they are deleted', () => {
  window.localStorage.setItem(squatKey('me'), '{"version":9}');
  const store = createSquatStore('me');
  expect(store.getState().problem).toBe('unreadable');
  expect(store.getState().keep(one('a'))).toBe(false); expect(stored()).toBe('{"version":9}');
  store.getState().clear();
  expect(stored()).toBeNull(); expect(store.getState().keep(one('a'))).toBe(true);
});
it('says when it is full or the device refuses, and keeps the rest', () => {
  window.localStorage.setItem(squatKey('me'), writeSquats(Array.from({ length: MOST_SQUATS }, (_, i) => one(`${i}`))));
  const store = createSquatStore('me');
  expect(store.getState().keep(one('more'))).toBe(false); expect(store.getState().problem).toBe('full');
  store.getState().remove('0');
  const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  expect(store.getState().keep(one('more'))).toBe(false); expect(store.getState().problem).toBe('refused');
  refuse.mockRestore();
  expect(parseSquats(stored()!)).toHaveLength(MOST_SQUATS - 1);
});
