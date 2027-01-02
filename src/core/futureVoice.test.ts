import { expect, it } from 'vitest';
import type { CoachVoice } from '@/types/training';
import type { Workout } from '@/types/workout';
import { futureAnswers, futureOpening, longestGap, type FutureFacts } from './futureVoice';

const DAY = 86_400_000, now = new Date(2027, 0, 2, 12).getTime(), done = (ago: number): Workout => ({ id: `${ago}`, name: 'Day', unit: 'kg', startedAt: now - ago * DAY - 1, finishedAt: now - ago * DAY, exercises: [] });
const facts: FutureFacts = { voice: 'calm', date: 'December 31', lift: 'Back squat', reps: 5, unit: 'kg', range: { low: 105, middle: 115, high: 127.5 }, today: { low: 95, middle: 100, high: 105 }, gap: 4.2, choice: 'plan', days: '4 days a week', week: [{ id: 'days', text: 'Train on 2 days', done: false }], checks: [], history: [done(60), done(41), done(3)], now };
const answer = (id: string, more: Partial<FutureFacts> = {}) => futureAnswers({ ...facts, ...more }).find(item => item.id === id)!.answer;

it('gives a range and “probably” in every voice', () => {
  for (const voice of ['calm', 'friend', 'tough', 'brief'] satisfies CoachVoice[]) for (const choice of ['plan', 'more', 'break'] as const) { const said = futureOpening({ ...facts, voice, choice, gap: -4 }); expect(said).toContain('probably 105 to 127.5 kg'); expect(said).not.toMatch(/undefined|NaN/); }
  expect(futureOpening({ ...facts, choice: 'break', gap: 0 })).toContain('hardly see it');
});
it('recalls only what the log holds', () => {
  expect(longestGap(facts.history, now)).toMatchObject({ days: 38, idle: 3 });
  expect(answer('stop')).toBe('You once went 38 days without a workout. Then you came back on December 30. If it happens again, do that again.');
  expect(answer('stop', { history: [done(40), done(20)] })).toContain('Your last workout was 20 days ago'); expect(answer('stop', { history: [] })).toContain('too short');
});
it('asks for one thing this week, and nothing once it is done or life is in the way', () => {
  expect(answer('week')).toBe('Start small: train on 2 days. That’s enough for this week.');
  expect(answer('week', { week: [{ ...facts.week[0], done: true }] })).toContain('done it already'); expect(answer('week', { week: [] })).toContain('can wait');
});
it('says what it is', () => { expect(answer('sure')).toContain('an estimate, not a promise'); expect(answer('change')).toContain('about 4 kg on the back squat'); });
