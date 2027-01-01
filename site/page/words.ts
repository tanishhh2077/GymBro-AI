import type { MuscleGroup } from '../../src/types/training';
import { APP_NAME, COACH_NAME } from '../../src/core/names';
import type { LiftName } from '../figure/files';

/** One made-up lift for each muscle, over nine weeks, in kilograms. */
export const SAMPLE_LIFTS: Readonly<Record<MuscleGroup, { lift: string; kg: readonly number[] }>> = {
  legs: { lift: 'Back squat', kg: [90, 90, 92.5, 92.5, 95, 95, 97.5, 100, 100] },
  chest: { lift: 'Bench press', kg: [65, 65, 67.5, 67.5, 67.5, 70, 70, 70, 72.5] },
  back: { lift: 'Bent-over row', kg: [57.5, 57.5, 60, 60, 60, 62.5, 62.5, 65, 65] },
  shoulders: { lift: 'Overhead press', kg: [37.5, 37.5, 37.5, 40, 40, 40, 40, 42.5, 42.5] },
  arms: { lift: 'Barbell curl', kg: [25, 25, 25, 27.5, 27.5, 27.5, 27.5, 30, 30] },
  core: { lift: 'Cable crunch', kg: [32.5, 35, 35, 35, 37.5, 37.5, 40, 40, 40] },
};

/** What the model is doing at this depth. It describes the drawing, and promises nothing about anyone's video. */
export const LIFT_WORDS: Readonly<Record<LiftName, { name: string; slide: string; joint: string; say: (depth: number, angle: number) => string }>> = {
  squat: {
    name: 'Squat', slide: 'Drag to squat deeper', joint: 'Knee',
    say: (_, angle) => angle > 155 ? 'Standing tall.' : angle > 120 ? 'On the way down, hips well above the knees.' : angle > 97 ? 'Close to the bottom.' : 'At the bottom, thighs about level with the floor.',
  },
  bench: {
    name: 'Bench press', slide: 'Drag to lower the bar', joint: 'Elbow',
    say: depth => depth < .06 ? 'Arms straight, bar over the shoulders.' : depth < .6 ? 'Lowering, forearms upright.' : depth < .95 ? 'Almost at the chest.' : 'Bar on the chest.',
  },
  deadlift: {
    name: 'Deadlift', slide: 'Drag to lift the bar', joint: 'Hip',
    say: depth => depth < .05 ? 'Bar over the middle of the feet.' : depth < .55 ? 'Legs push, back stays flat.' : depth < .96 ? 'Past the knees, hips coming forward.' : 'Standing tall.',
  },
};

export const TABS = [
  { name: 'Log a set', about: 'Last time’s weight and reps are already filled in. Tap Done and the rest timer starts.' },
  { name: 'Plan', about: 'Choose how many days you lift and how to split them. Tap a day to see what it trains.' },
  { name: COACH_NAME, about: `${COACH_NAME} is the coach we’re building into ${APP_NAME}. It isn’t ready yet, so these are examples.` },
] as const;

/** Example questions, with the muscles each answer is about. */
export const ASKS: readonly { ask: string; answer: string; groups: readonly MuscleGroup[] }[] = [
  { ask: 'What should I train today?', answer: 'Legs. You last trained them six days ago, and they’re next in your plan. Warm up first, then start with squats.', groups: ['legs'] },
  { ask: 'I slept badly', answer: 'Train if you feel up to it. Do fewer sets, and leave your heaviest lifts for another day.', groups: [] },
  { ask: 'My knee is sore', answer: 'Skip squats today and train your back. If it’s swollen, or still hurts in a few days, see a doctor or a physio.', groups: ['back'] },
  { ask: 'Can I move leg day?', answer: 'Yes. Do your upper body day today and legs on Friday. That still leaves a rest day between them.', groups: ['chest', 'back', 'shoulders', 'arms'] },
];

export type Topic = 'progress' | 'form' | 'gym';
export const MORE: Readonly<Record<Topic, { title: string; items: readonly (readonly [string, string])[] }>> = {
  progress: { title: 'How it counts', items: [
    ['One lift stands for each muscle', 'It’s the one you’ve done in the most workouts lately, so the line follows something you still train.'],
    ['Each point is one workout', 'It marks the heaviest set you logged. For exercises without added weight, it marks your most reps.'],
    ['Warm-ups don’t count', 'Mark a set as a warm-up and it stays out of the line.'],
  ] },
  form: { title: 'How to film it', items: [
    ['Set the phone to your side', 'About hip height for a squat or deadlift, and level with the bench for a press. Keep your whole body in view.'],
    ['Watch it back', `${APP_NAME} finds your joints in each frame and follows one angle: the knee, the elbow or the hip, depending on the lift.`],
    ['The video stays on your phone', 'It’s read there and never uploaded.'],
    ['What it can’t tell you', 'The angles are estimates from one camera. They don’t grade your lift.'],
  ] },
  gym: { title: 'In the gym', items: [
    ['Start any way you like', 'Follow your plan, repeat your last workout, or tap the muscles you want to train.'],
    ['Warm-ups, effort and supersets', 'They’re under More, out of the way until you need them.'],
    ['If you close the app', 'It opens again on the set you were doing.'],
    [COACH_NAME, `The coach comes later. The plan is for it to remember your training, change your week when you ask, and send medical questions to a doctor.`],
  ] },
};

export const QUESTIONS: readonly (readonly [string, string])[] = [
  ['Can I use it today?', `Not yet. ${APP_NAME} is still being built and tested, and there’s nothing to download.`],
  ['What works so far?', 'Logging workouts, planning your week, the rest timer, progress for each muscle, and watching a set back with your joints drawn on.'],
  ['What comes next?', `Heart rate and sleep from Apple Health, then ${COACH_NAME}, the coach. After that, a version for your computer with more room to look at your progress.`],
  ['What will it cost?', 'Nothing. It will be free.'],
  ['Where do my videos go?', 'Nowhere. They’re read on your phone and never uploaded. Your body measurements stay on your phone too.'],
  ['Is it for beginners?', 'It’s for anyone who lifts. If you don’t have a plan yet, it suggests one for the days you can train.'],
];
