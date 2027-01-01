import { useMemo } from 'react';
import { ChevronRightIcon } from '@radix-ui/react-icons';
import { GROUP_NAMES, GROUPS } from '@/core/liftPlan';
import { muscleProgress } from '@/core/muscleProgress';
import { LiftSheet } from '@/lift/LiftSheet';
import type { MuscleGroup } from '@/types/training';
import type { Workout } from '@/types/workout';
import { measured, sinceText, trendText } from './homeText';
import { LiftChart } from './LiftChart';

/** How one muscle is coming along. The other muscles are a tap away, so the body is not the only way to reach them. */
export function MuscleSheet({ group, history, now, onGroup, onAll, onClose, onClosed }: {
  group: MuscleGroup; history: readonly Workout[]; now: number; onGroup: (group: MuscleGroup) => void; onAll: () => void; onClose: () => void; onClosed: () => void;
}) {
  const { lift, setsThisWeek, lastTrainedAt } = useMemo(() => muscleProgress(history, group, now), [history, group, now]);
  const single = lift?.points.length === 1 ? lift.points[0] : undefined;
  return <LiftSheet title={GROUP_NAMES[group]} note={lift ? trendText(lift) : lastTrainedAt === undefined ? 'Nothing logged yet' : 'No lift to follow yet'} className="home-sheet" clear onClose={onClose} onClosed={onClosed}>
    {lift && !single && <LiftChart key={group} lift={lift} />}
    {lift && single && <p className="home-single"><b>{measured(single.value, lift.measure)}</b> <span className="lift-dim">Do it again and a line starts here.</span></p>}
    {!lift && <p className="home-empty">{lastTrainedAt === undefined ? `Log a ${group === 'legs' ? 'leg' : group} exercise and its progress shows up here.` : 'A line shows up here for exercises you log by weight, or by reps without added weight.'}</p>}
    <dl className="home-facts">
      <div><dt>Sets this week</dt><dd>{setsThisWeek}</dd></div>
      <div><dt>Last trained</dt><dd>{sinceText(lastTrainedAt, now)}</dd></div>
    </dl>
    <div className="lift-chips home-switch" role="group" aria-label="Muscle">{GROUPS.map(item =>
      <button key={item} type="button" aria-pressed={item === group} onClick={() => onGroup(item)}>{GROUP_NAMES[item]}</button>)}</div>
    <button type="button" className="lift-row home-all" onClick={onAll}><span>All progress</span><ChevronRightIcon aria-hidden="true" width="20" height="20" /></button>
  </LiftSheet>;
}
