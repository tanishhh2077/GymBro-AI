import type { CoachVoice } from '@/types/training';
import type { WeightUnit, Workout } from '@/types/workout';
import { plateStep, type PastForecast, type Range } from './forecast';
import type { Goal } from './goalPath';
import { daysBetween, nameInSentence } from './liftPlan';
import { plainNumber } from './weightDisplay';

/**
 * Mitra speaking as the person on a later date. Every number comes from the forecast or the log, and whatever lies
 * ahead is "probably". It never makes up a memory: what it recalls is in the log.
 */
export interface FutureFacts {
  readonly voice: CoachVoice; /** "December 31". */ readonly date: string;
  readonly lift: string; readonly reps: number; readonly unit: WeightUnit;
  /** As shown on screen. */ readonly range: Range; /** The lift today, by the same estimate. */ readonly today: Range;
  /** Middle of the chosen future less the middle of the unchanged one. */ readonly gap: number;
  readonly choice: 'plan' | 'more' | 'break'; /** "3 days a week". */ readonly days: string;
  readonly week: readonly Goal[]; readonly checks: readonly PastForecast[];
  readonly history: readonly Workout[]; readonly now: number;
}
const number = (value: number) => plainNumber(Math.round(value * 100) / 100);
const inReps = (reps: number) => reps === 1 ? 'for one rep' : `for ${reps} reps`;
const size = (gap: number, unit: WeightUnit) => `${Math.round(Math.abs(gap))} ${unit}`;

/** What the future you says first. */
export function futureOpening({ voice, date, lift, reps, unit, range, today, gap, choice }: FutureFacts): string {
  const name = nameInSentence(lift), between = `${number(range.low)} to ${number(range.high)} ${unit}`, now = `${number(today.middle)} ${unit}`, same = Math.abs(gap) < plateStep(today.middle, unit), behind = gap < 0;
  if (choice === 'break') {
    const cost = same || !behind ? 'You can hardly see it in my numbers' : `I’m probably about ${size(gap, unit)} behind where I’d be without it`;
    return { calm: `I’m you on ${date}. I took three weeks off and started again. ${cost}. My ${name} is probably ${between} ${inReps(reps)}.`,
      friend: `Hey, it’s you, on ${date}. I took those three weeks off, and it was okay. ${cost}. My ${name} is probably ${between} ${inReps(reps)}.`,
      tough: `${date}. It’s you. Three weeks off, then back to work. ${cost}. ${lift}: probably ${between}.`, brief: `You, ${date}. Three weeks off. ${lift}: probably ${between}.` }[voice];
  }
  return { calm: `I’m you on ${date}. My ${name} is probably ${between} ${inReps(reps)}. Yours is about ${now} today.`,
    friend: `Hey, it’s you, on ${date}. My ${name} is probably ${between} ${inReps(reps)} now. Remember ${now}? That’s you today.`,
    tough: `${date}. It’s you. ${lift}: probably ${between} ${inReps(reps)}. You’re at about ${now}. Get to work.`, brief: `You, ${date}. ${lift}: probably ${between}. Today: about ${now}.` }[voice];
}

const DAY = 86_400_000, BREAK = 10;
/** The longest time between two workouts in the last year, and how long it has been since the last one. */
export function longestGap(history: readonly Workout[], now: number): { readonly days: number; readonly back: number; readonly idle: number } | null {
  const done = history.flatMap(({ finishedAt: at }) => at !== null && at <= now && now - at <= 365 * DAY ? [at] : []).sort((a, b) => a - b);
  if (done.length < 2) return null;
  const gaps = done.slice(1).map((back, i) => ({ days: daysBetween(done[i], back), back }));
  return { ...gaps.reduce((longest, gap) => gap.days > longest.days ? gap : longest), idle: daysBetween(done.at(-1)!, now) };
}
const monthDay = (at: number) => new Date(at).toLocaleDateString('en', { month: 'long', day: 'numeric' });
const lower = (text: string) => text[0].toLowerCase() + text.slice(1);

export interface FutureAnswer { readonly id: 'week' | 'change' | 'stop' | 'sure'; readonly question: string; readonly answer: string }
/** What can be asked, with the answers. */
export function futureAnswers(facts: FutureFacts): readonly FutureAnswer[] {
  const { voice, week, gap, unit, lift, choice, days, date, checks, history, now } = facts, next = week.find(goal => !goal.done), rest = longestGap(history, now), apart = Math.round(Math.abs(gap));
  const first = !week.length ? 'Nothing. You have enough going on, and training can wait until it’s over.'
    : !next ? { calm: 'You’ve done it already. Rest, and do the same next week.', friend: 'You’ve already done it! Rest up, and I’ll see you next week.', tough: 'Done. Rest. Same again next week.', brief: 'All done. Rest.' }[voice]
    : { calm: `Start small: ${lower(next.text)}. That’s enough for this week.`, friend: `Just one small thing: ${lower(next.text)}. That’s all I need from you.`, tough: `${next.text}. This week. No excuses.`, brief: `${next.text}.` }[voice];
  const name = nameInSentence(lift), change = choice === 'break' ? `I came back. After the break I trained ${lower(days)} again. Strength mostly holds for about four weeks without training.`
    : apart >= plateStep(facts.today.middle, unit) ? `Training ${lower(days)}. By ${date} it’s probably worth about ${apart} ${unit} on the ${name}, compared with changing nothing.` : `Nothing big. I kept going, week after week. By these numbers, training ${lower(days)} changes little compared with what you do now.`;
  const stop = !rest ? 'Your log is too short to tell. Ask me again after a few weeks.'
    : rest.idle >= BREAK ? `You’re in a break now. Your last workout was ${rest.idle} days ago. One easy workout is enough to start again.`
    : rest.days >= BREAK ? `You once went ${rest.days} days without a workout. Then you came back on ${monthDay(rest.back)}. If it happens again, do that again.`
    : `Not so far. Your longest gap this past year was ${rest.days === 1 ? 'one day' : `${rest.days} days`}. If a longer one comes, just start again.`;
  const inside = checks.filter(check => check.within).length, sure = `I’m an estimate, not a promise. ${checks.length > 1 ? `Made the same way, ${inside === checks.length ? 'all' : inside} of your last ${checks.length} results would have landed in the range.` : 'Your log is still too short to check me against.'} ${inside < checks.length ? 'You can prove me wrong either way.' : 'Keep logging, so I stay honest.'}`;
  return [{ id: 'week', question: 'What do I do this week?', answer: first }, { id: 'change', question: 'What made the difference?', answer: change }, { id: 'stop', question: 'Did we ever stop?', answer: stop }, { id: 'sure', question: 'How sure are you?', answer: sure }];
}
