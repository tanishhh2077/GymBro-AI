import { useMemo } from 'react';
import type { PoseResult } from '@/types';
import type { Figure } from '@/body3d/figureFile';
import { squatTrace } from '@/core/formCheck';
import { findSquatReps, REP_FINDINGS_PARAMS, type NotCountedReason, type RepStandout } from '@/core/repFindings';
import { ReplayBody } from './ReplayBody';

/** What stopped the count, then what to change when filming. */
const REASONS: Record<NotCountedReason, string> = {
  'legs-hidden': 'Your hip, knee and ankle weren\u2019t visible for enough of the video. Film from the side with your whole body and feet in frame.',
  'legs-implausible': 'Your lower legs couldn\u2019t be followed. Film from the side with your feet in frame.',
  'tracking-gap': 'Your legs were lost for part of the video. Use even light and keep other people out of the way.',
  'signals-disagree': 'Your knees, hips and shoulders gave different answers, so any number would be a guess. A steady side view with your whole body in frame can help.',
  'unclear-reps': 'Some reps couldn\u2019t be told apart clearly. They were much shallower than the rest, didn\u2019t come all the way up, or were hard to follow.',
  'no-full-reps': 'No clear squats from standing to standing were found.',
  'invalid-pose': 'The body tracking for this video can\u2019t be used.',
};
const BUTTON = 'min-h-11 min-w-11 rounded-md border border-transparent bg-white/5 px-3 py-2 text-sm tabular-nums text-slate-200 hover:bg-white/10 aria-[current]:border-white/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

const list = (reps: readonly number[]) => reps.length === 1 ? `Rep ${reps[0]}` : `Reps ${reps.slice(0, -1).join(', ')} and ${reps[reps.length - 1]}`;
/** What stood out, in a few words. A set that could not be compared is never called even. */
function takeawayFor(reps: number, standouts: readonly RepStandout[] | null): string {
  if (!standouts) return reps < REP_FINDINGS_PARAMS.minRepsToCompare ? `${reps} ${reps === 1 ? 'rep' : 'reps'}` : `${reps} reps. Their depth couldn\u2019t be compared.`;
  const of = (direction: RepStandout['direction']) => standouts.filter(s => s.direction === direction).map(s => s.rep);
  const higher = of('shallower'), deeper = of('deeper'), was = (found: number[]) => found.length === 1 ? 'was' : 'were';
  if (higher.length && deeper.length) return `${list(higher)} ${was(higher)} higher. ${list(deeper)} ${was(deeper)} deeper.`;
  if (higher.length) return `${list(higher)} ${was(higher)} higher`;
  if (deeper.length) return `${list(deeper)} ${was(deeper)} deeper`;
  return 'No rep clearly stood out';
}

interface FormCheckProps { pose: PoseResult; figure: Figure; playing: boolean; time: number; getTime: () => number; onSeek: (time: number) => void; /** Count and takeaway: off in released builds until they pass a test agreed with the user (D-081). */ findingsOn?: boolean }

/** A squat set replayed on the 3D body, with what stood out. The video never depends on it. */
export function FormCheck({ pose, figure, playing, time, getTime, onSeek, findingsOn = import.meta.env.DEV }: FormCheckProps) {
  const findings = useMemo(() => findSquatReps(pose), [pose]);
  const trace = useMemo(() => findings.status === 'counted' ? squatTrace(pose, findings.reps) : null, [pose, findings]);
  if (findings.status === 'not-counted') return <section aria-label="Your squat" className="border-t border-white/10 px-4 py-4">
    <h3 className="text-sm font-semibold text-white">Couldn&rsquo;t replay this one</h3>
    <p className="mt-1 text-sm text-slate-300">{REASONS[findings.reason]}</p>
  </section>;
  const { reps, standouts, movementLeftOut } = findings;
  const now = reps.findIndex(rep => time >= rep.start && time < rep.end), marked = new Map(standouts?.map(s => [s.rep, s.direction]));
  return <section aria-label="Your squat" className="border-t border-white/10">
    {findingsOn && <div className="px-4 pt-4">
      <h3 className="figure text-2xl text-white">{takeawayFor(reps.length, standouts)}</h3>
      {standouts && <p className="mt-1 text-sm text-slate-300">{standouts.length ? `Compared with your other reps in this set of ${reps.length}.` : `${reps.length} reps, with no big difference in depth.`}</p>}
    </div>}
    {trace && <ReplayBody trace={trace} figure={figure} playing={playing} time={time} getTime={getTime} />}
    {findingsOn && <div className="px-4 pb-4">
      <div role="group" aria-label="Go to a rep" className="mt-3 flex flex-wrap gap-2">
        {reps.map((rep, i) => <button key={rep.start} type="button" className={BUTTON} aria-current={i === now || undefined}
          aria-label={`${i + 1}, go to rep ${i + 1}${marked.has(i + 1) ? marked.get(i + 1) === 'deeper' ? ', deeper' : ', higher' : ''}`} onClick={() => onSeek(rep.bottom)}>
          {i + 1}{marked.has(i + 1) && <span aria-hidden="true">{marked.get(i + 1) === 'deeper' ? ' deeper' : ' higher'}</span>}
        </button>)}
      </div>
      {movementLeftOut && <p className="mt-3 text-sm text-slate-300">Some movement before the first rep or after the last one isn&rsquo;t counted. If it was a rep, the total is too low.</p>}
      <details className="mt-2 text-sm text-slate-300">
        <summary className="flex min-h-11 cursor-pointer items-center">How this works</summary>
        <p>The figure copies how deep your hips went and when. Its back, arms and feet are not copied from you.</p>
        <p className="mt-2">Only a large difference in depth is named, very roughly 10 cm, and some are missed. Higher or deeper is not a verdict on your form.</p>
        <p className="mt-2">This is a test and can be wrong, so check it against the video.</p>
      </details>
    </div>}
    {!findingsOn && <p className="px-4 py-3 text-xs text-slate-400">The figure copies how deep your hips went and when. Its back, arms and feet are not copied from you.</p>}
  </section>;
}
