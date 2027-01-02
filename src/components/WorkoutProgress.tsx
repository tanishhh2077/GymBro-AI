import { ChevronLeftIcon, ChevronRightIcon } from '@radix-ui/react-icons';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { buildExerciseHistory } from '@/core/exerciseHistory';
import { buildWorkoutProgress } from '@/core/workoutProgress';
import { filterProgressHistory, progressRangeStart, PROGRESS_PERIODS, type ProgressPeriod } from '@/core/progressRange';
import type { ExerciseProgress, RecordedSet } from '@/types/progress';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import type { WeightUnit, WorkoutData } from '@/types/workout';
import { ExerciseWorkoutHistory } from './ExerciseWorkoutHistory';
import { WeeklyConsistency } from './WeeklyConsistency';
import { WorkoutGoals } from './WorkoutGoals';
import { WorkoutProgressChart } from './WorkoutProgressChart';
import { AlternateWeight } from './AlternateWeight';
import { ReadMore } from './ReadMore';
import { groupLabel, weightParts } from './weightText';
import { nameSpellings, SPELLING_NOTE } from './nameSpellings';
import { useConfirmLeave } from './unsavedChanges';
import { countOf, localDateTime, unbroken } from './trainingDetailText';

interface Props {
  data: WorkoutData;
  available: boolean;
  onHome?: () => void;
  onWorkout?: () => void;
  onStartWorkout?: () => void;
  onNavigate?: (view: string) => void;
  onHistory: (id: string) => void;
  /** Enables adding, editing and deleting goals; without it goals are listed read-only. */
  store?: WorkoutStore;
  /** When true, displays an accessible loading status. */
  loading?: boolean;
}

/** The exact name/unit group a detail view shows; kept by value so a deletion can be explained. */
interface DetailTarget { key: string; name: string; unit: WeightUnit; bodyweight: boolean }

// The rep records table must fit a 320 px phone with Larger text: "−22.5 kg assist" may break before "assist" and
// "Bodyweight" may hyphenate, but a number never leaves its unit.
function recordWeight(text: string): string {
  if (text === 'Bodyweight') return 'Body\u00adweight';
  return text.endsWith(' assist') ? `${unbroken(text.slice(0, -' assist'.length))} assist` : unbroken(text);
}

function finishedDate(record: RecordedSet): string {
  return new Date(record.finishedAt).toLocaleDateString();
}

export function WorkoutProgress({
  data,
  available,
  onHome,
  onWorkout,
  onStartWorkout,
  onNavigate,
  onHistory,
  store,
  loading = false,
}: Props) {
  const confirmLeave = useConfirmLeave();
  const rowCount = useId();
  const handleWorkout = onWorkout ?? onStartWorkout ?? (onNavigate ? () => onNavigate('workout') : () => {});
  const handleHome = onHome ?? (onNavigate ? () => onNavigate('home') : () => {});
  const groups = useMemo(() => buildWorkoutProgress(data.history), [data.history]);
  const spellings = useMemo(() => nameSpellings(data), [data]);
  const label = (group: { name: string; unit: WeightUnit; bodyweight?: boolean }) => groupLabel(group, spellings.get(group.name));
  const [selectedKey, setSelectedKey] = useState('');
  const [{ period, now }, setRange] = useState(() => ({ period: 'all' as ProgressPeriod, now: Date.now() }));
  const [openedAt] = useState(() => Date.now());
  const [detail, setDetail] = useState<DetailTarget | null>(null);
  const returnKey = useRef<string | null>(null);
  const exerciseList = useRef<HTMLUListElement>(null);
  const screenHeading = useRef<HTMLHeadingElement>(null);
  const selected = groups.find(group => group.key === selectedKey) ?? groups[0];
  const periodLabel = PROGRESS_PERIODS.find(option => option.value === period)!.label;
  const periodGroups = useMemo(() => period === 'all' ? groups :
    buildWorkoutProgress(filterProgressHistory(data.history, period, now)), [data.history, groups, period, now]);
  const periodGroup = periodGroups.find(group => group.key === selected?.key);
  const choosePeriod = (value: ProgressPeriod) => setRange({ period: value, now: Date.now() });
  // Show all time replaces the empty period it sits in, which would leave focus on the page, so the period control
  // it changed takes focus.
  const screenRoot = useRef<HTMLDivElement>(null);
  const focusPeriod = useRef(false);
  const showAllTime = () => { focusPeriod.current = true; choosePeriod('all'); };
  useEffect(() => {
    if (!focusPeriod.current) return;
    focusPeriod.current = false;
    screenRoot.current?.querySelector<HTMLSelectElement>('#progress-period')?.focus();
  }, [period, now]);

  // Return keyboard focus to the exercise that opened the detail view. Its workouts may have been deleted or renamed
  // meanwhile, which removes its row, so the screen heading takes focus instead of the page.
  useEffect(() => {
    if (detail || returnKey.current === null) return;
    const key = returnKey.current;
    returnKey.current = null;
    ([...exerciseList.current?.querySelectorAll<HTMLButtonElement>('button[data-group-key]') ?? []]
      .find(item => item.dataset.groupKey === key) ?? screenHeading.current)?.focus();
  }, [detail]);

  const showDetail = !!detail && !loading;
  // While saved workouts need a reload the records stay hidden, but mounted: a goal typed before a refused save,
  // or the exercise detail view it was typed in, is still there after Reload.
  return <div ref={screenRoot} className={showDetail && available ? undefined : 'space-y-6'}>
    {!(showDetail && available) && <>
      <button type="button" className="page-back" onClick={handleHome}><ChevronLeftIcon aria-hidden="true" />Back to Home</button>
      <div>
        <h1 ref={screenHeading} tabIndex={-1} className="text-3xl font-bold text-white">Progress</h1>
        <p className="mt-2 text-sm text-slate-400">Personal records from regular sets in completed workouts saved on this device. Warm-ups are excluded.</p>
      </div>
      {loading && (
        <div role="status" aria-live="polite" data-progress-status className="space-y-2 py-2">
          <p className="text-base font-semibold text-white">Loading progress…</p>
          <p className="text-sm text-slate-400">Loading workout history and personal records.</p>
        </div>
      )}
      {/* In each empty state only the message is a status region: a screen reader says a region's whole text, so a
          heading or button inside it would be read out as words of the message. */}
      {!loading && !available && (
        <div data-progress-status className="space-y-3 py-2">
          <div role="status" className="space-y-3">
            <p className="text-base font-semibold text-white">Workout data unavailable</p>
            <p className="text-sm text-slate-400">Reload saved workouts to view progress.</p>
          </div>
          {store && (
            <button type="button" className="btn-primary" data-reloads-workouts onClick={() => { void store.getState().load(); }}>
              Reload saved workouts
            </button>
          )}
        </div>
      )}
    </>}
    {!loading && <div hidden={!available} className={showDetail ? undefined : 'space-y-6'}>{detail && showDetail ?
      <ExerciseDetail target={detail} spelling={spellings.get(detail.name)} data={data} groups={groups} period={period} now={now} periodLabel={periodLabel}
        onPeriod={choosePeriod} onAllTime={showAllTime} onHistory={onHistory} store={store} onBack={() => {
          if (!confirmLeave()) return;
          returnKey.current = detail.key; setDetail(null);
        }}
        onWorkout={handleWorkout} /> : <>
      {!selected && (
        <div data-progress-status className="space-y-4 py-2">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-white">
              {data.history.length === 0 ? 'No workouts logged yet' : 'No regular sets logged yet'}
            </h2>
            <p role="status" className="text-sm text-slate-400">
              {data.history.length === 0
                ? 'Records and charts appear here after you complete a workout with a regular set.'
                : 'Log a regular set, not a warm-up, in your next workout to start your records.'}
            </p>
          </div>
          <button type="button" className="btn-primary" onClick={handleWorkout}>
            {data.active ? 'Resume workout' : 'Start workout'}
          </button>
        </div>
      )}
      {groups.length > 0 && <section aria-labelledby="progress-exercises-title" className="space-y-3">
        <h2 id="progress-exercises-title" className="text-xl font-semibold text-white">Exercise details</h2>
        <p className="text-sm text-slate-400">Open one exact exercise name and unit for its records, chart and completed workouts.</p>
        {groups.some(group => spellings.has(group.name)) && <p className="text-sm text-slate-400">{SPELLING_NOTE}</p>}
        <ul role="list" ref={exerciseList} aria-label="Exercises" className="divide-y divide-white/10">
          {groups.map((group, index) => <li key={group.key}>
            <button type="button" data-group-key={group.key} aria-label={`Open details for ${label(group)}`} aria-describedby={`${rowCount}-${index}`}
              className="page-row page-row--one"
              onClick={() => {
                if (confirmLeave()) setDetail({ key: group.key, name: group.name, unit: group.unit, bodyweight: group.bodyweight === true });
              }}>
              <ChevronRightIcon aria-hidden="true" /><span>{label(group)}</span>
              <span><span id={`${rowCount}-${index}`}>{group.workouts.length} {group.workouts.length === 1 ? 'workout' : 'workouts'}</span></span>
            </button>
          </li>)}
        </ul>
      </section>}
      <WorkoutGoals data={data} store={store} onHistory={onHistory} />
      <WeeklyConsistency history={data.history} now={openedAt} />
      {selected && <>
        <div>
          <label htmlFor="progress-exercise" className="text-sm text-slate-300">Exercise and unit</label>
          <select id="progress-exercise" value={selected.key} onChange={event => setSelectedKey(event.target.value)}
            className="mt-1 w-full min-w-0 rounded-lg border border-white/15 bg-ink-900 px-3 py-2 text-base text-white">
            {groups.map(group => <option key={group.key} value={group.key}>{label(group)}</option>)}
          </select>
          <ReadMore title="How exercises are grouped"><p>Each saved exercise name and weight unit has its own history. Use consistent names when logging.</p></ReadMore>
        </div>
        <PeriodControl period={period} now={now} onChange={choosePeriod} />
        {/* Only the period line is live: a live wrapper would read every card, chart label and table cell below it. */}
        <div>
          <p aria-live="polite" className="mb-3 text-sm text-slate-300">{period === 'all' ? 'All-time records' : `Records for ${periodLabel}`}</p>
          {periodGroup ? <ProgressDetails key={`${selected.key}:${data.revision}:${period}`} group={periodGroup} spelling={spellings.get(periodGroup.name)} onHistory={onHistory} /> : (
            // Every listed exercise has all-time records, so only a shorter period can leave this empty.
            <EmptyPeriod detail={`Earlier records for ${label(selected)} are still saved.`} onAllTime={showAllTime} />
          )}
        </div>
      </>}
    </>}</div>}
  </div>;
}

function PeriodControl({ period, now, onChange }: { period: ProgressPeriod; now: number; onChange: (period: ProgressPeriod) => void }) {
  const start = progressRangeStart(period, now);
  return <div>
    <label htmlFor="progress-period" className="text-sm text-slate-300">Time period</label>
    <select id="progress-period" value={period} onChange={event => onChange(event.target.value as ProgressPeriod)}
      className="mt-1 w-full min-w-0 rounded-lg border border-white/15 bg-ink-900 px-3 py-2 text-base text-white">
      {PROGRESS_PERIODS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
    {start !== null && <ReadMore title="Which days this covers"><p>{`${new Date(start).toLocaleDateString()} through ${localDateTime(now)}. Rolling calendar months from local midnight; shorter months use their last day. Reopen Progress or change periods to refresh the cutoff.`}</p></ReadMore>}
  </div>;
}

/** One exercise's records, chart and workouts: a screen of its own on a phone, or beside the list on a laptop (desk/DeskProgress.tsx). */
export function ExerciseDetail({ target, spelling, data, groups, period, now, periodLabel, onPeriod, onAllTime, onHistory, store, onBack, onWorkout, wide = false }: {
  target: DetailTarget;
  spelling?: number;
  data: WorkoutData;
  groups: readonly ExerciseProgress[];
  period: ProgressPeriod;
  now: number;
  periodLabel: string;
  onPeriod: (period: ProgressPeriod) => void;
  onAllTime: () => void;
  onHistory: (id: string) => void;
  store?: WorkoutStore;
  onBack: () => void;
  onWorkout?: () => void;
  /** Beside the list, which keeps focus and has the page's heading. */
  wide?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (!wide) heading.current?.focus(); }, [wide]);
  const Title = wide ? 'h2' : 'h1';
  const periodHistory = useMemo(() => filterProgressHistory(data.history, period, now), [data.history, period, now]);
  const periodGroup = useMemo(() => buildWorkoutProgress(periodHistory).find(group => group.key === target.key),
    [periodHistory, target.key]);
  // Infinity keeps every completed workout; the period filter above sets the range.
  const entries = useMemo(() => buildExerciseHistory(periodHistory, Number.POSITIVE_INFINITY, target.name, target.unit, target.bodyweight),
    [periodHistory, target.name, target.unit, target.bodyweight]);
  const hasRecords = groups.some(group => group.key === target.key);
  const remaining = useMemo(() => hasRecords ||
    buildExerciseHistory(data.history, Number.POSITIVE_INFINITY, target.name, target.unit, target.bodyweight).length > 0,
  [hasRecords, data.history, target]);
  const label = groupLabel(target, spelling);

  return <div className="space-y-6">
    {!wide && <button type="button" className="page-back" onClick={onBack}><ChevronLeftIcon aria-hidden="true" />Back to Progress</button>}
    <div>
      <Title ref={heading} tabIndex={-1} className="page-title break-words text-3xl font-bold text-white focus:outline-none">{label}</Title>
      <p className="mt-2 text-sm text-slate-400">Only this exact saved exercise name and {target.unit} unit. Other names and units stay separate and are never converted.{target.bodyweight ? ' Weights are added load on top of bodyweight; negative values are assistance. Loaded entries of this name are listed separately.' : ''}</p>
      {spelling !== undefined && <p className="mt-2 text-sm text-slate-400">{SPELLING_NOTE}</p>}
    </div>
    <WorkoutGoals data={data} store={store} scope={target} onHistory={onHistory} />
    {!remaining ? (
      <div data-progress-status className="space-y-3 py-2">
        <h2 className="text-lg font-semibold text-white">No completed workouts left for this exercise</h2>
        <p role="status" className="text-sm text-slate-400">Workouts with this exact name and unit may have been deleted or renamed.</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn-ghost" onClick={onBack}>Back to Progress</button>
          {onWorkout && (
            <button type="button" className="btn-primary" onClick={onWorkout}>
              {data.active ? 'Resume workout' : 'Start workout'}
            </button>
          )}
        </div>
      </div>
    ) : <>
      <PeriodControl period={period} now={now} onChange={onPeriod} />
      {/* The h1 names the exercise, so the record cards' h3 headings need this level between them; without it they
        would read as part of Goals above. The line below already says the period on screen. Outside the spaced
        wrapper, so the hidden heading moves nothing. */}
      <h2 className="sr-only">{period === 'all' ? 'All-time records' : `Records for ${periodLabel}`}</h2>
      {/* Only the period line is live: a live wrapper would read every card, chart label and table cell below it. */}
      <div className="space-y-3">
        <p aria-live="polite" className="text-sm text-slate-300">{period === 'all' ? 'All-time records' : `Records for ${periodLabel}`} from regular sets. Warm-ups are excluded.</p>
        {periodGroup ? <ProgressDetails key={`${data.revision}:${period}`} group={periodGroup} spelling={spelling} onHistory={onHistory} showTitle={false} /> :
          hasRecords ? <EmptyPeriod detail="Earlier records for this exercise are still saved." onAllTime={onAllTime} /> : (
            // Only warm-ups remain, so a longer period would show nothing more.
            <div data-progress-status className="space-y-3 py-2">
              <div role="status" className="space-y-3">
                <p className="text-base font-semibold text-white">No regular sets logged yet</p>
                <p className="text-sm text-slate-400">Log a regular set of this exercise, not a warm-up, to start its records.</p>
              </div>
              {onWorkout && (
                <button type="button" className="btn-primary" onClick={onWorkout}>
                  {data.active ? 'Resume workout' : 'Start workout'}
                </button>
              )}
            </div>
          )}
      </div>
      {/* An empty list would repeat the empty state above. */}
      {entries.length > 0 && <ExerciseWorkoutHistory key={`${data.revision}:${period}`} entries={entries} unit={target.unit}
        bodyweight={target.bodyweight} onHistory={onHistory} />}
    </>}
  </div>;
}

function EmptyPeriod({ detail, onAllTime }: { detail: string; onAllTime: () => void }) {
  return <div data-progress-status className="space-y-3 py-2">
    <div role="status" className="space-y-3">
      <p className="text-base font-semibold text-white">No regular sets in this period</p>
      <p className="text-sm text-slate-400">{detail}</p>
    </div>
    <button type="button" className="btn-ghost" onClick={onAllTime}>Show all time</button>
  </div>;
}

function ProgressDetails({ group, spelling, onHistory, showTitle = true }: {
  group: ExerciseProgress;
  spelling?: number;
  onHistory: (id: string) => void;
  showTitle?: boolean;
}) {
  const [visibleWorkouts, setVisibleWorkouts] = useState(20);
  const [visibleWeights, setVisibleWeights] = useState(20);
  // The last page removes its Show more button, which would leave focus on the page, so the first row it revealed
  // takes focus instead, as in History. The row's View button is its only control.
  const details = useRef<HTMLDivElement>(null);
  const focusRow = useRef<{ table: string; index: number } | null>(null);
  useEffect(() => {
    const next = focusRow.current;
    if (!next) return;
    focusRow.current = null;
    details.current?.querySelectorAll(`table[aria-label="${next.table}"] tbody tr`)[next.index]?.querySelector('button')?.focus();
  }, [visibleWorkouts, visibleWeights]);
  const showMore = (table: string, visible: number, total: number, show: (next: number) => void) => {
    if (total <= visible + 20) focusRow.current = { table, index: visible };
    show(visible + 20);
  };
  const recentWorkouts = [...group.workouts].reverse();
  const bodyweight = group.bodyweight === true;
  const weight = (value: number) => weightParts(value, group.unit, bodyweight).text;
  // A plain bodyweight set reads "Bodyweight" as a label but "bodyweight" after "at" in a sentence.
  const weightInSentence = (value: number) => weightParts(value, group.unit, bodyweight, { inSentence: true }).text;
  const label = groupLabel(group, spelling);
  const qualifiers = [bodyweight ? 'bodyweight' : '', spelling ? `spelling ${spelling}` : ''].filter(Boolean).join(', ');

  return <div ref={details} className="page-details space-y-6">
    <div>
      {showTitle && <h2 className="break-words text-2xl font-semibold text-white">{qualifiers ? `${group.name} (${qualifiers})` : group.name}</h2>}
      <p className="mt-1 text-sm text-slate-400">{countOf(group.workouts.length, 'completed workout')} with {countOf(group.loggedSetCount, 'regular set')} in {group.unit}.
        {bodyweight && ' Weights are added load; negative values are assistance.'}</p>
    </div>
    <div className="page-records">
      <section aria-label="Heaviest logged set" className="page-record">
        <h3 className="text-sm text-slate-400">{bodyweight ? 'Most added load in a set' : 'Heaviest logged set'}</h3>
        <p className="page-figure break-words">
          {/* No-break spaces: Larger text on a 320 px phone broke "10000 kg × 12" from "reps". */}
          {`${unbroken(weight(group.heaviestSet.weight))} × ${unbroken(countOf(group.heaviestSet.reps, 'rep'))}`}
          <AlternateWeight weight={group.heaviestSet.weight} unit={group.unit} bodyweight={bodyweight} />
        </p>
        <p className="mt-1 text-xs text-slate-500">{finishedDate(group.heaviestSet)}</p>
        <button type="button" aria-label="View workout for heaviest set" className="text-sm text-accent underline underline-offset-4"
          onClick={() => onHistory(group.heaviestSet.workoutId)}>View workout</button>
      </section>
      <section aria-label="Most reps in a set" className="page-record">
        <h3 className="text-sm text-slate-400">Most reps in a set</h3>
        <p className="page-figure break-words">
          {`${unbroken(countOf(group.mostRepsSet.reps, 'rep'))} at ${unbroken(weightInSentence(group.mostRepsSet.weight))}`}
          <AlternateWeight weight={group.mostRepsSet.weight} unit={group.unit} bodyweight={bodyweight} />
        </p>
        <p className="mt-1 text-xs text-slate-500">{finishedDate(group.mostRepsSet)}</p>
        <button type="button" aria-label="View workout for most reps" className="text-sm text-accent underline underline-offset-4"
          onClick={() => onHistory(group.mostRepsSet.workoutId)}>View workout</button>
      </section>
    </div>
    <p className="text-xs text-slate-500">Small converted values are rounded for display only; records stay in the saved unit.</p>
    <WorkoutProgressChart workouts={group.workouts} unit={group.unit} bodyweight={bodyweight} />
    <section aria-labelledby="progress-workouts-title" className="space-y-3">
      <h3 id="progress-workouts-title" className="font-semibold text-white">Workout history</h3>
      <div className="overflow-x-auto">
        <table aria-label="Workout progress history" className="w-full text-left text-sm">
          <caption className="sr-only">Heaviest set in each completed workout for {label}</caption>
          <thead className="text-slate-400"><tr><th className="py-2 pr-2 sm:pr-4">Finished</th><th className="pr-2 sm:pr-4">Heaviest set</th><th><span className="sr-only">Source</span></th></tr></thead>
          <tbody className="divide-y divide-white/10">{recentWorkouts.slice(0, visibleWorkouts).map(record => <tr key={record.workoutId}>
            <td className="whitespace-nowrap py-3 pr-2 sm:pr-4">{finishedDate(record)}</td>
            {/* The column is narrow at Larger text, so only the "×" may break the weight from the reps. */}
            <td className="pr-2 tabular-nums sm:pr-4">{unbroken(weight(record.weight))} × {unbroken(countOf(record.reps, 'rep'))}
              <AlternateWeight weight={record.weight} unit={group.unit} bodyweight={bodyweight} /></td>
            <td className="text-right"><button type="button" className="py-2 text-accent underline underline-offset-4"
              aria-label={`View workout ${record.workoutName} from ${new Date(record.finishedAt).toLocaleString()}`}
              onClick={() => onHistory(record.workoutId)}>View</button></td>
          </tr>)}</tbody>
        </table>
      </div>
      {visibleWorkouts < recentWorkouts.length && <button type="button" className="btn-ghost" onClick={() => showMore('Workout progress history', visibleWorkouts, recentWorkouts.length, setVisibleWorkouts)}>Show more workouts</button>}
    </section>
    <section aria-labelledby="progress-weights-title" className="space-y-3">
      <h3 id="progress-weights-title" className="font-semibold text-white">Rep records by weight</h3>
      <div className="overflow-x-auto">
        <table aria-label="Rep records by weight" className="w-full text-left text-sm">
          <caption className="sr-only">Most reps logged at each weight for {label}</caption>
          {/* A 320 px phone at Larger text leaves 280 px for four columns, so the gaps stay narrow below sm and the
              View button's label sits at its right: the button's spare touch width is the gap after the date. */}
          <thead className="text-slate-400"><tr><th className="py-2 pr-1.5 sm:pr-4">Weight</th><th className="pr-1 sm:pr-4">Best reps</th><th className="sm:pr-4">Finished</th><th><span className="sr-only">Source</span></th></tr></thead>
          <tbody className="divide-y divide-white/10">{group.repRecords.slice(0, visibleWeights).map(record => <tr key={record.weight}>
            <td className="py-3 pr-1.5 tabular-nums sm:pr-4">{recordWeight(weight(record.weight))}
              <AlternateWeight weight={record.weight} unit={group.unit} bodyweight={bodyweight} /></td>
            <td className="pr-1 tabular-nums sm:pr-4">{record.reps}</td>
            <td className="whitespace-nowrap sm:pr-4">{finishedDate(record)}</td>
            <td className="text-right"><button type="button" className="justify-end py-2 text-accent underline underline-offset-4"
              aria-label={`View record at ${weightInSentence(record.weight)}`} onClick={() => onHistory(record.workoutId)}>View</button></td>
          </tr>)}</tbody>
        </table>
      </div>
      {visibleWeights < group.repRecords.length && <button type="button" className="btn-ghost" onClick={() => showMore('Rep records by weight', visibleWeights, group.repRecords.length, setVisibleWeights)}>Show more weight records</button>}
    </section>
  </div>;
}
