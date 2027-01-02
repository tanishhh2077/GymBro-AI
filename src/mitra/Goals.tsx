import { useEffect, useRef, useState } from 'react';
import { CheckIcon, ChevronRightIcon } from '@radix-ui/react-icons';
import { useStore } from 'zustand';
import { DISTANCES, farText, goalPlan, pathName, pathOf, PATHS, type GoalPlan, type GoalStage } from '@/core/goalPath';
import type { ForecastLift } from '@/core/forecast';
import type { HealthReading } from '@/core/health';
import type { GoalPathId } from '@/core/mitraMemory';
import { unitFor } from '@/core/nextUp';
import { shortDate } from '@/home/homeText';
import type { MitraStore } from '@/store/mitraStore';
import type { MuscleGroup } from '@/types/training';
import type { WorkoutData } from '@/types/workout';
import './mitra.css';

const NOTES: Partial<Record<GoalStage['stage'], string>> = { week: 'Easy on purpose', year: 'A stretch, and it may take longer' };
/** The goals in order, growing towards the last one. */
export function GoalList({ plan }: { plan: GoalPlan }) {
  return <div className="goal-plan">
    {plan.waiting.map(text => <p key={text} className="goal-waits">{text}</p>)}
    <ol role="list" className="goal-stages">{plan.stages.map(({ stage, date, goals }) => <li key={stage} data-stage={stage}>
      <h3>{date === undefined ? 'This week' : `By ${shortDate(date)}`}{NOTES[stage] && <small>{NOTES[stage]}</small>}</h3>
      <ul role="list">{goals.map(goal => <li key={goal.id} data-done={goal.done || undefined}><span>{goal.text}{(goal.soFar || goal.note) && <small>{[goal.soFar, goal.note].filter(Boolean).join('. ')}</small>}</span>
        {goal.done && <b><CheckIcon aria-hidden="true" width="20" height="20" />Done</b>}</li>)}</ul></li>)}</ol>
    <p className="lift-dim">Worked out from your log, and again every month. Nobody can promise them. Stop if something hurts, and ask a doctor first if you’re pregnant or have a health condition.</p>
  </div>;
}
/** What the person trains for, and the goals that follow from it. */
export function Goals({ data, mitra, health, now, lift, onGroups, onPicked }: { data: WorkoutData; mitra: MitraStore; health: HealthReading | null; now: number; /** A lift the screen is about. Goals then show before a path is chosen. */ lift?: Pick<ForecastLift, 'name' | 'unit'>;
  /** Lights the muscles the goals train. */ onGroups?: (groups: readonly MuscleGroup[] | null) => void; /** The list of paths and the goals changed places. */ onPicked: () => void }) {
  const memory = useStore(mitra, state => state.memory), [choosing, setChoosing] = useState(!memory.path && !lift), plan = goalPlan({ data, memory, now, health, ...(lift ? { lift } : {}) });
  const light = useRef(onGroups), lit = plan.groups.join(), unit = unitFor(data);
  useEffect(() => { light.current = onGroups; });
  useEffect(() => { light.current?.(choosing || !lit ? null : lit.split(',') as MuscleGroup[]); }, [choosing, lit]);
  const far = (metres: number, how: 'run' | 'swim') => metres === 21_100 ? 'half marathon' : how === 'run' && metres >= 5000 ? `${metres / 1000}K` : farText(metres, unit, how);
  // Picking the same one again asks for the distance again.
  const pick = (id: GoalPathId) => { mitra.getState().remember({ ...memory, path: { id } }); setChoosing(false); onPicked(); };
  if (choosing) return <><p className="lift-dim">What do you train for?</p>
    <ul role="list" className="lift-rows mitra-offers">{PATHS.map(path => <li key={path.id}><button type="button" className="lift-row" aria-pressed={memory.path?.id === path.id} onClick={() => pick(path.id)}>
      <span>{path.name}<small>{path.note}</small></span><ChevronRightIcon aria-hidden="true" width="22" height="22" /></button></li>)}</ul></>;
  const id = pathOf(data, memory), from = memory.path?.from, kind = plan.asksDistance;
  return <>
    <p className="lift-marked goal-path"><span>For {pathName(id).replace(/^./, letter => letter.toLowerCase())}{kind && from !== undefined && `, ${from ? `from ${far(from, kind)} now` : 'from the start'}`}</span><button type="button" onClick={() => { setChoosing(true); onPicked(); }}>Change</button></p>
    {kind && from === undefined && <div className="goal-far"><p id="goal-far">How far can you {kind} now?</p>
      <div className="lift-chips" role="group" aria-labelledby="goal-far">{DISTANCES[kind].map(metres => <button key={metres} type="button" onClick={() => { mitra.getState().remember({ ...memory, path: { id, from: metres } }); onPicked(); }}>{metres ? far(metres, kind) : 'Not yet'}</button>)}</div></div>}
    <GoalList plan={plan} />
    {kind && !health && <p className="lift-dim goal-health">{kind === 'run' ? 'Runs' : 'Swims'} are ticked off from Apple Health, on an iPhone.</p>}
  </>;
}
