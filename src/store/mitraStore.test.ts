import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NO_MEMORY } from '@/core/mitraMemory';
import { emptyWorkoutData } from '@/core/workouts';
import type { MitraDevice } from '@/mobile/mitraDevice';
import { checkKey, onlineMind, OnlineError, providerOf } from '@/mitra/onlineMind';
import { createMitraStore, mitraKey } from './mitraStore';

const KEY = `sk-ant-${'a'.repeat(30)}`, OPENAI = `sk-proj-${'b'.repeat(30)}`;
const good = { reply: 'Yes.', action: 'none', subject: '', day: '' }, ask = { text: 'Is creatine worth it?', data: emptyWorkoutData(), memory: NO_MEMORY, now: 1, newId: () => 'n' };
function device(more: Partial<MitraDevice> = {}) {
  const keys = new Map<string, string>();
  return { keys, state: vi.fn(async () => ({ ai: 'old-phone' as const })), ask: vi.fn(async () => good), readKey: vi.fn(async ({ scope }: { scope: string }) => keys.has(scope) ? { key: keys.get(scope)! } : {}),
    saveKey: vi.fn(async ({ scope, key }: { scope: string; key: string }) => { keys.set(scope, key); }), removeKey: vi.fn(async ({ scope }: { scope: string }) => { keys.delete(scope); }), ...more };
}
const online = (mind = async (): Promise<unknown> => good) => ({ check: vi.fn(async () => {}), mind: vi.fn(() => mind) });
beforeEach(() => localStorage.clear());
afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

it('remembers for one account on this device, and says when it can’t', () => {
  const store = createMitraStore(null, 'a');
  store.getState().remember({ ...NO_MEMORY, daysOff: [5] });
  expect(createMitraStore(null, 'a').getState().memory.daysOff).toEqual([5]);
  expect(createMitraStore(null, 'b').getState().memory).toEqual(NO_MEMORY);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
  store.getState().remember({ ...NO_MEMORY, daysOff: [1] });
  expect(store.getState()).toMatchObject({ kept: false, memory: { daysOff: [1] } });
  localStorage.setItem = Storage.prototype.setItem;
});
it('starts empty, and says so, when what was saved can’t be read', () => {
  localStorage.setItem(mitraKey('a'), '{"version":9}');
  expect(createMitraStore(null, 'a').getState()).toMatchObject({ kept: false, memory: NO_MEMORY });
});
it('checks a key, keeps it in the keychain only, and deletes it again', async () => {
  const phone = device(), net = online(), store = createMitraStore(phone, 'a', net);
  expect(await store.getState().connect('hello')).toBe(false); expect(store.getState().problem).toBe('shape'); expect(net.check).not.toHaveBeenCalled();
  expect(await store.getState().connect(` ${KEY} `)).toBe(true);
  expect(store.getState()).toMatchObject({ online: 'anthropic', keepsKey: true, problem: null });
  expect(JSON.stringify(store.getState()) + JSON.stringify({ ...localStorage })).not.toContain(KEY);
  const again = createMitraStore(phone, 'a', net); await again.getState().start(); expect(again.getState().online).toBe('anthropic');
  const other = createMitraStore(phone, 'b', net); await other.getState().start(); expect(other.getState().online).toBeNull();
  await store.getState().disconnect(); expect(phone.keys.size).toBe(0); expect(store.getState().online).toBeNull();
  await store.getState().connect(KEY); phone.removeKey = async () => { throw new Error('locked'); };
  await store.getState().disconnect(); expect(store.getState()).toMatchObject({ online: 'anthropic', problem: 'stuck' });
});
it('does not keep a refused key, or one that was taken back while it was checked', async () => {
  const phone = device(), store = createMitraStore(phone, 'a', { ...online(), check: async () => { throw new OnlineError('key'); } });
  expect(await store.getState().connect(KEY)).toBe(false); expect(store.getState()).toMatchObject({ problem: 'key', online: null, connecting: false });
  let pass = () => {}; const slow = createMitraStore(phone, 'a', { ...online(), check: () => new Promise<void>(resolve => { pass = resolve; }) });
  const connecting = slow.getState().connect(KEY); await slow.getState().disconnect(); pass();
  expect(await connecting).toBe(false); expect(slow.getState().online).toBeNull(); expect(phone.keys.size).toBe(0);
});
it('does not bring a key back that was read while it was being deleted', async () => {
  const phone = device(), store = createMitraStore(phone, 'a', online()), remove = phone.removeKey.bind(phone), read = phone.readKey.bind(phone);
  await store.getState().connect(KEY);
  let deleted = () => {}, answer = () => {};
  phone.removeKey = async of => { await new Promise<void>(resolve => { deleted = resolve; }); return remove(of); };
  // The app comes back to the front: the saved key is read before it is gone, and the answer arrives after.
  phone.readKey = async of => { const saved = await read(of); await new Promise<void>(resolve => { answer = resolve; }); return saved; };
  const leaving = store.getState().disconnect(), starting = store.getState().start(); await Promise.resolve();
  deleted(); await leaving; answer(); await starting;
  expect(store.getState().online).toBeNull(); expect(await store.getState().think(ask)).toBeNull();
});
it('asks the connected account first, then the iPhone, then nobody', async () => {
  const phone = device({ state: async () => ({ ai: 'ready' }) }), net = online(), store = createMitraStore(phone, 'a', net);
  expect(await store.getState().think(ask)).toBeNull();
  await store.getState().start(); expect(await store.getState().think(ask)).toMatchObject({ by: 'phone' });
  await store.getState().connect(KEY); expect(await store.getState().think(ask)).toMatchObject({ by: 'anthropic' });
  expect(phone.ask).toHaveBeenCalledTimes(1);
  const broke = createMitraStore(null, 'a', online(async () => { throw new OnlineError('money'); })); await broke.getState().connect(OPENAI);
  expect(broke.getState()).toMatchObject({ online: 'openai', keepsKey: false });
  expect(await broke.getState().think(ask)).toMatchObject({ reply: { kind: 'unsure', note: expect.stringContaining('no credit') } });
});
it('speaks each company’s own format and never repeats a key in an error', async () => {
  expect([providerOf(KEY), providerOf(OPENAI), providerOf('sk-')]).toEqual(['anthropic', 'openai', null]);
  const request = { instructions: 'i', prompt: 'p' }, { signal } = new AbortController(), text = JSON.stringify(good);
  const claude = vi.fn(async () => ({ status: 200, data: { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }] } }));
  expect(await onlineMind('anthropic', KEY, claude)(request, signal)).toEqual(good);
  expect(claude.mock.calls[0]).toMatchObject(['https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': KEY }, body: { system: 'i', output_config: { format: { type: 'json_schema' } } } }]);
  const gpt = vi.fn(async () => ({ status: 200, data: { status: 'completed', output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text }] }] } }));
  expect(await onlineMind('openai', OPENAI, gpt)(request, signal)).toEqual(good);
  expect(gpt.mock.calls[0]).toMatchObject(['https://api.openai.com/v1/responses', { headers: { Authorization: `Bearer ${OPENAI}` }, body: { store: false, instructions: 'i', input: 'p' } }]);
  expect(await onlineMind('anthropic', KEY, async () => ({ status: 200, data: { stop_reason: 'refusal', content: [{ type: 'text', text }] } }))(request, signal)).toBeNull();
  for (const [status, data, problem] of [[401, {}, 'key'], [429, { error: { code: 'insufficient_quota' } }, 'money'], [429, {}, 'busy'], [500, null, 'failed']] as const) await expect(checkKey('openai', OPENAI, async () => ({ status, data }))).rejects.toMatchObject({ problem });
  const error = await checkKey('openai', OPENAI, async () => { throw new Error(`failed with ${OPENAI}`); }).catch((caught: Error) => caught);
  expect(error).toMatchObject({ problem: 'offline' }); expect(`${(error as Error).message}${JSON.stringify(error)}`).not.toContain(OPENAI);
});
