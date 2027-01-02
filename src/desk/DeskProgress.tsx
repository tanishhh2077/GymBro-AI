import { useMemo, useState } from 'react';
import { WeeklyConsistency } from '@/components/WeeklyConsistency';
import { WeeklyTrainingSummary } from '@/components/WeeklyTrainingSummary';
import { WorkoutGoals } from '@/components/WorkoutGoals';
import { ExerciseDetail, WorkoutProgress } from '@/components/WorkoutProgress';
import { nameSpellings, SPELLING_NOTE } from '@/components/nameSpellings';
import { useConfirmLeave } from '@/components/unsavedChanges';
import { groupLabel } from '@/components/weightText';
import { PROGRESS_PERIODS, type ProgressPeriod } from '@/core/progressRange';
import { buildWorkoutProgress } from '@/core/workoutProgress';
import { emptyWorkoutData } from '@/core/workouts';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import type { ExerciseProgress } from '@/types/progress';
import type { WorkoutData } from '@/types/workout';

type Target = Pick<ExerciseProgress, 'key' | 'name' | 'unit'> & { bodyweight: boolean };
const targetOf = ({ key, name, unit, bodyweight }: ExerciseProgress): Target => ({ key, name, unit, bodyweight: bodyweight === true });

/** Progress on a laptop: every exercise on the left, and the chosen one's records, chart and workouts beside it. */
export function DeskProgress({ data, available, store, onWorkout, onHistory }: {
  data: WorkoutData; available: boolean; store: WorkoutStore; onWorkout: () => void; onHistory: (id: string) => void;
}) {
  const confirmLeave = useConfirmLeave(), [openedAt] = useState(() => Date.now());
  const groups = useMemo(() => buildWorkoutProgress(data.history), [data.history]), spellings = useMemo(() => nameSpellings(data), [data]);
  const [{ period, now }, setRange] = useState(() => ({ period: 'all' as ProgressPeriod, now: Date.now() }));
  const choosePeriod = (value: ProgressPeriod) => setRange({ period: value, now: Date.now() });
  // Undefined until something is chosen: the exercise with the most workouts. Null is all training together.
  const [chosen, setChosen] = useState<Target | null>();
  const most = groups.reduce<ExerciseProgress | undefined>((best, group) => best && best.workouts.length >= group.workouts.length ? best : group, undefined);
  const target = chosen === undefined ? most && targetOf(most) : chosen;
  const choose = (next: Target | null) => { if (!confirmLeave()) return; setChosen(next); if (document.scrollingElement) document.scrollingElement.scrollTop = 0; };
  const phone = { available, store, onWorkout, onHistory };
  if (!groups.length) return <WorkoutProgress data={data} {...phone} />;
  // Until a reload, the phone's page says what is wrong, and a goal typed here stays mounted under it.
  return <>{!available && <WorkoutProgress data={emptyWorkoutData()} {...phone} />}
    <div className="desk-split" hidden={!available}>
      <section className="desk-list" aria-label="Exercises">
        {available && <h1 tabIndex={-1}>Progress</h1>}
        <ul role="list" className="divide-y divide-white/10">
          <li><button type="button" className="page-row page-row--one" aria-current={target ? undefined : 'true'} onClick={() => choose(null)}><span>All training</span></button></li>
          {groups.map(group => <li key={group.key}><button type="button" className="page-row page-row--one" aria-current={group.key === target?.key ? 'true' : undefined} onClick={() => choose(targetOf(group))}>
            <span>{groupLabel(group, spellings.get(group.name))}</span><span>{group.workouts.length} <span className="sr-only">{group.workouts.length === 1 ? 'workout' : 'workouts'}</span></span></button></li>)}
        </ul>
        {groups.some(group => spellings.has(group.name)) && <p className="mt-3 text-sm text-slate-400">{SPELLING_NOTE}</p>}
      </section>
      {target ? <section className="desk-pane" aria-label="Chosen exercise" key={target.key}>
        <ExerciseDetail wide target={target} spelling={spellings.get(target.name)} data={data} groups={groups} period={period} now={now} periodLabel={PROGRESS_PERIODS.find(option => option.value === period)!.label}
          onPeriod={choosePeriod} onAllTime={() => { choosePeriod('all'); document.getElementById('progress-period')?.focus(); }} onHistory={onHistory} store={store} onBack={() => choose(null)} onWorkout={onWorkout} />
      </section> : <section className="desk-pane" aria-label="All training">
        <h2 className="page-title">All training</h2>
        <div className="desk-pane-two"><WeeklyConsistency history={data.history} now={openedAt} /><div><WeeklyTrainingSummary data={data} /><WorkoutGoals data={data} store={store} onHistory={onHistory} /></div></div>
      </section>}
    </div></>;
}
