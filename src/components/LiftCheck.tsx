import type { Lift, LiftFindings, LiftNotCountedReason, LiftTakeaway } from '@/core/liftFindings';
import { LeftOut, REP_BUTTON, TestNotice } from './FormCheck';

/** What stopped the count, then what to change when filming. */
const REASONS: Record<LiftNotCountedReason, string | Record<Lift, string>> = {
  'body-hidden': {
    deadlift: 'Your shoulders, hips and knees weren\u2019t visible for enough of the video. Film from the side with your whole body in frame.',
    'bench-press': 'The arm nearest the camera wasn\u2019t visible for enough of the video. Film from the side. If the plates cover your arm, move the camera a little toward your feet.',
  },
  // Nobody should bench without their spotter for the sake of a video.
  'not-lying': 'The app was following someone who isn\u2019t lying down. A spotter standing over the bench is easier to see than you are. Keep your spotter. A camera level with the bench, on the side where they aren\u2019t in the way, can help.',
  'not-standing': 'The app didn\u2019t see you go from bent over to standing tall with your arms hanging. If this isn\u2019t a deadlift, choose another exercise.',
  'tracking-gap': 'You were lost for part of the video. Even light and a clear view from the side can help.',
  'no-full-reps': {
    deadlift: 'No clear deadlifts from the floor to standing were found. A view from the side works best.',
    'bench-press': 'No clear presses from your chest to straight arms were found. A view from the side works best.',
  },
  'bar-unknown': 'You stood up once, and the video ends before the weight goes back down. The camera can\u2019t tell if it was in your hands. Keep filming until it\u2019s on the floor.',
  'unclear-reps': 'Some reps couldn\u2019t be told apart clearly. They were much smaller than the rest, very close together, or hard to follow.',
  'signals-disagree': {
    deadlift: 'Your shoulders, hands and hips gave different answers, so any number would be a guess. A steady view from the side can help.',
    'bench-press': 'Your hand and elbow gave different answers, so any number would be a guess. Someone else or the plates may have been in the way. If it was the plates, move the camera a little toward your feet.',
  },
  'invalid-pose': 'The body tracking for this video can\u2019t be used.',
};
const reasonFor = (lift: Lift, reason: LiftNotCountedReason) => { const text = REASONS[reason]; return typeof text === 'string' ? text : text[lift]; };
const WORDS: Record<Lift, { label: string; climb: string; how: string; unseen: string }> = {
  deadlift: { label: 'Your deadlift', climb: 'pull', how: 'The figure copies how high your hands are and when. Its back, hips and feet are not copied from you. A rep counts when you stand up and the weight goes back down. Standing up without the weight between reps counts too, because it looks the same.',
    unseen: 'One camera can\u2019t see the weight, your grip or the shape of your back, so the app says nothing about them.' },
  'bench-press': { label: 'Your bench press', climb: 'press', how: 'The figure copies how high your hands are and when. Its elbows, back and feet are not copied from you. A rep counts when your hands come down and go back up. One that barely comes down can be missed.',
    unseen: 'One camera can\u2019t see if the bar touched your chest, or what the arm behind it does, so the app says nothing about them.' },
};
const seconds = (value: number) => `${value.toFixed(1)} s`;
function headline(reps: number, [first, ...rest]: readonly LiftTakeaway[]): string {
  if (!first) return `${reps} ${reps === 1 ? 'rep' : 'reps'}`;
  if (first.kind === 'slower') return `Rep ${first.rep} was slower`;
  const all = [first, ...rest].map(t => t.rep);
  return all.length === 1 ? `Rep ${all[0]} stopped lower` : `Reps ${all.slice(0, -1).join(', ')} and ${all[all.length - 1]} stopped lower`;
}

interface LiftCheckProps { findings: LiftFindings; time: number; onSeek: (time: number) => void }

/** What stood out in a set of deadlifts or bench presses, or why it could not be read. */
export function LiftCheck({ findings, time, onSeek }: LiftCheckProps) {
  const { lift } = findings, words = WORDS[lift];
  if (findings.status === 'not-counted') return <section aria-label={words.label} className="border-t border-white/10 px-4 py-4">
    <h3 className="text-sm font-semibold text-white">Couldn&rsquo;t replay this one</h3>
    <p className="mt-1 text-sm text-slate-300">{reasonFor(lift, findings.reason)}</p>
  </section>;
  const { reps, takeaways, movementLeftOut, stoodUpAgain } = findings, [first] = takeaways;
  const now = reps.findIndex(rep => time >= rep.start && time < rep.end), marked = new Map(takeaways.map(t => [t.rep, t.kind === 'slower' ? 'slower' : 'lower']));
  return <section aria-label={words.label} className="border-t border-white/10">
    <div className="px-4 pt-4">
      <h3 className="figure text-2xl text-white">{headline(reps.length, takeaways)}</h3>
      {first?.kind === 'slower' && <p className="mt-1 text-sm text-slate-300">The middle of the {words.climb} took {seconds(first.seconds)}. Your other reps in this set of {reps.length} took about {seconds(first.usual)}.</p>}
      {first?.kind === 'short' && <p className="mt-1 text-sm text-slate-300">{lift === 'deadlift' ? 'You didn\u2019t come up as tall as in' : 'Your arm stayed more bent at the top than in'} your other reps in this set of {reps.length}.</p>}
    </div>
    <div className="px-4 pb-4">
      <div role="group" aria-label="Go to a rep" className="mt-3 flex flex-wrap gap-2">
        {reps.map((rep, i) => <button key={rep.start} type="button" className={REP_BUTTON} aria-current={i === now || undefined}
          aria-label={`${i + 1}, go to rep ${i + 1}${marked.has(i + 1) ? `, ${marked.get(i + 1)}` : ''}`} onClick={() => onSeek(rep.bottom)}>
          {i + 1}{marked.has(i + 1) && <span aria-hidden="true"> {marked.get(i + 1)}</span>}
        </button>)}
      </div>
      {stoodUpAgain && <p className="mt-3 text-sm text-slate-300">You stood up once more at the end. The camera can&rsquo;t tell if the weight was in your hands. If it was, that makes {reps.length + 1}.</p>}
      {movementLeftOut && <LeftOut />}
      <TestNotice />
      <details className="mt-1 text-sm text-slate-300">
        <summary className="flex min-h-11 cursor-pointer items-center">How this works</summary>
        <p>{words.how}</p>
        <p className="mt-2">{words.unseen}</p>
        <p className="mt-2">Only a rep that took much longer, or clearly stopped short, is named. Slower or lower is not a verdict on your form.</p>
      </details>
    </div>
  </section>;
}
