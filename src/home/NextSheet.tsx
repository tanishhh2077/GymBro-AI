import { GROUP_NAMES } from '@/core/liftPlan';
import { lastTrained } from '@/core/muscleProgress';
import type { NextUp } from '@/core/nextUp';
import { weeklyMuscleTraining } from '@/core/weeklyMuscleTraining';
import { LiftSheet } from '@/lift/LiftSheet';
import type { WorkoutData } from '@/types/workout';
import { nextSheetSize, sheetGroups, sinceText, whyText } from './homeText';

/** Why this workout is suggested, in facts from the log, and the way into it. */
export function NextSheet({ data, next, title, now, disabled, onOpen, onClose }: {
  data: WorkoutData; next: NextUp; title: string; now: number; disabled: boolean; onOpen: () => void; onClose: () => void;
}) {
  const latest = lastTrained(data.history), days = weeklyMuscleTraining(data.history, now, 1)[0].daysTrained, goal = data.training?.daysPerWeek;
  return <LiftSheet title={title} note={whyText(next)} className={`home-sheet ${nextSheetSize(data, next)}`} clear onClose={onClose}>
    <dl className="home-facts">
      {sheetGroups(data, next).map(group => <div key={group}><dt>{GROUP_NAMES[group]} last trained</dt><dd>{sinceText(latest[group], now)}</dd></div>)}
      <div><dt>Trained this week</dt><dd>{goal ? `${days} of ${goal} ${goal === 1 ? 'day' : 'days'}` : `${days} ${days === 1 ? 'day' : 'days'}`}</dd></div>
    </dl>
    <button type="button" className="lift-go home-open" disabled={disabled} onClick={onOpen}>Open {next.name}</button>
  </LiftSheet>;
}
