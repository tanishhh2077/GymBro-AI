import { GROUP_NAMES } from '@/core/liftPlan';
import { lastTrained } from '@/core/muscleProgress';
import type { MitraNext } from '@/core/mitraPlan';
import { COACH_NAME } from '@/core/names';
import { weeklyMuscleTraining } from '@/core/weeklyMuscleTraining';
import { LiftSheet } from '@/lift/LiftSheet';
import type { WorkoutData } from '@/types/workout';
import { nextSheetSize, sheetGroups, sinceText, whyText } from './homeText';

/** Why this workout is suggested, in facts from the log, and the way into it. */
export function NextSheet({ data, next, title, now, disabled, onOpen, onAsk, onClose }: {
  data: WorkoutData; next: MitraNext; title: string; now: number; disabled: boolean; onOpen: () => void; onAsk: () => void; onClose: () => void;
}) {
  const latest = lastTrained(data.history), days = weeklyMuscleTraining(data.history, now, 1)[0].daysTrained, goal = next.life ? undefined : data.training?.daysPerWeek;
  return <LiftSheet title={title} note={whyText(next)} className={`home-sheet ${nextSheetSize(data, next)}`} clear onClose={onClose}>
    <dl className="home-facts">
      {sheetGroups(data, next).map(group => <div key={group}><dt>{GROUP_NAMES[group]} last trained</dt><dd>{sinceText(latest[group], now)}</dd></div>)}
      <div><dt>Trained this week</dt><dd>{goal ? `${days} of ${goal} ${goal === 1 ? 'day' : 'days'}` : `${days} ${days === 1 ? 'day' : 'days'}`}</dd></div>
    </dl>
    <div className="lift-pair-buttons home-open">
      <button type="button" className="lift-go" disabled={disabled} onClick={onOpen}>Open {next.name}</button>
      <button type="button" className="lift-second" disabled={disabled} onClick={onAsk}>Ask {COACH_NAME}</button>
    </div>
  </LiftSheet>;
}
