import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '@/App';
import { emptyWorkoutData } from '@/core/workouts';
import type { MitraDevice } from '@/mobile/mitraDevice';
import { createWorkoutRepository, type WorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { mitraKey } from '@/store/mitraStore';
import type { Workout, WorkoutData } from '@/types/workout';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement, store: WorkoutStore, repository: WorkoutRepository;
const past = (name: string, ago: number, exercise: string, weight: number): Workout => { const at = Date.now() - ago * 86_400_000, id = `${name}-${ago}`.replace(' ', '-'); return { id, name, unit: 'kg', startedAt: at - 1000, finishedAt: at, exercises: [{ id: `${id}-e`, name: exercise, targetSets: 3, targetReps: 5, sets: [{ id: `${id}-s`, reps: 5, weight }] }] }; };
const history = [past('Leg Day', 9, 'Back squat', 90), past('Push Day', 4, 'Bench press', 70), past('Leg Day', 6, 'Back squat', 100)];
beforeEach(() => { localStorage.clear(); repository = createWorkoutRepository(new IDBFactory()); host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); delete window.sormaTestMitra; vi.restoreAllMocks(); });

const settle = async () => { for (let i = 0; i < 20; i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 1)); }); };
async function open(data: Partial<WorkoutData> = {}) { await repository.save(0, { ...emptyWorkoutData(), history, ...data }); store = createWorkoutStore(repository); await act(async () => root.render(<App workouts={store} />)); await settle(); }
const spoken = (item: Element) => (item.getAttribute('aria-label') ?? item.textContent!).trim();
async function press(...names: (string | RegExp)[]) {
  for (const name of names) {
    const target = [...document.querySelectorAll<HTMLButtonElement>('button')].filter(item => typeof name === 'string' ? spoken(item) === name : name.test(spoken(item))).at(-1);
    if (!target) throw new Error(`Missing ${name} among ${[...document.querySelectorAll('button')].map(spoken).join(' | ')}`);
    await act(async () => target.click()); await settle();
  }
}
async function write(label: string, value: string) {
  const input = document.querySelector<HTMLInputElement>(label)!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });
  await act(async () => { input.form!.requestSubmit(); }); await settle();
}
const say = (text: string) => write('.mitra-form input', text);
const sheet = () => document.querySelector('[role="dialog"]')!, answer = () => sheet().querySelector('[role="status"]')!.textContent!;
const ask = async () => press(/is next$/, 'Ask Mitra');

it('moves a workout, shows it on Home and takes it back', async () => {
  await open(); await ask();
  await say('Move leg day to tomorrow');
  expect(sheet().querySelector('h2')!.textContent).toBe('Move leg day to tomorrow'); expect(document.activeElement).toBe(sheet().querySelector('h2'));
  expect(answer()).toBe('Leg Day is tomorrow now. Until then, Push Day is next.');
  await press('Undo'); expect(answer()).toContain('as it was');
  await say('Move leg day to tomorrow'); await press('Close');
  expect(host.querySelector('.home-line')!.textContent).toBe('Leg Day is tomorrow Push Day is next');
  expect(host.querySelector('.home-foot')).not.toBeNull();
});
it('opens the lighter workout as a list, without starting it', async () => {
  await open(); await ask(); await press('I slept badly', 'Open Leg Day');
  expect(host.querySelector('[data-screen="list"]')!.textContent).toContain('Lighter today: one set fewer of each');
  expect(store.getState().data.active).toBeNull();
});
it('works around a sore spot in the library, keeps the rest there, and undoes only that', async () => {
  await open({ about: { name: 'Asha', injuries: ['Hips'] }, training: { goal: 'muscle' } }); await ask();
  await say('my knee hurts'); expect(store.getState().data.about).toEqual({ name: 'Asha', injuries: ['Hips', 'Knees'] }); expect(answer()).toContain('see a doctor or physio');
  await press('Undo'); expect(store.getState().data.about).toEqual({ name: 'Asha', injuries: ['Hips'] });
  await say('I hate back squats'); expect(store.getState().data.training).toEqual({ goal: 'muscle', avoid: ['Back squat'] });
  await press('Undo'); expect(store.getState().data.training).toEqual({ goal: 'muscle' });
});
it('says so when a change could not be saved', async () => {
  await open(); await ask();
  vi.spyOn(repository, 'save').mockRejectedValue(new Error('full')); await say('I hate back squats');
  expect(host.querySelector('[data-store-error]')!.textContent).toContain('could not be confirmed'); expect(store.getState().data.training).toBeUndefined();
});
it('offers help at once, and sends nothing, when someone is in danger', async () => {
  const phone = { state: async () => ({ ai: 'ready' }), ask: vi.fn(), readKey: async () => ({}) }; window.sormaTestMitra = phone as unknown as MitraDevice;
  await open(); await ask(); await say('I want to kill myself');
  expect(sheet().querySelector('h2')!.textContent).toBe('Talk to someone now');
  expect([...sheet().querySelectorAll('a')].map(link => link.getAttribute('href'))).toEqual(['tel:988', 'https://findahelpline.com']);
  expect(phone.ask).not.toHaveBeenCalled(); expect(JSON.stringify({ ...localStorage })).not.toContain('kill');
});
it('lets an AI answer what the rules can’t, and says who wrote it; without one it admits it', async () => {
  await open(); await ask(); await say('Is creatine worth it?'); expect(answer()).toContain('I’m not sure, and I’d rather say so than guess.');
  await act(async () => root.unmount()); root = createRoot(host);
  window.sormaTestMitra = { state: async () => ({ ai: 'ready' }), ask: async () => ({ reply: 'It helps a little.', action: 'none', subject: '', day: '' }), readKey: async () => ({}) } as unknown as MitraDevice;
  await act(async () => root.render(<App workouts={store} />)); await settle(); await ask(); await say('Is creatine worth it?');
  expect(answer()).toBe('It helps a little.Written by the iPhone’s AI. It can be wrong.');
});
it('shows what it remembers on You and your plan, and forgets it there', async () => {
  localStorage.setItem(mitraKey('guest'), JSON.stringify({ version: 1, notes: [{ id: 'n', text: 'I train with my sister', at: 1 }], daysOff: [5], datesOff: [], moves: [] }));
  await open(); await press('Settings', /^You and your plan/, /^What Mitra remembers/);
  expect([...sheet().querySelectorAll('li > span')].map(item => item.textContent)).toEqual(['Fridays are free', 'I train with my sister']);
  await press('Forget: I train with my sister', 'Close'); expect(localStorage.getItem(mitraKey('guest'))).not.toContain('sister');
  await press(/^How Mitra talks/, /^Tough coach/); await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)); }); await settle(); expect(store.getState().data.training).toEqual({ coachVoice: 'tough' });
  await press(/^Mitra’s AI/); await write('#mitra-key', 'hello'); expect(sheet().querySelector('[role="alert"]')!.textContent).toContain('doesn’t look like a key');
});
it('asks what someone trains for, keeps it, and shows goals up to December', async () => {
  await open(); await ask(); await press(/^Goals that change with your body/);
  expect(document.activeElement!.textContent).toBe('Goals that change with your body'); await press(/^Running/, '5K');
  expect(JSON.parse(localStorage.getItem(mitraKey('guest'))!).path).toEqual({ id: 'run', from: 5000 });
  expect([...sheet().querySelectorAll('h3')].map(item => item.textContent)).toEqual([expect.stringContaining('This week'), expect.stringContaining('By '), expect.stringContaining('By '), expect.stringContaining('A stretch')]);
  expect(sheet().textContent).toContain('For running, from 5K now'); expect(sheet().textContent).toContain('Run a half marathon');
  await press('Change', /^Swimming/); expect(sheet().textContent).toContain('How far can you swim now?'); await press('More questions'); expect(sheet().querySelector('h2')!.textContent).toBe('Ask Mitra');
  await say('I’m a yoga instructor'); await press('See your goals'); expect(sheet().textContent).toContain('handstand');
});
