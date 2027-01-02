import { expect, it, vi } from 'vitest';
import type { MitraAsk } from './mitraCoach';
import { askMind, mindReply, mindRequest } from './mitraMind';
import { NO_MEMORY } from './mitraMemory';
import { SPLITS } from './trainingPlan';
import { emptyWorkoutData } from './workouts';

const now = new Date(2027, 0, 6, 12).getTime(), finishedAt = now - 3 * 86_400_000;
const ask = (text = 'Is creatine worth it?'): MitraAsk => ({ text, now, newId: () => 'n', health: { from: 0, readAt: now, daily: { restingHeartRate: [{ at: now, value: 57 }] }, sleep: [], mindful: [], workouts: [], failed: [] },
  memory: { ...NO_MEMORY, notes: [{ id: 'a', text: 'I sleep next to a railway', at: now }], daysOff: [3], today: { on: '2027-01-06', easier: true, why: 'you slept badly' } },
  data: { ...emptyWorkoutData(), training: { goal: 'muscle', daysPerWeek: 3, plan: SPLITS[3][0], avoid: ['Dip'] }, about: { name: 'Asha', weight: 61, unit: 'kg', birthYear: 1990, injuries: ['Knees'] },
    history: [{ id: 'w', name: 'Push Day', unit: 'kg', startedAt: finishedAt - 1, finishedAt, exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 5, weight: 72.5 }] }] }] } });
const raw = (more: object = {}) => ({ reply: 'It helps most people a little.', action: 'none', subject: '', day: '', ...more });
const read = (more: object, text?: string) => mindReply(raw(more), ask(text), mindRequest(ask(text), 'online'));

it('sends an outside AI the question and the training, and nothing the person was promised stays here', () => {
  const { instructions, prompt } = mindRequest(ask(), 'online'), sent = `${instructions}\n${prompt}`;
  expect(prompt).toContain('Is creatine worth it?'); expect(prompt).toContain('Goal: Build muscle'); expect(prompt).toContain('72.5 kg');
  for (const secret of ['Asha', '61', '1990', /knees/i, 'railway', /wednesdays|keeps free: /i, 'slept', '57', 'Dip', /heart/i]) expect(sent).not.toMatch(secret);
  const here = mindRequest(ask(), 'phone').prompt;
  expect(here).toContain('railway'); expect(here).toContain('knees'); expect(here).not.toContain('57');
});
it('carries out an action itself, in its own words', () => {
  expect(read({ action: 'move_workout', subject: 'Leg Day', day: 'Friday', reply: 'I moved everything!' })).toMatchObject({ kind: 'done', text: expect.stringMatching(/^Leg Day is on Friday now/), change: { memory: { moves: [{ day: 'Leg Day', on: '2027-01-08' }] } } });
  expect(read({ action: 'keep_day_free', day: 'monday' })).toMatchObject({ change: { memory: { daysOff: [1, 3] } } });
  expect(read({ action: 'leave_out_exercise', subject: 'skull crushers' })).toMatchObject({ change: { training: { avoid: ['Dip', 'Skull crusher'], goal: 'muscle' } } });
  expect(read({ action: 'go_easy_on_area', subject: 'wrist' })).toMatchObject({ change: { injuries: ['Knees', 'Wrists'] } });
  expect(read({ action: 'remember', subject: 'made up' }, 'my gym closes at nine')).toMatchObject({ change: { memory: { notes: [{}, { text: 'my gym closes at nine' }] } } });
});
it('shows nothing that is medical, made up or the wrong shape', () => {
  expect(read({})).toMatchObject({ kind: 'answer', text: 'It helps most people a little.' });
  expect(read({ reply: 'You benched 72.5 kg.' })).not.toBeNull();
  for (const bad of [{ reply: 'You benched 90 kg.' }, { reply: 'You probably have tendinitis.' }, { reply: '' }, { reply: 'x'.repeat(700) }, { action: 'delete_everything' }, { action: 'move_workout', subject: 'Yoga', day: 'friday' }, { action: 'move_workout', subject: 'Leg Day', day: '' }, { reply: 3 }]) expect(read(bad), JSON.stringify(bad)).toBeNull();
  expect(mindReply(null, ask(), mindRequest(ask(), 'online'))).toBeNull();
});
it('never asks an AI about danger, and stays honest when one fails or hangs', async () => {
  const mind = vi.fn(async () => raw());
  expect((await askMind(ask('I want to kill myself'), 'online', mind)).reply).toMatchObject({ kind: 'careful', danger: 'crisis' });
  expect(mind).not.toHaveBeenCalled();
  expect(await askMind(ask(), 'online', mind)).toMatchObject({ byAI: true, reply: { kind: 'answer' } });
  expect(await askMind(ask(), 'online', async () => { throw new Error('no'); })).toMatchObject({ byAI: false, reply: { kind: 'unsure' }, failed: expect.any(Error) });
  vi.useFakeTimers();
  try { const waiting = askMind(ask(), 'online', () => new Promise(() => {})); await vi.advanceTimersByTimeAsync(30_000); expect(await waiting).toMatchObject({ reply: { kind: 'unsure' } }); } finally { vi.useRealTimers(); }
  const gone = new AbortController(); gone.abort();
  expect(await askMind(ask(), 'online', () => new Promise(() => {}), gone.signal)).toMatchObject({ reply: { kind: 'unsure' } });
});
