import type { CoachVoice, MuscleGroup, TrainingGoal, TrainingSetup } from '@/types/training';
import type { WeightUnit, WorkoutData, WorkoutSet } from '@/types/workout';
import type { HealthReading } from './health';
import { ageGate, bodyNumbers } from './bodyNumbers';
import { goalsEnd, pathName } from './goalPath';
import { daysBetween, equipmentFor, groupFor, GROUPS, liftIn, nameInSentence, plannedExercise, sameLift, type DraftExercise } from './liftPlan';
import { current, dateKey, dateOf, dayAhead, weekdayName, whenText, withDateOff, withDayOff, withMove, withNote, withoutNote, withToday, type GoalPathId, type LifeKind, type LifeTraining, type MitraLife, type MitraMemory, type Weekday } from './mitraMemory';
import { lifeText, mitraNext, trainedToday } from './mitraPlan';
import { DANGER_TEXT, dangerIn, plainText, type Danger } from './mitraSafety';
import { lastTrained, liftProgress, muscleProgress, type MainLift } from './muscleProgress';
import { rotation, unitFor } from './nextUp';
import { openSpots, spotsFor, withSore, type SoreLevel, type SoreSpot } from './soreSpots';
import { areaWords, careAreas, CARE_AREAS, GOAL_NAMES, isAvoided, loadsArea, swapOut, wishesOf, withAvoided, type CareArea } from './trainingPlan';
import { plainNumber } from './weightDisplay';

/**
 * Mitra without any AI: plain rules that understand the requests the app can carry out and the questions its own
 * records answer. Everything it says about the person comes from their data, and whatever it does not understand it
 * says so, by returning null. An AI, where there is one, only fills that gap (`mitraMind.ts`).
 */
export interface MitraAsk {
  readonly text: string; readonly data: WorkoutData; readonly memory: MitraMemory; readonly now: number;
  /** Used for an answer on this screen only. */ readonly health?: HealthReading | null;
  readonly newId: () => string;
}
/** New values for what a request changes. A key that is absent stays as it is. */
export interface MitraChange { readonly memory?: MitraMemory; readonly training?: TrainingSetup; readonly injuries?: readonly string[] }
export interface MitraReply {
  /** `careful`: a limit of Mitra's, shown in the same plain words in every voice. */ readonly kind: 'done' | 'answer' | 'careful' | 'unsure';
  readonly text: string;
  /** A second, quieter sentence: a limit, or where a general number comes from. */ readonly note?: string;
  readonly change?: MitraChange;
  readonly danger?: Danger;
  /** Offers to open the next workout. */ readonly open?: boolean;
  /** Offers the two minutes for the hips and the neck. */ readonly desk?: boolean;
  /** Offers the goals up to the end of the year. */ readonly goals?: boolean;
  /** Offers the screen with the future you. */ readonly future?: boolean;
  readonly groups?: readonly MuscleGroup[];
}
type Say = Readonly<Record<CoachVoice, string>>;
export const DEFAULT_VOICE: CoachVoice = 'calm';
export const voiceOf = (data: WorkoutData): CoachVoice => data.training?.coachVoice ?? DEFAULT_VOICE;
export const VOICES: readonly { readonly id: CoachVoice; readonly name: string; readonly sample: string }[] = [
  { id: 'calm', name: 'Calm expert', sample: 'You’ve had two days off. Your legs are fresh, so today suits squats. Start at 85 kg.' },
  { id: 'friend', name: 'Honest friend', sample: 'Hey, missed you Tuesday. No stress. Want to do legs today, or something shorter?' },
  { id: 'tough', name: 'Tough coach', sample: 'Two missed. Let’s fix that. Squats, 85 kg, five sets.' },
  { id: 'brief', name: 'Few words', sample: 'Legs. 85 kg. Ready?' },
];
export const PAIN_NOTE = 'I can’t judge pain. If it’s sharp, new or getting worse, leave it alone and see a doctor or physio first.';
const GENERAL = 'General advice, not from your log.';

const DAYS: readonly (readonly [RegExp, Weekday])[] = [[/\bsundays?\b/, 0], [/\bmon(days?)?\b/, 1], [/\btue(s|sdays?)?\b/, 2], [/\bwed(nesdays?)?\b/, 3], [/\bthu(rs?|rsdays?)?\b/, 4], [/\bfri(days?)?\b/, 5], [/\bsaturdays?\b/, 6]];
export function weekdaysIn(text: string): Weekday[] {
  const found = DAYS.filter(([word]) => word.test(text)).map(([, day]) => day);
  return /\bweekends?\b/.test(text) ? [...new Set<Weekday>([...found, 0, 6])] : found;
}
function dateIn(text: string, now: number): string | undefined {
  if (/\btomorrow\b/.test(text)) return dayAhead(now, 1);
  const [day] = weekdaysIn(text);
  if (day !== undefined) { const ahead = (day - new Date(now).getDay() + 7) % 7; return dayAhead(now, ahead === 0 && /\bnext\b/.test(text) ? 7 : ahead); }
  return /\b(today|tonight|now)\b/.test(text) ? dateKey(now) : undefined;
}
const GROUP_WORDS: readonly (readonly [RegExp, MuscleGroup])[] = [[/\b(legs?|lower|quads?|hamstrings?|glutes?|calves|calf)\b/, 'legs'], [/\b(chest|pecs?)\b/, 'chest'], [/\b(back|lats?)\b/, 'back'],
  [/\b(shoulders?|delts?)\b/, 'shoulders'], [/\b(arms?|biceps?|triceps?)\b/, 'arms'], [/\b(core|abs?|stomach)\b/, 'core']];
export const groupIn = (text: string) => GROUP_WORDS.find(([word]) => word.test(text))?.[1];
const AREA_WORDS: readonly (readonly [RegExp, CareArea])[] = [[/\bknees?\b/, 'Knees'], [/\bhips?\b/, 'Hips'], [/\b(lower back|back)\b/, 'Lower back'], [/\b(shoulders?|rotator cuff)\b/, 'Shoulders'], [/\belbows?\b/, 'Elbows'], [/\bwrists?\b/, 'Wrists']];
const areasIn = (text: string) => AREA_WORDS.filter(([word]) => word.test(text)).map(([, area]) => area);

/** The workout someone means: by its name, by the muscle in it, or the one that is next. */
export function workoutIn(text: string, ask: Pick<MitraAsk, 'data' | 'memory' | 'now'>): string | undefined {
  const all = rotation(ask.data, ask.now), said = plainText(text);
  const named = all.filter(item => said.includes(item.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0]
    ?? all.find(item => { const [word] = item.name.toLowerCase().split(' '); return word.length > 2 && new RegExp(`\\b${word.replace(/\W/g, '')}\\b(?= (day|workout|session))`).test(said); });
  if (named) return named.name;
  const group = groupIn(said);
  if (group) return all.filter(item => item.groups.includes(group)).sort((a, b) => a.groups.length - b.groups.length)[0]?.name;
  return /\b(it|workout|session|training|this|lifting)\b/.test(said) && !/\b\w+ day\b/.test(said.replace(/\b(to|this|next|another|rest|a) day\b/g, '')) ? mitraNext(ask.data, ask.memory, ask.now).name : undefined;
}
const listWords = (items: readonly string[]) => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
const capital = (text: string) => text && text[0].toUpperCase() + text.slice(1);

export function moveDay(ask: MitraAsk, day: string, on: string): MitraReply {
  const { data, now } = ask, memory = withMove(ask.memory, day, on, now), when = whenText(on, now), next = mitraNext(data, memory, now), today = on === dateKey(now);
  const wait = today || next.name === day ? '' : ` Until then, ${next.name} is next.`, off = memory.daysOff.includes(new Date(`${on}T12:00`).getDay() as Weekday) ? ' You keep that day free, so this is a one-off.' : '';
  return { kind: 'done', change: { memory }, groups: rotation(data, now).find(item => item.name === day)?.groups, open: today, text: say(ask, {
    calm: `${day} is ${when} now.${wait}${off}`, friend: `Sure, ${day} is ${when} now.${wait}${off}`, tough: `${day}, ${when.replace(/^on /, '')}. Be there.${wait}${off}`, brief: `Moved. ${day}, ${when.replace(/^on /, '')}.` }) };
}
export function keepFree(ask: MitraAsk, days: readonly Weekday[], off: boolean): MitraReply {
  const memory = days.reduce((all, day) => withDayOff(all, day, off), ask.memory), names = listWords(days.map(day => `${weekdayName(day)}s`));
  const left = 7 - memory.daysOff.length, wanted = ask.data.training?.daysPerWeek, short = off && wanted !== undefined && left < wanted;
  return { kind: 'done', change: { memory }, text: say(ask, off ? { calm: `I’ll keep ${names} free.`, friend: `Got it, nothing on ${names}.`, tough: `${names} off. The other days count.`, brief: `${names} off.` }
    : { calm: `${capital(names)} are open again.`, friend: `Nice, ${names} are back on.`, tough: `${names} are back. Use them.`, brief: `${names} open.` }),
    ...(short ? { note: `That leaves ${left} ${left === 1 ? 'day' : 'days'} for a plan of ${wanted}. You can change the plan in Settings, under You and your plan.` } : off ? { note: 'Your workouts keep their order, so nothing gets skipped.' } : {}) };
}
export function dateFree(ask: MitraAsk, date: string): MitraReply {
  const memory = withDateOff(ask.memory, date, true), when = whenText(date, ask.now), { name } = mitraNext(ask.data, memory, ask.now);
  return { kind: 'done', change: { memory }, text: say(ask, { calm: `Nothing ${when}, then. ${name} stays next for when you’re back.`, friend: `No problem, nothing ${when}. ${name} will wait for you.`, tough: `Off ${when}. ${name} is waiting when you’re back.`, brief: `Off ${when}. Then ${name}.` }) };
}
export function easeToday(ask: MitraAsk, change: 'easier' | 'shorter', why: string): MitraReply {
  const memory = withToday(ask.memory, ask.now, change, why), next = mitraNext(ask.data, memory, ask.now);
  if (trainedToday(ask.data.history, ask.now)) return { kind: 'answer', text: say(ask, { calm: 'You’ve already trained today, so rest is the plan.', friend: 'You’re already done for today. Take it easy.', tough: 'Today’s work is done. Rest.', brief: 'Done today. Rest.' }) };
  const what = change === 'easier' ? 'one set fewer of each exercise' : 'only the first three exercises';
  return { kind: 'done', change: { memory }, open: true, groups: next.groups, text: say(ask, {
    calm: `I’ve made ${next.name} ${change === 'easier' ? 'lighter' : 'shorter'} for today, because ${why}: ${what}.`, friend: `Let’s go ${change === 'easier' ? 'easy' : 'short'} today, since ${why}. ${next.name} with ${what}.`,
    tough: `${next.name}, ${what}. Still counts.`, brief: `${next.name}: ${what}.` }),
    ...(change === 'easier' ? { note: 'Stop each set with about three reps left in you. Resting today is fine too.' } : {}) };
}
/** Adds sore areas and says what that changes in the next workout. */
export function workAround(ask: MitraAsk, areas: readonly CareArea[]): MitraReply {
  const { data, memory, now } = ask, injuries = [...new Set([...(data.about?.injuries ?? []), ...areas])];
  const numbered = () => { let n = 0; return () => String(n++); };
  const after: WorkoutData = { ...data, about: { ...data.about, injuries } }, next = mitraNext(after, memory, now), unit = unitFor(data);
  const old = mitraNext(data, memory, now).draft(unit, numbered()).exercises, fresh = next.draft(unit, numbered()).exercises;
  const swaps = old.flatMap(item => { const now = fresh.find(other => other.id === item.id); return now?.name === item.name ? [] : [now ? `${nameInSentence(now.name)} instead of ${nameInSentence(item.name)}` : `no ${nameInSentence(item.name)}`]; });
  const kept = fresh.filter(item => loadsArea(item.name, areas)).map(item => nameInSentence(item.name)), words = areaWords(areas);
  const what = swaps.length ? `${next.name} now has ${listWords(swaps)}.` : kept.length ? '' : `I know of nothing in ${next.name} that loads ${areas.length === 1 && !words.endsWith('s') ? 'it' : 'them'} heavily, so it stays the same.`;
  const stays = kept.length ? ` You chose ${listWords(kept)} yourself, so that stays until you take it out.` : '';
  return { kind: 'done', change: { injuries }, open: true, groups: next.groups, note: PAIN_NOTE, text: say(ask, {
    calm: `I’ll go easy on your ${words}. ${what}${stays}`, friend: `Sorry to hear that. I’ll go easy on your ${words}. ${what}${stays}`, tough: `We work around your ${words}. ${what}${stays}`, brief: `Easy on your ${words}. ${what}${stays}` }).trim() };
}
const BAD_NOTE = 'You marked it as bad, so leave it alone and see a doctor or physio before you train it. I can’t judge pain.';
/** Marks where it hurts, and works around it from now on. */
export function markSore(ask: MitraAsk, spots: readonly SoreSpot[], level?: SoreLevel): MitraReply {
  const reply = workAround(ask, [...new Set(spots.map(spot => spot.area))]);
  return { ...reply, change: { ...reply.change, memory: { ...ask.memory, sore: withSore(ask.memory.sore ?? [], spots.map(spot => spot.id), level, ask.now) } }, ...(level === 3 ? { note: BAD_NOTE, open: false } : {}) };
}
/** Closes the marks on these areas. An area is trained normally again only once nothing in it hurts. */
export function markBetter(ask: MitraAsk, areas: readonly CareArea[], spots: readonly SoreSpot[]): MitraReply {
  const { data, memory, now } = ask, marks = memory.sore ?? [], sore = spots.length ? withSore(marks, spots.map(spot => spot.id), 0, now) : marks;
  const left = openSpots(sore), done = areas.filter(area => !left.some(spot => spot.area === area)), still = left.filter(spot => areas.includes(spot.area));
  return { kind: 'done', change: { injuries: (data.about?.injuries ?? []).filter(item => !done.includes(item as CareArea)), ...(spots.length ? { memory: { ...memory, sore } } : {}) },
    ...(done.length ? { note: 'Start lighter than before and build up.' } : {}),
    text: !done.length ? `Good to hear. I’ll keep going easy, because your ${areaWords(still.map(spot => spot.name))} still ${still.length === 1 ? 'hurts' : 'hurt'}.`
      : say(ask, { calm: `Good to hear. I’ll stop working around your ${areaWords(done)}.`, friend: `That’s great news! I’ll stop working around your ${areaWords(done)}.`, tough: `Good. I’ll stop working around your ${areaWords(done)}.`, brief: `Good. No more working around your ${areaWords(done)}.` }) };
}
/** How people usually want to train through it, and for how long, until they choose otherwise. */
export const LIFE_USUAL: Readonly<Record<LifeKind, { readonly train: LifeTraining; readonly days: number }>> = {
  exams: { train: 'shorter', days: 14 }, travel: { train: 'anywhere', days: 7 }, fasting: { train: 'lighter', days: 30 }, period: { train: 'lighter', days: 5 }, other: { train: 'shorter', days: 7 } };
const LIFE_NOTE: Partial<Record<LifeKind, string>> = {
  fasting: 'You can train before or after you break the fast. In one small study of men, strength grew more when they trained after. Stop if you feel weak or unwell. If you have a health condition, take medicine, are pregnant or breastfeeding, or have had an eating disorder, ask your doctor before you fast and train.',
  period: 'In studies, the cycle hardly changes strength on average, but everyone is different. If you feel strong, train as normal and add the set back. If the pain or bleeding is unusual for you, see a doctor.' };
/** Plans around something that gets in the way, and lets the weekly target wait. */
export function planLife(ask: MitraAsk, life: MitraLife): MitraReply {
  const memory = { ...ask.memory, life }, next = mitraNext(ask.data, memory, ask.now), today = dateKey(ask.now), on = lifeText(life, ask.now);
  const what = { shorter: 'Each workout is only its first three exercises', lighter: 'Each exercise has one set fewer', anywhere: 'Your workouts need no equipment, only some floor', rest: 'No training' }[life.train];
  const wait = ask.data.training?.daysPerWeek ? ' Your weekly target waits too.' : '', note = LIFE_NOTE[life.kind];
  return { kind: 'done', change: { memory }, groups: next.groups, open: life.train !== 'rest' && life.from <= today && !trainedToday(ask.data.history, ask.now), ...(note ? { note } : {}), text: say(ask, {
    calm: `${on}. ${what}, then it’s back to normal.${wait}`, friend: `Got it. ${on}. ${what}, and no catching up afterwards.${wait}`, tough: `${on}. ${what}. Then back to work.`, brief: `${on}. ${what}.` }) };
}
export function endLife(ask: MitraAsk): MitraReply {
  const memory: MitraMemory = { ...ask.memory, life: undefined }, next = mitraNext(ask.data, memory, ask.now), done = trainedToday(ask.data.history, ask.now);
  return { kind: 'done', change: { memory }, groups: next.groups, open: !done, text: say(ask, { calm: `Welcome back. Everything is as before, and ${next.name} is next. There’s nothing to catch up on.`, friend: `Good to have you back! ${next.name} is up next, and there’s nothing to catch up on.`, tough: `Back to work. ${next.name} is next.`, brief: `Back to normal. ${next.name} next.` }) };
}
export function leaveOut(ask: MitraAsk, name: string, out: boolean): MitraReply {
  const lift = nameInSentence(name), training = withAvoided(ask.data.training, name, out);
  return { kind: 'done', change: { training }, text: say(ask, out ? { calm: `I won’t suggest ${lift} any more. Something for the same muscles takes its place.`, friend: `Fair enough, no more ${lift}. I’ll pick something else for the same muscles.`, tough: `No ${lift}. You’ll do something else for those muscles.`, brief: `No more ${lift}.` }
    : { calm: `I can suggest ${lift} again.`, friend: `Good, ${lift} is back on the list.`, tough: `${capital(lift)} is back.`, brief: `${capital(lift)}: back.` }) };
}
export function keepNote(ask: MitraAsk, text: string): MitraReply {
  return { kind: 'done', change: { memory: withNote(ask.memory, text, ask.newId(), ask.now) }, text: say(ask, { calm: 'I’ll remember that.', friend: 'Thanks for telling me. I’ll remember.', tough: 'Noted.', brief: 'Noted.' }), note: 'It isn’t uploaded. It doesn’t change your workouts by itself.' };
}
const say = (ask: Pick<MitraAsk, 'data'>, words: Say) => words[voiceOf(ask.data)];

function nextAnswer(ask: MitraAsk): MitraReply {
  const next = mitraNext(ask.data, ask.memory, ask.now), latest = lastTrained(ask.data.history), group = next.groups[0], at = group && latest[group];
  const why = next.dayOff ?? next.reasons[0] ?? (next.why === 'first' ? 'It works every muscle and helps you find your weights' : at === undefined ? 'You haven’t done it yet' : `You last trained ${group === 'legs' || group === 'arms' || group === 'shoulders' ? `your ${group}` : group === 'core' ? 'your core' : `your ${group}`} ${ago(at, ask.now)}`);
  const done = trainedToday(ask.data.history, ask.now);
  return { kind: 'answer', open: !done, groups: next.groups, text: done ? say(ask, { calm: `You’ve trained today, so rest. ${next.name} is next.`, friend: `You’re done for today, nice. ${next.name} is up next.`, tough: `Done today. ${next.name} next. Be ready.`, brief: `Rest. Then ${next.name}.` })
    : say(ask, { calm: `${next.name}. ${why}.`, friend: `How about ${next.name}? ${why}.`, tough: `${next.name}. ${why}. Let’s work.`, brief: `${next.name}.` }) };
}
const ago = (at: number, now: number) => { const days = daysBetween(at, now); return days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`; };
const measure = (value: number, unit: MainLift['measure']) => `${plainNumber(value)} ${unit === 'reps' && value === 1 ? 'rep' : unit}`;

function progressAnswer(ask: MitraAsk, lift: MainLift | undefined, asked: string): MitraReply {
  const groups = lift ? [groupFor(lift.name)].flatMap(group => group ?? []) : [];
  if (!lift || lift.points.length < 2) return { kind: 'answer', groups, text: say(ask, { calm: `I can’t tell yet. I need at least two workouts with ${asked} in them.`, friend: `Too early to say. Log ${asked} a couple of times and ask me again.`, tough: `Not enough logged. Do ${asked} twice, then ask.`, brief: `Not enough ${asked} logged yet.` }) };
  const first = lift.points[0], last = lift.points.at(-1)!, change = last.value - first.value, name = nameInSentence(lift.name), weeks = Math.round(daysBetween(first.at, last.at) / 7), over = weeks < 1 ? `over ${lift.points.length} workouts` : `in ${weeks} ${weeks === 1 ? 'week' : 'weeks'}`;
  const facts = `from ${measure(first.value, lift.measure)} to ${measure(last.value, lift.measure)} ${over}`;
  const text = change > 0 ? { calm: `Yes. Your ${name} went ${facts}.`, friend: `It is! Your ${name} went ${facts}.`, tough: `Yes. ${capital(name)}: ${facts}. Keep going.`, brief: `Yes. ${capital(facts)}.` }
    : change === 0 ? { calm: `Your ${name} has held at ${measure(last.value, lift.measure)} ${over}.`, friend: `It’s holding steady. Your ${name} has been at ${measure(last.value, lift.measure)} ${over}.`, tough: `Not yet. ${capital(name)} is stuck at ${measure(last.value, lift.measure)} ${over}.`, brief: `Same: ${measure(last.value, lift.measure)}.` }
    : { calm: `Not right now. Your ${name} went ${facts}.`, friend: `Not lately, and that happens. Your ${name} went ${facts}.`, tough: `No. ${capital(name)} went ${facts}.`, brief: `No. ${capital(facts)}.` };
  return { kind: 'answer', groups, text: say(ask, text), note: `Counting the ${lift.measure === 'reps' ? 'most reps' : 'heaviest set'} of each workout.${change > 0 ? '' : ' One or two lighter workouts don’t say much by themselves.'}` };
}
function heavyAnswer(ask: MitraAsk, name: string): MitraReply {
  const group = groupFor(name), groups = group ? [group] : [], lift = nameInSentence(name);
  const before = [...ask.data.history].filter(workout => workout.finishedAt !== null).sort((a, b) => b.finishedAt! - a.finishedAt!)
    .flatMap(workout => workout.exercises.filter(item => sameLift(item.name, name) && !item.bodyweight && !item.timed).map(item => ({ at: workout.finishedAt!, unit: workout.unit, sets: item.sets.filter((set): set is WorkoutSet & { reps: number } => set.kind !== 'warmup' && set.reps !== undefined) }))).find(item => item.sets.length);
  if (!before) {
    const bar = equipmentFor(name) === 'Barbell', unit: WeightUnit = unitFor(ask.data);
    return { kind: 'answer', groups, note: bar ? `${GENERAL} If the empty bar is too heavy, use dumbbells.` : GENERAL, text: say(ask, { calm: `Start ${bar ? `with the empty bar, usually ${unit === 'kg' ? '20 kg' : '45 lb'},` : 'light'} and add a little each set. Your weight is the one where ten reps feel like you had two or three left.`, friend: `Start light${bar ? ', just the bar' : ''}, and build up. When ten reps feel like you had two or three left, that’s your weight.`, tough: `${bar ? 'Empty bar' : 'Light'} first. Add weight until ten clean reps leave two or three in the tank. Stop there.`, brief: `${bar ? 'Empty bar' : 'Light'} first. Stop at ten reps with two or three left.` }) };
  }
  const top = before.sets.reduce((best, set) => set.weight > best.weight ? set : best), what = `${plainNumber(top.weight)} ${before.unit} for ${top.reps} ${top.reps === 1 ? 'rep' : 'reps'}`;
  return { kind: 'answer', groups, text: say(ask, { calm: `Your heaviest set of ${lift} ${ago(before.at, ask.now)} was ${what}. Start there, and add a little only if every rep was clean.`, friend: `Last time, ${ago(before.at, ask.now)}, you did ${what}. Try that again and go up a touch if it feels good.`, tough: `${what}, ${ago(before.at, ask.now)}. Match it. Then beat it if the reps are clean.`, brief: `${capital(what)} last time. Start there.` }) };
}
function lastAnswer(ask: MitraAsk, group: MuscleGroup): MitraReply {
  const { lastTrainedAt: at, setsThisWeek } = muscleProgress(ask.data.history, group, ask.now), name = `your ${group}`, sets = `${setsThisWeek} ${setsThisWeek === 1 ? 'set' : 'sets'} this week`;
  return { kind: 'answer', groups: [group], text: at === undefined ? `There’s nothing for ${name} in your log yet.` : say(ask, { calm: `You last trained ${name} ${ago(at, ask.now)}, with ${sets}.`, friend: `That was ${ago(at, ask.now)}. You’ve done ${sets} for ${name}.`, tough: `${capital(ago(at, ask.now))}. ${capital(sets)}.`, brief: `${capital(ago(at, ask.now))}. ${capital(sets)}.` }) };
}
const KG_PER_LB = 0.45359237;
function proteinAnswer(ask: MitraAsk): MitraReply {
  const { weight, unit } = ask.data.about ?? {}, kilos = weight === undefined ? undefined : unit === 'lb' ? weight * KG_PER_LB : weight;
  const gate = ageGate(ask.data.about?.birthYear, ask.now), { height } = bodyNumbers(ask.data, ask.now);
  if (gate === 'under') return { kind: 'answer', text: 'I don’t give a number under 18. What you need while you grow depends on more than your weight. A doctor or a dietitian can work it out with you.' };
  // Muscle sets the need, not every kilogram, so weight stops counting at a BMI of 30.
  const most = height ? 30 * (height / 100) ** 2 : Infinity, counted = kilos === undefined ? undefined : Math.min(kilos, most);
  const near = (grams: number) => Math.round(grams / 5) * 5, range = counted === undefined ? '1.4 to 2 g for each kilogram you weigh' : `about ${near(counted * 1.4)} to ${near(counted * 2)} g a day at ${counted < kilos! ? 'your height' : `${plainNumber(weight!)} ${unit}`}`;
  const logged = ask.health?.daily.protein?.filter(point => daysBetween(point.at, ask.now) === 1 && point.at < ask.now).at(-1);
  const seen = logged ? ` Apple Health has ${Math.round(logged.value)} g for yesterday.` : '';
  return { kind: 'answer', note: 'From the International Society of Sports Nutrition, 2017, for healthy adults who train. At a high body weight, the lower end or less is usually enough. If you’re under 18 or pregnant, or have a kidney problem, ask your doctor.',
    text: say(ask, { calm: `A common range for people who lift is ${range}.${seen}`, friend: `For lifting, aim for ${range}.${seen}`, tough: `${capital(range)}. Every day.${seen}`, brief: `${capital(range)}.${seen}` }) };
}
function insteadOf(ask: MitraAsk, name: string): MitraReply | null {
  const draft = { name: '', unit: unitFor(ask.data), exercises: [{ ...plannedExercise(name, ask.data.history), id: 'one' } as DraftExercise] };
  const [swap] = swapOut(draft, 'one', ask.data.history, wishesOf(ask.data)).exercises, group = groupFor(name);
  if (!swap || swap.name === name) return null;
  const other = capital(nameInSentence(swap.name)), lift = nameInSentence(name);
  return { kind: 'answer', groups: group ? [group] : [], text: say(ask, { calm: `${other} trains the same muscles as ${lift}.`, friend: `Try ${nameInSentence(swap.name)}. It trains the same muscles.`, tough: `${other}. Same muscles, no excuses.`, brief: `${other}.` }), note: 'In a workout, tap an exercise to swap it.' };
}
function recall({ data, memory }: MitraAsk): MitraReply {
  const facts = [data.training?.goal && `your goal is to ${GOAL_NAMES[data.training.goal].toLowerCase()}`, data.about?.injuries?.length && `you’d like me to go easy on your ${areaWords(data.about.injuries)}`,
    memory.daysOff.length && `you keep ${listWords(memory.daysOff.map(day => `${weekdayName(day)}s`))} free`, data.training?.avoid?.length && `you don’t want ${listWords(data.training.avoid.map(nameInSentence))}`].filter((fact): fact is string => !!fact);
  const notes = memory.notes.slice(-3).map(note => `“${note.text}”`);
  return { kind: 'answer', text: [facts.length ? `I know that ${listWords(facts)}.` : '', notes.length ? `You told me ${listWords(notes)}.` : ''].filter(Boolean).join(' ') || 'Only what’s in your log so far. Tell me about sore spots, days you can’t train, or anything else.', note: 'All of it is in Settings, under You and your plan, where you can take things out.' };
}

const QUESTION = /^(how|what|when|which|why|who|where|is|are|am|do|does|did|can|could|should|would|will)\b|\?\s*$/;
const PAIN = /\b(hurts?|hurting|pain|painful|aches?|aching|sore|injur\w*|tweaked|strain(ed)?|sprain(ed)?|stiff|bad|clicks?|clicking|bothers?|bothering|acting up|messed up)\b/;
/** "Not better", which would otherwise read as better. */
const NOT_BETTER = /\b(not|isn'?t|aren'?t|no|never|hasn'?t|haven'?t|doesn'?t|don'?t)( \w+){0,3} (better|healed|recovered|fine|ok(ay)?)\b/;
const NO_PAIN = /\b(no|without|zero|free of|stopped having)( more| any)? (knee |hip |back |shoulder |elbow |wrist |joint )?(pain|aches?|soreness)\b|\bpain ?free\b|\b(isn'?t|aren'?t|not) (painful|aching|in pain)\b/;
const BETTER = /\b(better|healed|fine now|ok(ay)? now|good now|recovered|no longer (hurts?|sore)|(doesn'?t|don'?t|not|stopped) (hurt(s|ing)?|sore|bother\w*)( (any ?more|now))?)\b/;
const CANNOT = /\b(can'?t|cannot|can not|won'?t|not|never|no|busy|off|free|away|unable|don'?t|skip|keep)\b/;
const GOALS: readonly (readonly [RegExp, TrainingGoal])[] = [[/\b(stronger|strength)\b/, 'strength'], [/\b(build|gain|grow|put on|more) (some |more )?(muscle|mass|size)|\b(bigger|hypertrophy)\b/, 'muscle'], [/\b(marathon|triathlon|race|10 ?k|5 ?k|ironman|hyrox|competition)\b/, 'event'], [/\b(stay|get|getting|staying) (fit|fitter|in shape|healthy)\b/, 'fitness']];

const PATH_WORDS: readonly (readonly [RegExp, GoalPathId])[] = [[/\b(swimmer|swimming|swim)\b/, 'swim'], [/\b(runner|running|marathon|half marathon|5 ?k|10 ?k|run)\b/, 'run'], [/\b(yogi|yoga)\b/, 'yoga'],
  [/\b((personal|pt|fitness|gym) (trainer|guy|coach|instructor)|pt|trainer)\b/, 'trainer'], [/\b(engineer|developer|programmer|accountant|office worker|desk (job|worker)|office job)\b/, 'desk'], [/\b(power ?lifter|weight ?lifter)\b/, 'lift'], [/\bathlete\b/, 'athlete']];
/** "I'm a swimmer", "I teach yoga", "I want to train as an athlete", "training for a marathon": what the goals should follow. */
function pathIn(text: string): GoalPathId | undefined {
  const who = /^(?:i'?m|i am|i work as|i teach|i have(?= an? (?:desk|office) job)|i(?: want to|'d like to)? train (?:as|like)|train me (?:as|like)|i want to (?:be|become|train for|run)|i(?:'m| am) training (?:for|to be)) (?:an? |the |my )?(.+)$/.exec(text)?.[1];
  // "I'm a runner", not "I'm running late" or "I have a run on Friday".
  if (!who || /\b(former|ex|retired|used|hurts?|pain|sore|injur\w*|therap\w*|\w+'s|late|not|no|never|done|finished|friend|wife|husband|partner|dad|mom|mum|brother|sister|today|tonight|tomorrow|first|before|after)\b/.test(who) || weekdaysIn(who).length) return undefined;
  const job = /^i('?m| am| work| teach| have)\b/.test(text) && !/training (for|to be)/.test(text), found = PATH_WORDS.find(([word]) => word.test(who))?.[1];
  return job && !/\b(er|swimmer|runner|yogi|yoga|trainer|coach|instructor|guy|pt|engineer|developer|programmer|accountant|worker|job|lifter|powerlifter|weightlifter|athlete)\b/.test(who) ? undefined : found;
}
export function followPath(ask: MitraAsk, id: GoalPathId, training?: TrainingSetup): MitraReply {
  const name = pathName(id).toLowerCase(), end = new Date(goalsEnd(ask.now)), month = end.toLocaleDateString('en', { month: 'long' }), { from } = ask.memory.path?.id === id ? ask.memory.path : {};
  return { kind: 'done', goals: true, change: { memory: { ...ask.memory, path: { id, ...(from === undefined ? {} : { from }) } }, ...(training ? { training } : {}) }, text: say(ask, {
    calm: `Your goals now follow “${name}”. They start easy this week and grow until ${month} ${end.getDate()}.`, friend: `Love it. Your goals now follow “${name}”, from an easy start this week to something big in ${month}.`,
    tough: `“${name[0].toUpperCase()}${name.slice(1)}”. Goals are set. Start this week.`, brief: `Goals: ${name}.` }) };
}
const LIFE_WORDS: readonly (readonly [RegExp, LifeKind])[] = [[/\b(exams?|finals week|finals|midterms?)\b/, 'exams'], [/\b(ramadan|fasting)\b/, 'fasting'], [/\b(on|got|started|have) my period\b|\bmy period (started|came|is here)\b/, 'period'],
  [/\b(travell?ing|vacation|on (a )?(business )?trip|on holiday|out of town|(in|at) a hotel)\b/, 'travel']];
const LIFE_OVER = /\b(finished|done with|through with|completed|survived) (with )?(all )?(my |the )?(last )?(exams?|finals|midterms?|ramadan|fasting|trip|travell?ing|vacation|holidays?)\b|\b(i'?m (back|home)( (now|again|from .+))?$|back (from|at) (my |the )?(trip|travel\w*|vacation|holiday|gym|home)|(exams?|finals|midterms?|ramadan|trip|vacation|holidays?|fasting|period|it)('s| is| are)? (is |are )?(over|done|finished|ended))\b/;
const SITTING = /\b(been sitting|(sitting|sat) (all|for|at|down all)|(hours|all day|stuck) (at|on) (a |my |the )?(desk|computer|laptop|chair)|desk (all day|job|body)|stiff neck|neck (is |feels |'s )?(so |really |very )?(stiff|tight))\b/;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** "January 20" or "20 January": the next one from this moment. Otherwise a weekday or tomorrow. */
function dayIn(text: string, from: number): string | undefined {
  const month = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?', number = '(?:the )?(\\d{1,2})(?:st|nd|rd|th)?\\b';
  const first = new RegExp(`\\b${month} ${number}`).exec(text), last = first ? null : new RegExp(`\\b${number} (?:of )?${month}`).exec(text);
  const name = first?.[1] ?? last?.[2], day = Number(first?.[2] ?? last?.[1]);
  if (!name) return dateIn(text, from);
  const start = new Date(from), at = (year: number) => new Date(year, MONTHS.indexOf(name), day), on = dateKey(at(start.getFullYear()).getTime()) < dateKey(from) ? at(start.getFullYear() + 1) : at(start.getFullYear());
  return on.getDate() === day ? dateKey(on.getTime()) : undefined;
}
/** "I have exams until Friday", "travelling for 5 days", "I'm back". */
function lifeIn(text: string, ask: MitraAsk): MitraReply | null {
  const { memory, now } = ask, today = dateKey(now);
  if (QUESTION.test(text)) return null;
  if (memory.life && LIFE_OVER.test(text)) return endLife(ask);
  const kind = LIFE_WORDS.find(([word]) => word.test(text))?.[1];
  if (!kind || LIFE_OVER.test(text) || /\b(not|no|never|don'?t have|after|used to|last (week|month|year))\b.*\b(exams?|finals|midterms?|ramadan|fasting|period|travell?ing|vacation|trip|holiday)\b/.test(text)) return null;
  const { days: usual, train } = LIFE_USUAL[kind], monday = dayAhead(now, (8 - new Date(now).getDay()) % 7 || 7);
  const [, start] = /\b(?:from|starting|starts?) (.+?)(?= (?:until|till|to|for)\b|$)/.exec(text) ?? [], from = /\bnext week\b/.test(text) ? monday : start ? dayIn(start, now) ?? today : /\btomorrow\b/.test(text) && !/\b(until|till) tomorrow\b/.test(text) ? dayAhead(now, 1) : today;
  // "Travelling to Texas" names a place, so "to" only ends a stretch that was given a start.
  const home = /\bback (?:on |by )(.+)/.exec(text)?.[1], end = /\b(?:until|till|through) (.+)/.exec(text)?.[1] ?? /\bfrom .+? to (.+)/.exec(text)?.[1] ?? home;
  const [, count, unit] = /\b(?:for |next )(?:the next |another |about )?(\d+|a|one|two|three|four|five|six) (days?|weeks?)\b/.exec(text) ?? [];
  const number = Number(count) || { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }[count ?? ''] || 0, begin = new Date(`${from}T12:00`).getTime();
  const named = end ? dayIn(end, begin) : undefined, said = named && end === home ? dayAhead(dateOf(named), -1) : named, last = said && said >= from ? said : number ? dayAhead(begin, Math.min(number * (unit.startsWith('w') ? 7 : 1), 90) - 1) : /\bweek\b/.test(text) ? dayAhead(begin, (7 - new Date(begin).getDay()) % 7) : dayAhead(begin, usual - 1);
  const none = /\b(can'?t|cannot|won'?t|not going to|no) (train|lift|work ?out|gym|training|time to train)\b/.test(text);
  return planLife(ask, { kind, from, until: last, train: none ? 'rest' : train });
}

interface Feeling { readonly areas: readonly CareArea[]; readonly side?: 'left' | 'right'; readonly hurts: boolean }
const sideIn = (text: string) => /\bleft\b/.test(text) === /\bright\b/.test(text) ? undefined : /\bleft\b/.test(text) ? 'left' as const : 'right' as const;
/** What a message says about each joint, part by part: "my left knee is better but my right one hurts". Questions say nothing. */
function feelingsIn(text: string): readonly Feeling[] {
  const found: Feeling[] = []; let waiting = { areas: [] as readonly CareArea[], text: '' }, before: readonly CareArea[] = [];
  for (const part of text.split(/(?<=[.;!?,])\s+|\b(?:but|while|although|though|however)\b|\band (?=(?:now )?(?:my|the)\b)/).map(item => item.trim()).filter(Boolean)) {
    const asked = QUESTION.test(part) && !/^(is|are) (sore|hurting)\b/.test(part), named = areasIn(part), areas: readonly CareArea[] = named.length ? named : /\b(one|other|it|left|right)\b/.test(part) ? before : [];
    if (named.length) before = named;
    if (asked) { waiting = { areas: [], text: '' }; continue; }
    const well = !NOT_BETTER.test(part) && (BETTER.test(part) || NO_PAIN.test(part)), bad = !well && (NOT_BETTER.test(part) || PAIN.test(part));
    // "My knees and my hips hurt": the first part has no verdict of its own yet.
    if (!well && !bad) { if (named.length) waiting = { areas: [...waiting.areas, ...named], text: part }; continue; }
    const side = sideIn(part);
    if (waiting.areas.length) found.push({ areas: waiting.areas, ...(sideIn(waiting.text) ? { side: sideIn(waiting.text) } : {}), hurts: bad });
    if (areas.length) found.push({ areas, ...(side ? { side } : {}), hurts: bad });
    waiting = { areas: [], text: '' };
  }
  return found;
}
/** Closes what is better, marks what hurts, and says both. */
function howItFeels(ask: MitraAsk, feelings: readonly Feeling[]): MitraReply {
  const well = feelings.filter(item => !item.hurts), sore = feelings.filter(item => item.hurts), had = careAreas(ask.data.about?.injuries);
  const closing = openSpots(ask.memory.sore).filter(spot => well.some(({ areas, side }) => areas.includes(spot.area) && (!side || !spot.side || spot.side === side)));
  const hurting = sore.flatMap(({ areas, side }) => spotsFor(areas, side)), areas = [...new Set(well.flatMap(item => item.areas))].filter(area => had.includes(area) || closing.some(spot => spot.area === area));
  const better = areas.length ? markBetter(ask, areas.filter(area => !hurting.some(spot => spot.area === area)), closing) : null;
  if (!hurting.length) return better ?? { kind: 'answer', text: 'Good to hear. I had nothing marked there, so nothing changes.' };
  const memory = better?.change?.memory ?? ask.memory, data = { ...ask.data, about: { ...ask.data.about, injuries: better?.change?.injuries ?? ask.data.about?.injuries } };
  const marked = markSore({ ...ask, memory, data }, hurting);
  return better && areas.some(area => !hurting.some(spot => spot.area === area)) ? { ...marked, text: `${better.text} ${marked.text}` } : marked;
}

/** What Mitra's own rules make of a message; null when they do not understand it. */
export function mitraReply(ask: MitraAsk): MitraReply | null {
  const { data, now } = ask, text = plainText(ask.text), danger = dangerIn(text);
  if (danger) return { kind: 'careful', danger, text: DANGER_TEXT[danger] };
  if (!text) return null;
  const memory = current(ask.memory, data.history, now), known = { ...ask, memory }, question = QUESTION.test(text);
  const logged = [...new Set([...data.history].reverse().flatMap(workout => workout.exercises.map(item => item.name)))], lift = liftIn(text, logged), group = groupIn(text), days = weekdaysIn(text);

  if (/^(what|tell me what) (do|did|have) (you|i) (know|remember|told|tell|said)\b|^what do you know\b/.test(text)) return recall(known);
  const forget = /^(please )?forget (about )?(that |my |the )?(.+?)[.!]?$/.exec(text)?.[4];
  if (forget) {
    const note = [...memory.notes].reverse().find(item => { const said = plainText(item.text); return said.includes(forget) || (forget === 'that' || forget === 'it'); });
    if (note) return { kind: 'done', change: { memory: withoutNote(memory, note.id) }, text: say(ask, { calm: `Forgotten: “${note.text}”.`, friend: `Done, I’ve forgotten “${note.text}”.`, tough: `Gone: “${note.text}”.`, brief: 'Forgotten.' }) };
    return { kind: 'unsure', text: 'I couldn’t find that in what you’ve told me. Everything I remember is in Settings, under You and your plan, where you can take it out.' };
  }
  if (/^(please )?(remember|note)\b/.test(text) && !days.length && !PAIN.test(text)) return keepNote(known, ask.text.trim().replace(/^(please )?(remember|note)( that)?[:,]?\s*/i, ''));

  // Asked as a question, a request is still a request: "Can you move leg day to Friday?"
  const wanted = text.replace(/^(can|could|would|will) (you|we) (please )?/, '').replace(/^(please|let'?s|i want to|i'd like to|i need to) /, '');
  const moves = /^(move|shift|switch|reschedule|postpone|delay|put|change)\b/.test(wanted) || /^push (?!(day|workout|session)\b(?! (to|back|until)))/.test(wanted) || /^do .+\b(on|tomorrow|today|instead)\b/.test(wanted);
  const missed = /\b(missed|skipped|didn'?t do|couldn'?t do)\b/.test(text) && !question;
  if (moves || (missed && /\b(day|workout|session|legs?|push|pull|chest|back|arms?|shoulders?)\b/.test(text))) {
    const on = missed && !moves ? dateKey(now) : dateIn(wanted.replace(/^.*\bto\b/, '') || wanted, now) ?? dateIn(wanted, now), day = workoutIn(wanted.replace(/\bto\b.*$/, ''), known);
    const names = rotation(data, now).map(item => item.name);
    if (on && day) return moveDay(known, day, on);
    if (day) return { kind: 'unsure', text: `Which day should ${day} go on? For example, “Move ${day} to Friday”.` };
    if (on && names.length) return { kind: 'unsure', text: `I can’t find that workout. Yours are ${listWords(names)}.` };
    if (on) return { kind: 'unsure', text: 'There’s no workout to move yet. Do one, or choose a plan in Settings, under You and your plan.' };
  }
  const areas = areasIn(text);
  const life = lifeIn(text, known);
  if (life) return life;
  if (SITTING.test(text) && !/^i have an? desk job\b/.test(text) && !/\b(hurts?|hurting|pain|painful)\b/.test(text)) return { kind: 'answer', desk: true, note: 'General stretches, not treatment. Skip any that hurts.', text: say(ask, { calm: 'Your hips stay bent and your neck reaches forward when you sit. Two minutes of moving them the other way can feel good.', friend: 'Your hips and neck have had a long day. Want to do two minutes for them?', tough: 'Stand up. Two minutes for your hips and neck. Now.', brief: 'Two minutes. Hips and neck.' }) };
  const feelings = areas.length ? feelingsIn(text) : [];
  if (feelings.length && (feelings.some(({ hurts }) => !hurts) || NOT_BETTER.test(text))) return howItFeels(known, feelings);
  if (PAIN.test(text) && !/\b(not|too|so) bad\b|\bbad(ly)? (at|idea|form|sleep|night|day|week)\b|\bsleep\w* bad/.test(text)) {
    const sore = /\bsore\b/.test(text) && !/\b(knees?|hips?|elbows?|wrists?|lower back|joints?)\b/.test(text);
    if (sore && !question) return { ...easeToday(known, 'easier', 'you’re sore'), note: `Soreness for a few days after hard sets is normal. ${PAIN_NOTE}` };
    // Asking about a joint is not the same as saying that it hurts.
    if (areas.length && !feelings.length) return { kind: 'careful', text: `${PAIN_NOTE} If your ${areaWords(areas)} ${areas.length === 1 && !areaWords(areas).endsWith('s') ? 'hurts' : 'hurt'} now, tap Sore spot and I’ll work around ${areas.length === 1 && !areaWords(areas).endsWith('s') ? 'it' : 'them'}.` };
    if (feelings.length) return howItFeels(known, feelings);
    if (/\b(hurts?|hurting|pain|painful|aches?|aching|injur\w*|tweaked|strained|sprained)\b/.test(text)) return { kind: 'careful', text: `${PAIN_NOTE} I can work around ${areaWords(CARE_AREAS)}, if it’s one of those.` };
  }
  if (!question && (days.length || /\b(today|tomorrow)\b/.test(text))) {
    const free = /\b(again|free now|now free)\b/.test(text) || (/\bcan\b/.test(text) && !CANNOT.test(text));
    if (free && days.some(day => memory.daysOff.includes(day))) return keepFree(known, days.filter(day => memory.daysOff.includes(day)), false);
    if (CANNOT.test(text) && !free && !/\btime\b/.test(text) && /\b(train|lift|work ?out|gym|busy|off|free|away|make it|keep|no|nothing|on)\b/.test(text)) {
      const once = /\b(this|next|today|tomorrow)\b/.test(text) ? dateIn(text, now) : undefined;
      return once ? dateFree(known, once) : keepFree(known, days, true);
    }
  }
  if (lift && !question) {
    if (/\b(suggest|bring back|allow|include|like)\b.*\b(again|back|now)\b|\bbring back\b/.test(text) && isAvoided(lift, data.training?.avoid)) return leaveOut(known, lift, false);
    if (/\b(don'?t (suggest|like|want|do|give|show|enjoy)|do not (suggest|like|want|do)|hate|no more|stop (suggesting|giving)|can'?t stand|leave out|remove|never)\b/.test(text)) return leaveOut(known, lift, true);
  }
  const hours = /\b(?:slept|sleep|got)\b.*?\b(\d+(?:\.\d+)?|two|three|four|five)\b ?(?:hours|hrs|h)\b/.exec(text)?.[1], few = hours !== undefined && (Number(hours) < 6 || Number.isNaN(Number(hours)));
  if (!question && (few || /\b(sle(pt|ep)\w* (really |so |very |too )?(bad|badly|poor|poorly|little|terribl\w*|awful\w*)|(bad|poor|terrible|awful|rough|no|little) (night|sleep)|(didn'?t|couldn'?t|barely) sle(ep|pt)|tired|exhausted|wiped|drained|hung ?over|no energy|low energy|worn out|stressed|something lighter|easier (day|workout|today)|lighter (day|workout|today)|make (it|today) (easier|lighter))\b/.test(text))) {
    const why = /\bsle(ep|pt)|night\b/.test(text) ? 'you slept badly' : /stress/.test(text) ? 'you’re stressed' : /tired|exhaust|wiped|drained|energy|worn/.test(text) ? 'you’re tired' : 'you asked for it';
    return easeToday(known, 'easier', why);
  }
  if (/\b((only|just) (have |got |have got )?\w+[- ]?\w* ?(min|mins|minutes)|short on time|(no|not much|little|less) time|in a (rush|hurry)|something shorter|shorter (day|workout|today)|quick(er)? (workout|session|one)|make (it|today) (shorter|quicker))\b/.test(text)) return easeToday(known, 'shorter', 'you’re short of time');
  if (/\bfuture (me|self|you|version of me)\b/.test(text) && (question || /^(meet|talk|show|ask|see|let me|i want to (meet|talk|see|ask))\b/.test(text))) return { kind: 'answer', future: true, text: say(ask, { calm: 'You can meet the future you and ask a few things. Every number comes from your own log.', friend: 'You two should talk. Every number comes from your own log.', tough: 'Go and meet the future you. The numbers are from your log.', brief: 'Meet the future you.' }) };
  const path = question ? undefined : pathIn(text);
  if (path) {
    const event = path === 'run' && /\b(marathon|race|5 ?k|10 ?k)\b/.test(text);
    return followPath(event ? { ...known, memory: withNote(memory, ask.text, ask.newId(), now) } : known, path, event ? { ...data.training, goal: 'event' } : undefined);
  }
  if (/\b(what (are|should be) my goals?|(show|set|see|give|make) (me )?(my |some |a )?(new )?goals?|goals? for (me|this|the year|december))\b|^(my )?goals?\??$/.test(text)) return { kind: 'answer', goals: true, text: say(ask, { calm: 'Your goals start easy this week and grow from there. They’re worked out from your log.', friend: 'Let’s look. They start easy this week and get bigger from there.', tough: 'Easy this week. Hard later. Look.', brief: 'Here they are.' }) };
  if (!question && /\b(goal|want to|wanna|trying to|training for|aim)\b/.test(text)) {
    const goal = GOALS.find(([word]) => word.test(text))?.[1];
    if (goal) return { kind: 'done', change: { training: { ...data.training, goal }, ...(goal === 'event' ? { memory: withNote(memory, ask.text, ask.newId(), now) } : {}) }, text: say(ask, { calm: `Your goal is now “${GOAL_NAMES[goal]}”. New workouts follow it.`, friend: `Love it. I’ve set your goal to “${GOAL_NAMES[goal]}”, and new workouts follow it.`, tough: `“${GOAL_NAMES[goal]}” it is. New workouts follow it.`, brief: `Goal: ${GOAL_NAMES[goal].toLowerCase()}.` }) };
  }

  if (/\b(instead of|alternatives?|replace|replacement|substitute|other than)\b/.test(text) && lift) return insteadOf(known, lift);
  if (/\b(improv\w*|progress\w*|getting (stronger|better|weaker)|stronger|plateau\w*|stall\w*|stuck|going up)\b/.test(text)) {
    if (lift) return progressAnswer(known, liftProgress(data.history, lift, now), nameInSentence(lift));
    const about = group ?? GROUPS.filter(item => muscleProgress(data.history, item, now).lift).sort((a, b) => muscleProgress(data.history, b, now).lift!.points.length - muscleProgress(data.history, a, now).lift!.points.length)[0];
    return progressAnswer(known, about && muscleProgress(data.history, about, now).lift, about ? `your main ${about} exercise` : 'the same exercise');
  }
  if (/\b(how heavy|(what|which|how much) weight|how much should i (lift|bench|squat|deadlift|press|start)|start(ing)? weight)\b/.test(text)) return heavyAnswer(known, lift ?? mitraNext(data, memory, now).draft(unitFor(data), ask.newId).exercises[0]?.name ?? 'Back squat');
  if (group && /\b(when|last|how (many|much)|how long)\b/.test(text) && /\b(last|train\w*|did|sets|since|hit|work\w*)\b/.test(text) && !/\bshould\b/.test(text)) return lastAnswer(known, group);
  if (/\bprotein\b/.test(text) && question && !/\b(powder|shake|bar|whey|brand)\b/.test(text)) return proteinAnswer(known);
  if (/\b(eat|food|meal|snack)\b/.test(text) && /\b(before|pre)\b/.test(text)) return { kind: 'answer', note: GENERAL, text: say(ask, { calm: 'A normal meal two or three hours before works well. Closer to training, keep it small and easy to digest, such as a banana or toast.', friend: 'Have a normal meal a couple of hours before. Short on time? A banana or some toast does the job.', tough: 'A real meal two or three hours before. Late? A banana. Then lift.', brief: 'A meal two or three hours before, or a banana.' }) };
  if (/\b(run|running|cardio|cycle|cycling|ride|swim\w*|walk)\b/.test(text) && question && /\b(today|too|also|same day|after|before|and lift)\b/.test(text)) {
    const next = mitraNext(data, memory, now), legs = next.groups.includes('legs');
    return { kind: 'answer', note: GENERAL, text: say(ask, { calm: `Yes, if you keep it easy. Lift first if strength matters most to you. Your fitness improves in either order. ${legs ? `${next.name} works your legs, so make it short.` : `${next.name} leaves your legs fresh for it.`}`, friend: `Go for it, just keep the pace easy. Lift first if strength is what you’re after. ${legs ? `${next.name} is hard on the legs, so make it a short one.` : `${next.name} won’t tire your legs.`}`, tough: `Yes, easy pace. Strength first? Then lift first. ${legs ? 'Keep the cardio short, your legs have work to do.' : 'Then go.'}`, brief: `Yes, easy${legs ? ' and short' : ''}. Lift first for strength.` }) };
  }
  if (/\b(how long|how much)\b.*\brest\b.*\b(between|sets?)\b|\brest (between|time)\b/.test(text)) return { kind: 'answer', note: GENERAL, text: say(ask, { calm: 'Two to three minutes after heavy sets, and one to two minutes after lighter ones.', friend: 'Give heavy sets two or three minutes. Lighter ones need one or two.', tough: 'Heavy: two to three minutes. Light: one to two. Then move.', brief: 'Heavy: 2 to 3 min. Light: 1 to 2 min.' }) };
  if (/\bwhat('?s| is| should| do| am)?\b.*\b(next|today|tomorrow|train|do|lift|workout)\b/.test(text) && text.split(' ').length <= 9 && !lift || /\b(should i (train|lift|work ?out|rest)|ready to (train|lift))\b/.test(text) && !lift) return nextAnswer(known);
  if (!question && /^(i|i'm|im|i've|my|we|we're)\b/.test(text)) return keepNote(known, ask.text);
  return null;
}
/** Said when neither the rules nor an AI has an answer. */
export const notSure = (data: WorkoutData): MitraReply => ({ kind: 'unsure', text: say({ data }, { calm: 'I’m not sure, and I’d rather say so than guess.', friend: 'Honestly, I don’t know that one, and I don’t want to guess.', tough: 'I don’t know. I won’t guess.', brief: 'I don’t know.' }), note: 'I can move a workout, keep a day free, go easy on a sore spot, or tell you how a lift is going.' });

/** Questions worth offering, each one the rules can answer from what is there. */
export function starters(data: WorkoutData, memory: MitraMemory, now: number): readonly string[] {
  const next = mitraNext(data, memory, now), best = GROUPS.map(group => muscleProgress(data.history, group, now).lift).filter((lift): lift is MainLift => !!lift && lift.points.length > 1).sort((a, b) => b.points.length - a.points.length)[0];
  return [...(best ? [`Is my ${nameInSentence(best.name)} improving?`] : ['How heavy should I start?']), ...(next.why === 'first' ? ['What should I do today?'] : [`Move ${next.name} to tomorrow`]), ...(trainedToday(data.history, now) ? ['How much protein do I need?'] : ['I slept badly']), 'Can I run today too?'];
}
