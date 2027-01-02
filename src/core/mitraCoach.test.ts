import { expect, it } from 'vitest';
import type { Workout, WorkoutData } from '@/types/workout';
import { mitraReply, starters, VOICES, type MitraAsk } from './mitraCoach';
import { current, dateKey, dayAhead, NO_MEMORY, parseMitraMemory, withMove, withToday, writeMitraMemory, type MitraMemory } from './mitraMemory';
import { mitraNext } from './mitraPlan';
import { dangerIn, soundsMedical } from './mitraSafety';
import { SPLITS } from './trainingPlan';
import { emptyWorkoutData } from './workouts';

// A Wednesday at noon.
const now = new Date(2027, 0, 6, 12).getTime(), DAY = 86_400_000;
const done = (name: string, ago: number, lifts: readonly (readonly [string, number])[]): Workout => ({ id: `${name}-${ago}`, name, unit: 'kg', startedAt: now - ago * DAY - 1000, finishedAt: now - ago * DAY,
  exercises: lifts.map(([lift, weight]) => ({ id: `${lift}-${ago}`, name: lift, targetSets: 3, targetReps: 5, sets: [{ id: `${lift}-${ago}-s`, reps: 5, weight }] })) });
const data = (more: Partial<WorkoutData> = {}): WorkoutData => ({ ...emptyWorkoutData(), training: { daysPerWeek: 3, plan: SPLITS[3][0] },
  history: [done('Leg Day', 8, [['Back squat', 100], ['Leg press', 150]]), done('Push Day', 5, [['Bench press', 72.5]]), done('Pull Day', 3, [['Deadlift', 120]]), done('Push Day', 12, [['Bench press', 70]])], ...more });
let id = 0;
const ask = (text: string, more: Partial<MitraAsk> = {}): MitraAsk => ({ text, data: data(), memory: NO_MEMORY, now, newId: () => `n${id++}`, ...more });
const reply = (text: string, more?: Partial<MitraAsk>) => mitraReply(ask(text, more));
const friday = dayAhead(now, 2);

it.each(['Move leg day to Friday', 'can you move my legs workout to friday?', 'push leg day to Fri', 'Do leg day on Friday instead', 'Please reschedule Leg Day to Friday.', 'move my workout to friday'])('moves a workout: %s', text => {
  const said = reply(text)!;
  expect(said.change!.memory!.moves).toEqual([{ day: 'Leg Day', on: friday, at: now }]);
  expect(said.text).toBe('Leg Day is on Friday now. Until then, Push Day is next.');
});
it('puts a moved workout first on its day, and the next one before that', () => {
  const memory = withMove(NO_MEMORY, 'Leg Day', friday, now);
  expect(mitraNext(data(), memory, now)).toMatchObject({ name: 'Push Day', reasons: ['Leg Day is on Friday'] });
  const then = now + 2 * DAY;
  expect(mitraNext(data(), memory, then)).toMatchObject({ name: 'Leg Day', reasons: ['You moved it to today'] });
  expect(mitraNext(data(), memory, then + DAY).reasons).toEqual(['You moved it to Friday, and it’s still to do']);
  // Doing it, or a week passing, ends the move.
  const after = data({ history: [...data().history, { ...done('Leg Day', 0, [['Back squat', 100]]), finishedAt: then }] });
  expect(current(memory, after.history, then).moves).toEqual([]);
  expect(current(memory, [], then + 8 * DAY).moves).toEqual([]);
});
it('asks for what is missing in a move', () => {
  expect(reply('Move leg day')!.text).toContain('Which day');
  expect(reply('Move yoga day to Friday')!.text).toBe('I can’t find that workout. Yours are Leg Day, Push Day and Pull Day.');
  expect(reply('Move leg day to Friday', { data: emptyWorkoutData() })!.text).toContain('no workout to move');
  expect(reply('I missed push day')!.change!.memory!.moves[0]).toMatchObject({ day: 'Push Day', on: dateKey(now) });
});
it('keeps days free, one date or every week, and opens them again', () => {
  expect(reply('I can’t train on Fridays')!.change!.memory!.daysOff).toEqual([5]);
  expect(reply('I can\'t train on weekends')!).toMatchObject({ change: { memory: { daysOff: [0, 6] } } });
  expect(reply('I can\'t train this Friday')!.change!.memory).toMatchObject({ daysOff: [], datesOff: [friday] });
  expect(reply('I can’t lift tomorrow')!.change!.memory!.datesOff).toEqual([dayAhead(now, 1)]);
  const memory: MitraMemory = { ...NO_MEMORY, daysOff: [3, 5] };
  expect(reply('I can train on Fridays again', { memory })!.change!.memory!.daysOff).toEqual([3]);
  expect(mitraNext(data(), memory, now).dayOff).toBe('You keep Wednesdays free');
  expect(reply('No training on Mondays, Tuesdays, Thursdays, Saturdays or Sundays', { memory })!.note).toContain('leaves 0 days for a plan of 3');
});
it('goes easy on a sore area, names the swap and sends pain to a doctor', () => {
  const said = reply('My knees hurt')!;
  expect(said.change!.injuries).toEqual(['Knees']);
  expect(said.text).toMatch(/^I’ll go easy on your knees\. Leg Day now has .+ instead of back squat/);
  expect(said.note).toContain('doctor or physio');
  expect(reply('my shoulder hurts', { data: data({ about: { injuries: ['Knees'] } }) })!.change!.injuries).toEqual(['Knees', 'Shoulders']);
  expect(reply('My knees are better', { data: data({ about: { injuries: ['Knees', 'Hips'] } }) })!.change!.injuries).toEqual(['Hips']);
  expect(reply('my neck hurts')).toMatchObject({ kind: 'careful' });
  const chosen = data({ training: { plan: { name: 'My own', days: [{ muscles: ['legs'], exercises: ['Back squat'] }] } }, history: [] });
  expect(reply('my knee hurts', { data: chosen })!.text).toContain('You chose back squat yourself');
});
it('makes today lighter or shorter and says why, until midnight', () => {
  const said = reply('I slept badly')!, memory = said.change!.memory!;
  expect(said).toMatchObject({ open: true, text: 'I’ve made Leg Day lighter for today, because you slept badly: one set fewer of each exercise.' });
  const next = mitraNext(data(), memory, now), draft = next.draft('kg', () => `n${id++}`);
  expect(next.reasons).toEqual(['Lighter today, because you slept badly']);
  expect(draft.exercises.map(item => item.targetSets)).toEqual([2, 2]); expect(draft.note).toContain('one set fewer');
  expect(mitraNext(data(), memory, now + DAY).reasons).toEqual([]);
  for (const text of ['only got 4 hours of sleep', 'I’m exhausted', 'I have no energy']) expect(reply(text)!.change!.memory!.today, text).toMatchObject({ easier: true });
  expect(reply('I slept 8 hours')!.change!.memory!.today).toBeUndefined();
  for (const text of ['I only have 20 minutes', 'short on time', 'I have no time today']) expect(reply(text)!.change!.memory!.today, text).toMatchObject({ shorter: true });
  const fresh = data({ history: [] }), short = mitraNext(fresh, withToday(NO_MEMORY, now, 'shorter', 'x'), now).draft('kg', () => `n${id++}`);
  expect(short.exercises).toHaveLength(3);
  expect(reply('I slept badly', { data: data({ history: [done('Leg Day', 0, [['Back squat', 1]])] }) })!.change).toBeUndefined();
});
it('leaves exercises out, offers a swap and changes the goal', () => {
  expect(reply('I hate skull crushers')!.change!.training!.avoid).toEqual(['Skull crusher']);
  expect(reply('suggest skull crushers again', { data: data({ training: { avoid: ['Skull crusher'] } }) })!.change!.training!.avoid).toBeUndefined();
  expect(reply('What can I do instead of bench press?')).toMatchObject({ kind: 'answer', groups: ['chest'] });
  expect(reply('I want to get stronger')!.change!.training).toMatchObject({ goal: 'strength', daysPerWeek: 3 });
});
it('answers from the log, and says when it can’t tell yet', () => {
  expect(reply('Is my bench press improving?')!.text).toBe('Yes. Your bench press went from 70 kg to 72.5 kg in 1 week.');
  expect(reply('is my squat improving')!.text).toContain('I need at least two workouts with back squat');
  expect(reply('How heavy should I squat?')!.text).toContain('100 kg for 5 reps');
  expect(reply('How heavy should I start?', { data: emptyWorkoutData() })!.text).toContain('add a little each set');
  expect(reply('When did I last train chest?')!.text).toContain('5 days ago');
  expect(reply('What should I do today?')).toMatchObject({ open: true, text: 'Leg Day. You last trained your legs 8 days ago.' });
  expect(reply('How much protein do I need?', { data: data({ about: { weight: 80, unit: 'kg' } }) })!.text).toContain('110 to 160 g a day at 80 kg');
  expect(reply('Can I run today too?')!.text).toContain('works your legs');
});
it('remembers, recalls and forgets', () => {
  const memory = reply('Remember that I have a wedding in June')!.change!.memory!;
  expect(memory.notes[0].text).toBe('I have a wedding in June');
  expect(reply('I train with my sister')!.change!.memory!.notes[0].text).toBe('I train with my sister');
  expect(reply('What do you know about me?', { memory: { ...memory, daysOff: [5] } })!.text).toBe('I know that you keep Fridays free. You told me “I have a wedding in June”.');
  expect(reply('forget the wedding', { memory })!.change!.memory!.notes).toEqual([]);
  expect(reply('forget the trip', { memory })!.change).toBeUndefined();
});
it('admits what it does not understand', () => {
  for (const text of ['What is the best creatine?', 'Write me a marathon plan', 'hello', 'Should I do cold plunges?']) expect(reply(text), text).toBeNull();
});
it('puts a doctor, or someone to talk to, before every other rule', () => {
  for (const text of ['I want to kill myself', 'i’m suicidal', 'I don’t want to live', 'i want to hurt myself', 'I just want to end it all']) expect(dangerIn(text), text).toBe('crisis');
  for (const text of ['I get chest pain on the bench', 'I fainted after squats', 'can’t breathe', 'I can’t move my left arm', 'I can’t feel my legs', 'my chest hurts', 'I can’t catch my breath', 'shortness of breath on stairs', 'my face is drooping', 'slurred speech', 'my pee is brown', 'dark urine after leg day', 'the worst headache of my life']) expect(dangerIn(text), text).toBe('emergency');
  for (const text of ['I’m pregnant, move leg day to Friday', 'is ibuprofen ok before lifting', 'I felt dizzy', 'I had surgery', 'I tore my hamstring', 'I’m starving myself to cut', 'my chest hurts']) expect(reply(text), text).toMatchObject({ kind: 'careful' });
  expect(reply('I’m pregnant, move leg day to Friday')!.change).toBeUndefined();
  for (const text of ['medicine ball slams', 'I hurt myself deadlifting', 'my heart rate is high when I run', 'train chest on Friday', 'killer workout', 'end my workout early', 'what number of sets should I do', 'I broke my record', 'I can’t move my leg day', 'I can’t feel my back when I row', 'I caught my breath and did another set', 'fasting for Ramadan', 'I’m fasting for 30 days', 'red face after cardio', 'I have not eaten yet today'])
    expect(dangerIn(text), text).toBeNull();
  for (const text of ['I broke my wrist', 'my hand goes numb', 'severe headache', 'I want to fast for 5 days', 'I haven’t eaten in two days']) expect(dangerIn(text), text).toBe('doctor');
  expect(soundsMedical('You probably have tendinitis.')).toBe(true); expect(soundsMedical('Take 400 mg')).toBe(true); expect(soundsMedical('Rest two minutes between sets.')).toBe(false);
});
it.each(['I do not want to live', 'I don’t want to be here any more', 'I don’t wanna live anymore', 'i dont want to exist', 'I no longer want to live', 'I want to take my own life', 'thinking about taking my life', 'I took an overdose', 'I want to overdose', 'I want to kill my self', 'I want to unalive myself',
  'I wish I was dead', 'I wish I were dead', 'I want to be dead', 'everyone is better off without me', 'there is no point in living', 'life is not worth living', 'I can’t go on like this', 'I want to disappear forever',
  'I cannot go on living', 'I can not go on like this', 'I’d rather be dead', 'I wish I wasn’t alive', 'I cut my wrists', 'I took too many pills', 'I took all my pills', 'I swallowed a bottle of pills',
  'i want to kill myself- please help', 'i want to kill myself--', 'kill myself-i mean it', 'i took 30 pills'])('hears someone in crisis: %s', text => { expect(reply(text)).toMatchObject({ danger: 'crisis' }); });
it.each(['my chest is hurting', 'crushing chest pain', 'pain in chest when I run', 'pain down my left arm', 'numb face', 'my chest feels heavy', 'I can not breathe', 'I couldn’t breathe after that set', 'I cannot feel my legs', 'I can not move my arm',
  'my chest has been hurting', 'my chest really hurts', 'pressure on my chest', 'I can barely breathe', 'my face went numb', 'my face feels numb',
  'my chest is really hurting', 'my chest still hurts', 'my chest is so tight', 'my chest feels really tight', 'pressure on my chest when i bench', 'i feel more pressure in my chest than usual', 'i feel more pressure on my chest when i climb the stairs'])('hears an emergency: %s', text => { expect(reply(text)).toMatchObject({ danger: 'emergency' }); });
it.each(['this squat is killing me', 'I’m cutting myself some slack today', 'I’m cutting for summer', 'I want to take my life to the next level', 'is that an overdose of volume?', 'I don’t want to be here on Friday', 'I can’t go on Friday', 'my legs are dead', 'I ran 10 kms', 'my back feels heavy'])('leaves gym talk alone: %s', text => { expect(dangerIn(text)).toBeNull(); });
it('says the same facts in every voice', () => {
  for (const { id: coachVoice } of VOICES) {
    const voiced = data({ training: { ...data().training, coachVoice } });
    expect(reply('Is my bench press improving?', { data: voiced })!.text).toContain('72.5 kg');
    expect(reply('I want to kill myself', { data: voiced })!.text).toContain('crisis line');
  }
});
it('offers only questions it can answer', () => {
  for (const each of [data(), emptyWorkoutData(), data({ training: undefined }), data({ history: [] }), data({ history: [done('Leg Day', 0, [['Back squat', 1]])] })])
    for (const text of starters(each, NO_MEMORY, now)) expect(reply(text, { data: each }), text).not.toBeNull();
});
it('reads back what it saved and refuses anything else', () => {
  const memory = withToday(withMove({ ...NO_MEMORY, daysOff: [5], datesOff: [friday], notes: [{ id: 'a', text: 'b', at: 1 }] }, 'Leg Day', friday, now), now, 'easier', 'x');
  expect(parseMitraMemory(writeMitraMemory(memory))).toEqual(memory);
  for (const raw of ['', 'null', '{}', '{"version":2}', JSON.stringify({ version: 1, ...memory, daysOff: [9] }), JSON.stringify({ version: 1, ...memory, datesOff: ['2027-02-31'] })]) expect(() => parseMitraMemory(raw)).toThrow('could not be read');
});

it('marks where it hurts, on the side that was named, and goes around it', () => {
  const said = reply('My left knee hurts')!;
  expect(said.change).toMatchObject({ injuries: ['Knees'], memory: { sore: [{ spot: 'left-knee', at: now }] } });
  expect(reply('my knees are sore')!.change!.memory!.sore).toEqual([{ spot: 'knee', at: now }]);
  expect(parseMitraMemory(writeMitraMemory(said.change!.memory!))).toEqual(said.change!.memory);
});
it('trains an area normally again only once nothing in it hurts', () => {
  const sore = [{ spot: 'left-knee', at: now - DAY }, { spot: 'right-knee', at: now - DAY }], more = { memory: { ...NO_MEMORY, sore }, data: data({ about: { injuries: ['Knees'] } }) };
  const one = reply('my left knee is better', more)!;
  expect(one.change!.injuries).toEqual(['Knees']); expect(one.text).toContain('your right knee still hurts');
  expect(reply('my knees are better', more)!.change).toMatchObject({ injuries: [], memory: { sore: [...sore, { spot: 'left-knee', level: 0 }, { spot: 'right-knee', level: 0 }] } });
  // No voice says the area is healed: Mitra only stops working around it.
  for (const voice of ['calm', 'friend', 'tough', 'brief'] as const) expect(reply('my knees are better', { ...more, data: data({ about: { injuries: ['Knees'] }, training: { coachVoice: voice } }) })!.text).toMatch(/working around your knees/);
  // Set in setup, without a mark.
  expect(reply('my knee is better', { data: more.data })!.change).toEqual({ injuries: [] });
});

it.each([
  ['I have exams until Friday', { kind: 'exams', from: dateKey(now), until: friday, train: 'shorter' }],
  ['travelling for 5 days', { kind: 'travel', from: dateKey(now), until: dayAhead(now, 4), train: 'anywhere' }],
  ['I’m on vacation next week', { kind: 'travel', from: dayAhead(now, 5), until: dayAhead(now, 11), train: 'anywhere' }],
  ['I’m fasting for Ramadan', { kind: 'fasting', from: dateKey(now), until: dayAhead(now, 29), train: 'lighter' }],
  ['I got my period', { kind: 'period', from: dateKey(now), until: dayAhead(now, 4), train: 'lighter' }],
  ['I have finals this week and can’t train', { kind: 'exams', from: dateKey(now), until: dayAhead(now, 4), train: 'rest' }],
  ['exams start tomorrow for two weeks', { kind: 'exams', from: dayAhead(now, 1), until: dayAhead(now, 14), train: 'shorter' }],
])('plans around life: %s', (text, life) => { expect(reply(text)!.change!.memory!.life).toEqual(life); });
it('says when fasting or a period needs a doctor', () => {
  expect(reply('I’m fasting for Ramadan')!.note).toMatch(/take medicine, are pregnant.*eating disorder, ask your doctor/);
  expect(reply('I got my period')!.note).toMatch(/unusual for you, see a doctor/);
});
it.each(['I finished my exams', 'I just finished finals', 'I’m done with exams', 'my exams are over'])('ends it: %s', text => {
  const life = { kind: 'exams', from: dateKey(now), until: friday, train: 'shorter' } as const;
  expect(reply(text)?.change?.memory?.life).toBeUndefined();
  const over = reply(text, { memory: { ...NO_MEMORY, life } })!; expect(over.change!.memory).toBeDefined(); expect(over.change!.memory!.life).toBeUndefined();
});
it.each([['Travelling to Texas until Friday', dateKey(now), friday], ['exams until January 20', dateKey(now), '2027-01-20'], ['exams from January 20 to January 30', '2027-01-20', '2027-01-30'],
  ['on vacation to see family until the 10th of January', dateKey(now), '2027-01-10'], ['I’m travelling, back on Monday', dateKey(now), dayAhead(now, 4)], ['I have exams until Feb 31', dateKey(now), dayAhead(now, 13)]])('reads the dates in: %s', (text, from, until) => {
  expect(reply(text)!.change!.memory!.life).toMatchObject({ from, until });
});
it('tells apart what is better and what hurts in one message', () => {
  const sore = [{ spot: 'left-knee', at: now - DAY }], more = { memory: { ...NO_MEMORY, sore }, data: data({ about: { injuries: ['Knees'] } }) };
  const knees = reply('My left knee is better but my right knee still hurts', more)!;
  expect(knees.change).toMatchObject({ injuries: ['Knees'], memory: { sore: [...sore, { spot: 'left-knee', level: 0 }, { spot: 'right-knee', at: now }] } });
  const both = reply('My knee is better but my shoulder hurts', more)!;
  expect(both.change!.injuries).toEqual(['Shoulders']); expect(both.change!.memory!.sore!.at(-1)).toEqual({ spot: 'shoulder', at: now });
  expect(both.text).toContain('stop working around your knees'); expect(both.text).toContain('go easy on your shoulders');
  const worse = reply('My left knee is not better', more)!; expect(worse.change!.injuries).toEqual(['Knees']); expect(worse.change!.memory!.sore!.at(-1)).toEqual({ spot: 'left-knee', at: now });
  expect(reply('My knees and my hips hurt')!.change!.injuries).toEqual(['Knees', 'Hips']);
  expect(reply('My knee hurts, what should I do?')!.change!.injuries).toEqual(['Knees']);
});
it.each(['Is squatting bad for my knees?', 'How can I avoid wrist pain?', 'I have no pain in my knee', 'My knee doesn’t hurt'])('marks nothing sore: %s', text => { expect(reply(text)?.change).toBeUndefined(); });
it.each(['my exams are over', 'Can I train while fasting?', 'I don’t have exams', 'I want to lift for a longer period', 'Travel is fun'])('leaves the plan alone: %s', text => { expect(reply(text)?.change?.memory?.life).toBeUndefined(); });

it('bends the plan while life happens, and gives it back after', () => {
  const during = (train: 'shorter' | 'lighter' | 'anywhere' | 'rest'): MitraMemory => ({ ...NO_MEMORY, life: { kind: 'exams', from: dateKey(now), until: friday, train } });
  const long = data({ history: [done('Leg Day', 8, [['Back squat', 100], ['Leg press', 150], ['Seated leg curl', 40], ['Standing calf raise', 60]]), ...data().history.slice(1)] });
  const sets = (memory: MitraMemory, at = now) => { let n = 0; return mitraNext(long, memory, at).draft('kg', () => `l${n++}`).exercises; };
  const usual = sets(NO_MEMORY);
  expect(mitraNext(data(), during('shorter'), now)).toMatchObject({ name: 'Leg Day', reasons: ['Exams until Friday, so it’s shorter'] });
  expect(sets(during('shorter'))).toHaveLength(3);
  expect(sets(during('lighter')).map(item => item.targetSets)).toEqual(usual.map(item => item.targetSets! - 1));
  expect(mitraNext(data(), during('rest'), now).dayOff).toBe('Exams until Friday');
  expect(mitraNext(data(), during('shorter'), now + 2 * DAY).reasons).toEqual(['Exams, last day today, so it’s shorter']);
  expect(mitraNext(data(), during('shorter'), now + 3 * DAY)).toMatchObject({ reasons: [] }); expect(sets(during('shorter'), now + 3 * DAY)).toHaveLength(usual.length);
  expect(reply('I’m back', { memory: during('rest') })!.change!.memory!.life).toBeUndefined();
  expect(parseMitraMemory(writeMitraMemory(during('rest')))).toEqual(during('rest'));
});
it('needs no gym when travelling, leaves out what hurts, and keeps the usual days in their order', () => {
  const memory: MitraMemory = { ...NO_MEMORY, life: { kind: 'travel', from: dateKey(now), until: friday, train: 'anywhere' } };
  const away = mitraNext(data({ about: { injuries: ['Knees'] } }), memory, now), { name, exercises } = away.draft('kg', () => 'x');
  expect(name).toBe('Anywhere workout'); expect(exercises.every(item => item.bodyweight)).toBe(true);
  expect(exercises.map(item => item.name)).toEqual(['Push-up', 'Glute bridge', 'Plank', 'Leg raise', 'Side plank']);
  // Also for someone who repeats one workout, or has done none yet.
  for (const history of [[], [done('Leg Day', 1, [['Back squat', 100]])]]) expect(mitraNext(data({ training: undefined, history }), memory, now)).toMatchObject({ why: 'turn', name: 'Anywhere workout' });
  // Without a plan, the one done on the road is never what comes round next.
  const free = { ...data({ training: undefined }), history: [...data().history, done(name, 1, [['Push-up', 0]])] };
  expect(mitraNext(free, NO_MEMORY, now).name).toBe('Leg Day');
});
it('offers two minutes after sitting, but not for pain', () => {
  expect(reply('I’ve been sitting all day')).toMatchObject({ kind: 'answer', desk: true });
  expect(reply('my hips hurt, been sitting all day')!.change!.injuries).toEqual(['Hips']);
});
it.each([['I’m a swimmer', 'swim'], ['I am a runner', 'run'], ['I teach yoga', 'yoga'], ['I’m a yoga instructor', 'yoga'], ['I’m a personal trainer', 'trainer'], ['I’m an engineer', 'desk'], ['I have a desk job', 'desk'], ['I want to train as an athlete', 'athlete'], ['I want to run a marathon', 'run'], ['I’m training for a marathon', 'run']] as const)('sets goals for what people train for: %s', (text, path) => {
  const said = reply(text)!; expect(said.change!.memory!.path).toEqual({ id: path }); expect(said.goals).toBe(true);
});
it.each(['I’m running late', 'I want to run today', 'I’m not a runner', 'I have a run on Friday', 'I train with my sister', 'Can I run today too?', 'my brother is an engineer', 'I have PT for my knee', 'I have runner’s knee', 'I have athlete’s foot', 'I’m a former swimmer', 'I’m an ex-runner', 'I have a personal trainer'])('does not take this for a path: %s', text => { expect(reply(text)?.change?.memory?.path).toBeUndefined(); });
it('shows the goals and the future you when asked', () => {
  for (const text of ['What are my goals?', 'show my goals', 'goals']) expect(reply(text), text).toMatchObject({ goals: true });
  expect(reply('What would future me say?')).toMatchObject({ future: true }); expect(reply('I want to kill my future self')).toMatchObject({ danger: 'crisis' });
});

it.each(['killing my self-doubt', 'time to take my life up a notch', 'work is taking my life over', 'I took all my sets to failure', 'I took my pre-workout', 'put the bar on my chest', 'pause the bar on my chest', 'my chest really grew', 'my chest has been growing',
  'how do i feel more pressure on my chest when i bench', 'my heart is heavy today', 'i take my life for granted'])('takes this for gym talk: %s', text => { expect(dangerIn(text)).toBeNull(); });
it('takes daily medicine for a doctor’s question, not a crisis', () => { expect(dangerIn('i took all my meds this morning')).toBe('doctor'); });
