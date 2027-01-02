import { GROUP_NAMES } from '@/core/liftPlan';
import { lastTrained } from '@/core/muscleProgress';
import type { MitraNext } from '@/core/mitraPlan';
import { COACH_NAME } from '@/core/names';
import { weeklyMuscleTraining } from '@/core/weeklyMuscleTraining';
import type { Stretch } from '@/core/sleepEnergy';
import { PHASE_NAMES, rangeText } from '@/health/healthText';
import { LiftSheet } from '@/lift/LiftSheet';
import type { WorkoutData } from '@/types/workout';
import { sheetGroups, sinceText, whyText } from './homeText';

/** Why this workout is suggested, in facts from the log, and the way into it. */
export function NextSheet({ data, next, title, now, size, best, disabled, onOpen, onLighter, onAsk, onClose, onClosed }: {
  data: WorkoutData; next: MitraNext; title: string; now: number; /** The class for its height. */ size: string; /** The peak to train in, when sleep tells one. */ best?: Stretch; disabled: boolean;
  onOpen: () => void; /** After short sleep: the same workout with fewer sets. */ onLighter?: () => void; onAsk: () => void; onClose: () => void; onClosed?: () => void;
}) {
  const latest = lastTrained(data.history), days = weeklyMuscleTraining(data.history, now, 1)[0].daysTrained, goal = next.life ? undefined : data.training?.daysPerWeek;
  return <LiftSheet title={title} note={whyText(next)} className={`home-sheet ${size}`} clear onClose={onClose} onClosed={onClosed}>
    <dl className="home-facts">
      {sheetGroups(data, next).map(group => <div key={group}><dt>{GROUP_NAMES[group]} last trained</dt><dd>{sinceText(latest[group], now)}</dd></div>)}
      <div><dt>Trained this week</dt><dd>{goal && days <= goal ? `${days} of ${goal} ${goal === 1 ? 'day' : 'days'}` : `${days} ${days === 1 ? 'day' : 'days'}`}</dd></div>
      {best && <div><dt>Best time today<small>{PHASE_NAMES[best.phase]}</small></dt><dd className="health-when">{rangeText(best.start, best.end)}</dd></div>}
    </dl>
    <div className="lift-pair-buttons home-open">
      <button type="button" className="lift-go" disabled={disabled} onClick={onLighter ?? onOpen}>{onLighter ? 'Lighter' : 'Open'} {next.name}</button>
      {onLighter && <button type="button" className="lift-second" disabled={disabled} onClick={onOpen}>As planned</button>}
      <button type="button" className="lift-second" disabled={disabled} onClick={onAsk}>Ask {COACH_NAME}</button>
    </div>
  </LiftSheet>;
}
