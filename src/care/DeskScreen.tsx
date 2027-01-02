import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeftIcon } from '@radix-ui/react-icons';
import type { BodyScene } from '@/lift/bodyScene';
import { BodySlot } from '@/lift/LiftBody';
import { careAreas } from '@/core/trainingPlan';
import type { BodyMark } from '@/body3d/stage';
import type { WorkoutData } from '@/types/workout';
import '@/lift/lift.css';
import './care.css';

const MOVE = 30;
const glow = (...joints: string[]): readonly BodyMark[] => [{ key: 'tight', joints, on: true, glow: true }];
const TIGHT: BodyScene = { frame: 'all', lights: [], marks: glow('Neck', 'Thigh_L', 'Thigh_R') };
interface Move { readonly name: string; readonly how: string; readonly standing?: string; readonly scene: BodyScene }
const hip = (side: 'left' | 'right'): Move => ({ name: `${side === 'left' ? 'Left' : 'Right'} hip`, scene: { frame: 'legs', lights: [], marks: glow(side === 'left' ? 'Thigh_L' : 'Thigh_R') },
  how: `Kneel on your ${side} knee with the other foot in front. Tuck your hips under and ease forward until the front of your ${side} hip stretches.`,
  standing: `Step your ${side} foot far back, heel up. Tuck your hips under and bend the front knee a little until the front of your ${side} hip stretches.` });
const MOVES: readonly Move[] = [
  { name: 'Chin back', how: 'Sit or stand tall. Slide your chin straight back, hold for two seconds, and let go. Repeat slowly.', scene: { frame: 'chest', lights: [], marks: glow('Neck') } },
  { name: 'Ear to shoulder', how: 'Let one ear sink towards its shoulder, without lifting the shoulder. Change sides halfway.', scene: { frame: 'chest', lights: [], marks: glow('Neck') } },
  hip('left'), hip('right'),
];

/** Two minutes for the hips and the neck after a long time sitting: four moves of thirty seconds. Nothing is saved. */
export function DeskScreen({ data, onClose }: { data: WorkoutData; onClose: () => void }) {
  const [at, setAt] = useState(-1), [left, setLeft] = useState(MOVE), [running, setRunning] = useState(false), heading = useRef<HTMLHeadingElement>(null);
  const move = MOVES[at] as Move | undefined, done = at >= MOVES.length, standing = careAreas(data.about?.injuries).includes('Knees');
  const before = useRef(at);
  useLayoutEffect(() => { if (before.current !== at) heading.current?.focus(); before.current = at; }, [at]);
  const go = (next: number) => { setAt(next); setLeft(MOVE); setRunning(next < MOVES.length); };
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => { if (left > 1) setLeft(left - 1); else { setAt(at + 1); setLeft(MOVE); setRunning(at + 1 < MOVES.length); } }, 1000);
    // Nobody stretches with the phone asleep, so the time waits.
    const hide = () => { if (document.hidden) setRunning(false); };
    document.addEventListener('visibilitychange', hide);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', hide); };
  }, [running, left, at]);
  return <div className="lift-screen" data-screen="desk">
    <div className="lift-bar"><button type="button" data-app-back className="lift-icon lift-back" aria-label="Back to Home" onClick={onClose}><ChevronLeftIcon aria-hidden="true" width="26" height="26" /></button>
      {move && <span className="lift-dim">{at + 1} of {MOVES.length}</span>}</div>
    <BodySlot scene={move?.scene ?? (done ? { frame: 'all', lights: [] } : TIGHT)} />
    <div className="lift-foot">
      {move ? <>
        <div className="care-move"><h1 ref={heading} tabIndex={-1}>{move.name}</h1><b role="timer" aria-label={`${left} seconds left`}>{left}</b></div>
        <p className="care-how">{standing ? move.standing ?? move.how : move.how}</p>
        <div className="lift-segments" aria-hidden="true">{MOVES.map(({ name }, i) => <i key={name} data-is={i < at ? 'done' : i === at ? 'now' : undefined} />)}</div>
        <div className="lift-pair-buttons"><button type="button" className="lift-go" onClick={() => setRunning(!running)}>{running ? 'Pause' : 'Carry on'}</button><button type="button" className="lift-second" onClick={() => go(at + 1)}>{at + 1 < MOVES.length ? 'Next' : 'Finish'}</button></div>
      </> : done ? <>
        <h1 ref={heading} tabIndex={-1}>That’s the two minutes</h1>
        <p className="care-note">Getting up now and then through the day is worth doing too.</p>
        <button type="button" className="lift-go" onClick={onClose}>Done</button>
      </> : <>
        <h1 ref={heading} tabIndex={-1}>Two minutes after sitting</h1>
        <p className="care-note">Four easy stretches for your hips and neck. Skip any that hurts.</p>
        <button type="button" className="lift-go" onClick={() => go(0)}>Start</button>
      </>}
    </div>
  </div>;
}
