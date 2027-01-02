import { useState } from 'react';
import { endLife, LIFE_USUAL, planLife, type MitraReply } from '@/core/mitraCoach';
import { dateKey, dateOf, dayAhead, LIFE_KINDS, LIFE_TRAINING, whenText, type LifeKind, type LifeTraining, type MitraMemory } from '@/core/mitraMemory';
import { LIFE_NAMES, lifeText } from '@/core/mitraPlan';
import { daysBetween } from '@/core/liftPlan';
import { LiftSheet, Stepper } from '@/lift/LiftSheet';
import type { WorkoutData } from '@/types/workout';
import './care.css';

const TRAINING: Readonly<Record<LifeTraining, readonly [name: string, note: string]>> = {
  shorter: ['Shorter', 'The first three exercises of each workout.'], lighter: ['Lighter', 'One set fewer of each exercise.'],
  anywhere: ['No gym', 'Workouts that need only some floor.'], rest: ['Rest', 'No workouts until it’s over.'],
};
const LONGEST = 90;

/** What is going on, until when, and how to train meanwhile. Mitra says the rest. */
export function LifeSheet({ data, memory, now, disabled, newId, onReply, onClose, onClosed }: {
  data: WorkoutData; memory: MitraMemory; now: number; disabled: boolean; newId: () => string; onReply: (title: string, reply: MitraReply) => void; onClose: () => void; onClosed: () => void;
}) {
  const going = memory.life && memory.life.until >= dateKey(now) ? memory.life : undefined;
  const [kind, setKind] = useState<LifeKind | undefined>(going?.kind), [train, setTrain] = useState<LifeTraining>(going?.train ?? 'shorter');
  const [days, setDays] = useState(() => going ? daysBetween(now, dateOf(going.until)) + 1 : 7);
  // Something that hasn't begun can't end before it does, and its usual length counts from there.
  const firstDay = (next: LifeKind | undefined) => going && going.kind === next && going.from > dateKey(now) ? daysBetween(now, dateOf(going.from)) + 1 : 1, first = firstDay(kind);
  const until = dayAhead(now, days - 1), ask = { text: '', data, memory, now, newId };
  const choose = (next: LifeKind) => { setKind(next); setTrain(LIFE_USUAL[next].train); setDays(firstDay(next) - 1 + LIFE_USUAL[next].days); };
  const save = () => { if (kind) onReply(LIFE_NAMES[kind], planLife(ask, { kind, from: going?.kind === kind ? going.from : dateKey(now), until, train })); };
  return <LiftSheet title="Life happens" note={going ? lifeText(going, now) : 'What’s going on? The plan bends, and nothing counts as missed.'} className="home-sheet care-life" clear onClose={onClose} onClosed={onClosed}>
    <div className="lift-chips" role="group" aria-label="What is going on">{LIFE_KINDS.map(item => <button key={item} type="button" aria-pressed={kind === item} onClick={() => choose(item)}>{item === 'other' ? 'Busy' : LIFE_NAMES[item]}</button>)}</div>
    {kind && <>
      <Stepper label="Until" what="time" text={until === dateKey(now) ? 'Today' : whenText(until, now).replace(/^on /, '').replace(/^t/, 'T')} atLeast={days <= first} atMost={days >= LONGEST} onStep={by => setDays(days + by)} />
      <div className="lift-chips care-four" role="group" aria-label="How to train">{LIFE_TRAINING.map(item => <button key={item} type="button" aria-pressed={train === item} onClick={() => setTrain(item)}>{TRAINING[item][0]}</button>)}</div>
      <p className="lift-dim care-train" aria-live="polite">{TRAINING[train][1]}</p>
    </>}
    <div className="lift-pair-buttons">
      {kind && <button type="button" className="lift-go" disabled={disabled} onClick={save}>{going ? 'Change the plan' : 'Adjust the plan'}</button>}
      {going && <button type="button" className="lift-second" disabled={disabled} onClick={() => onReply('I’m back', endLife(ask))}>I’m back</button>}
    </div>
  </LiftSheet>;
}
