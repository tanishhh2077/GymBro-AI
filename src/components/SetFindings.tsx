import { useMemo } from 'react';
import type { PoseResult } from '@/types';
import { findSquatReps, type NotCountedReason, type RepStandout } from '@/core/repFindings';

interface SetFindingsProps { pose: PoseResult; onSeek: (time: number) => void }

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
const BUTTON = 'min-h-11 rounded-md bg-white/5 px-3 py-2 text-left text-xs tabular-nums text-slate-200 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

function describe(standouts: readonly RepStandout[], direction: RepStandout['direction']): string | null {
  const reps = standouts.filter(s => s.direction === direction).map(s => s.rep);
  if (!reps.length) return null;
  const names = reps.length === 1 ? `Rep ${reps[0]} was` : `Reps ${reps.slice(0, -1).join(', ')} and ${reps[reps.length - 1]} were`;
  return `${names} clearly ${direction} than your usual rep in this set.`;
}

/** Squat rep count and large depth differences, or a plain refusal. The replay never depends on it. */
export function SetFindings({ pose, onSeek }: SetFindingsProps) {
  const findings = useMemo(() => findSquatReps(pose), [pose]);
  return <section aria-label="Squat reps" className="border-t border-white/10 px-4 py-4">
    {findings.status === 'not-counted' ? <>
      <h3 className="text-sm font-semibold text-white">Couldn&rsquo;t count this one</h3>
      <p className="mt-1 text-sm text-slate-300">{REASONS[findings.reason]}</p>
    </> : <>
      <h3 className="figure text-2xl text-white">{findings.reps.length} {findings.reps.length === 1 ? 'rep' : 'reps'}</h3>
      {(['shallower', 'deeper'] as const).map(direction => {
        const text = describe(findings.standouts, direction);
        return text && <p key={direction} className="mt-1 text-sm text-slate-200">{text}</p>;
      })}
      {findings.cutOffAtClipEdge && <p className="mt-1 text-sm text-slate-300">A rep cut off at the start or end of the video isn&rsquo;t counted.</p>}
      <div role="group" aria-label="Go to a rep" className="mt-3 flex flex-wrap gap-2">
        {findings.reps.map((rep, i) => <button key={rep.start} type="button" className={BUTTON} onClick={() => onSeek(rep.bottom)}>
          Rep {i + 1} at {rep.bottom.toFixed(1)} s
        </button>)}
      </div>
    </>}
    <p className="mt-3 text-xs text-slate-400">Test feature, not in the released app. It can still be wrong, so check it against the video.</p>
  </section>;
}
