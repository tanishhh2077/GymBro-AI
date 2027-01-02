import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, UpdateIcon, VideoIcon } from '@radix-ui/react-icons';
import type { SetLink } from '@/types';
import type { MuscleGroup } from '@/types/training';
import type { WeightUnit, WorkoutExercise } from '@/types/workout';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import type { ExerciseRestSettings } from '@/store/useExerciseRest';
import type { WorkoutRestTimerHandle } from '@/components/WorkoutRestTimer';
import { LiveStatus } from '@/components/LiveStatus';
import { countOf } from '@/components/trainingDetailText';
import { plainNumber } from '@/core/weightDisplay';
import * as plan from '@/core/liftPlan';
import type { WorkoutDraft } from '@/core/liftPlan';
import { NO_MEMORY, type MitraMemory } from '@/core/mitraMemory';
import { mitraNext } from '@/core/mitraPlan';
import { unitFor } from '@/core/nextUp';
import { draftForMuscles, draftFromPlanDay, isAvoided, planDays, swapOut, wishesOf, withAvoided, type NamedDay } from '@/core/trainingPlan';
import { rememberLeftOut, rememberUsualSets, withUsualSets } from '@/store/usualSets';
import { BodySlot, useBodyScene } from './LiftBody';
import { sceneFor, WHOLE_BODY, type BodyScene } from './bodyScene';
import { ExerciseChooser } from './ExerciseChooser';
import { ExerciseList, type ListRow } from './ExerciseList';
import { LiftSheet, Stepper } from './LiftSheet';
import { firstEntry, LIFT_START, resumePlace, type Entry, type LiftPlace } from './liftPlace';
import { SetLogger } from './SetLogger';
import { agoText, clockText, lastTime, loggedText, setText } from './liftText';
import { WorkoutDone } from './WorkoutDone';
import './lift.css';

/** Seconds left until `endsAt`, following the clock rather than counting ticks, so a locked phone catches up. */
function useSecondsLeft(endsAt: number | null): number {
  const follow = useCallback((refresh: () => void) => {
    if (endsAt === null) return () => {};
    const timer = window.setInterval(refresh, 250);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [endsAt]);
  return useSyncExternalStore(follow, () => endsAt === null ? 0 : Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
}

const sameExercises = (one: readonly { readonly name: string }[], other: readonly { readonly name: string }[]) =>
  one.map(item => item.name).sort().join('\n') === other.map(item => item.name).sort().join('\n');

export function LiftFlow({ store, place: asked, onPlace, rest, restEndsAt, restSettings, memory = NO_MEMORY, scope = 'guest', onHome, onRoutines, onFullForm, onCheckForm, onFinished }: {
  store: WorkoutStore; place: LiftPlace; onPlace: (place: LiftPlace) => void;
  rest: { current: WorkoutRestTimerHandle | null }; restEndsAt: number | null; restSettings: ExerciseRestSettings; /** What Mitra was told, which can change what is next. */ memory?: MitraMemory; /** Whose library this is. */ scope?: string;
  onHome: () => void; onRoutines: () => void; onFullForm: () => void; onCheckForm: (link: SetLink) => void; onFinished: () => void;
}) {
  const state = useStore(store), data = useMemo(() => withUsualSets(state.data, scope), [state.data, scope]), active = data.active;
  const disabled = state.busy || state.needsReload || !state.loaded;
  // The saved workout decides what can be shown. Sync, a reload or another screen may have started or ended one.
  const place = useMemo((): LiftPlace => {
    if (!active) return ['log', 'sum'].includes(asked.screen) || (asked.screen === 'list' && !asked.draft) ? LIFT_START : asked;
    if (asked.draft || !['list', 'log', 'sum'].includes(asked.screen)) return resumePlace(active);
    if (asked.screen === 'log' && !active.exercises.some(exercise => exercise.id === asked.exerciseId)) return { screen: 'list' };
    return asked;
  }, [active, asked]);
  const { screen, draft } = place;
  /** What is shown now, for work that waited for a save. */
  const latest = useRef(place);
  useLayoutEffect(() => { latest.current = place; }, [place]);
  const seconds = useSecondsLeft(active ? restEndsAt : null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [groups, setGroups] = useState<readonly MuscleGroup[]>([]);
  const [turned, setTurned] = useState(false);
  const [unitChoice, setUnit] = useState<WeightUnit | null>(null);
  const [sheet, setSheet] = useState<{ kind: 'add' } | { kind: 'plan' | 'swap'; id: string } | null>(null);
  /** The exercise just marked "Don't suggest this" and the list before and after, so one tap takes it back. */
  const [marked, setMarked] = useState<{ readonly name: string; readonly before: WorkoutDraft['exercises']; readonly after: WorkoutDraft['exercises'] } | null>(null);
  const [said, setSaid] = useState({ text: '' });
  const [entries, setEntries] = useState<Readonly<Record<string, Entry | undefined>>>({});
  const keep = (key: string, entry: Entry | undefined) => setEntries(now => ({ ...now, [key]: entry }));
  // Long enough for "5 days ago"; the flow opens again with every visit.
  const [today] = useState(() => Date.now());
  // A set whose save failed may still have landed. It is tried again under the same ID until it shows up.
  const pending = useRef<string | null>(null);

  const unit = unitChoice ?? unitFor(data);
  const suggested = useMemo(() => mitraNext(data, memory, today), [data, memory, today]);
  const wishes = wishesOf(data);
  const planOf = (day: NamedDay) => draftFromPlanDay(day, unit, data.history, newId, wishes);
  const exercise = screen === 'log' ? active?.exercises.find(item => item.id === place.exerciseId) : undefined;
  const editing = exercise?.sets.find(set => set.id === place.setId);
  const resting = !!exercise && !editing && seconds > 0 && place.restFor?.exerciseId === exercise.id;

  const view = `${screen}:${place.exerciseId ?? ''}:${place.setId ?? ''}:${resting}`;
  const shown = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (shown.current === view) return;
    const first = shown.current === null;
    shown.current = view;
    if (first) return; // App places focus when it opens this screen.
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest('.lift-screen')?.scrollTo?.(0, 0);
  }, [view]);
  const wasResting = useRef(false);
  useEffect(() => {
    if (wasResting.current && !resting && exercise && !editing && seconds === 0) setSaid({ text: 'Rest is over.' });
    wasResting.current = resting;
  }, [resting, exercise, editing, seconds]);

  const go = (next: LiftPlace) => { setSheet(null); setSaid({ text: '' }); onPlace(next); };
  const openDraft = (next: WorkoutDraft) => go({ screen: 'list', draft: next, from: screen });
  const changeDraft = (exercises: WorkoutDraft['exercises']) => onPlace({ ...place, draft: { ...draft!, exercises } });
  const openExercise = (exerciseId: string, extra: Partial<LiftPlace> = {}) => go({ screen: 'log', exerciseId, ...(place.restFor ? { restFor: place.restFor } : {}), ...extra });
  const toList = () => go({ screen: 'list', ...(place.restFor ? { restFor: place.restFor } : {}) });
  const newId = state.newId;
  const toggle = (group: MuscleGroup) => setGroups(now => now.includes(group) ? now.filter(item => item !== group) : [...now, group]);

  async function suggestLess(item: plan.DraftExercise) {
    const { name } = item;
    if (!(await store.getState().saveTraining(withAvoided(store.getState().data.training, name, true))).ok) return;
    const now = latest.current;
    if (!now.draft) return;
    const { exercises: after } = swapOut(now.draft, item.id, data.history, wishesOf(store.getState().data)), swap = after.find(other => other.id === item.id);
    onPlace({ ...now, draft: { ...now.draft, exercises: after } }); setMarked({ name, before: now.draft.exercises, after }); setSheet(null);
    setSaid({ text: `Lift won’t suggest ${plan.nameInSentence(name)} again. ${swap ? `${swap.name} takes its place.` : 'It is off this list.'}` });
  }
  async function suggestAgain(name: string) {
    return (await store.getState().saveTraining(withAvoided(store.getState().data.training, name, false))).ok;
  }
  async function undoMark({ name, before, after }: NonNullable<typeof marked>) {
    if (!(await suggestAgain(name))) return;
    const now = latest.current;
    if (now.draft?.exercises !== after) return;
    onPlace({ ...now, draft: { ...now.draft, exercises: before } }); heading.current?.focus({ preventScroll: true });
  }
  async function start() {
    if (!draft?.exercises.length) return;
    const result = await store.getState().startPlanned({ name: draft.name, unit: draft.unit, exercises: draft.exercises.map(item => { const copy: Omit<plan.DraftExercise, 'id'> & { id?: string } = { ...item }; delete copy.id; return copy; }) });
    const started = store.getState().data.active;
    if (result.ok && started) { rememberUsualSets(scope, draft, started.exercises); rememberLeftOut(scope, draft, started); }
    if (result.ok && started) go({ screen: 'log', exerciseId: started.exercises[0].id });
  }
  async function saveSet(weight: number, amount: number) {
    if (!active || !exercise) return;
    const key = entryKey(exercise), entry = entries[key];
    const kind = entry?.kind ?? 'regular', rpe = entry?.rpe ?? undefined;
    if (editing) {
      if (!(await store.getState().updateSet(exercise.id, editing.id, amount, weight, editing.kind, entry ? entry.rpe : undefined)).ok) return;
      keep(key, undefined);
      if (plan.isFull(exercise)) toList(); else openExercise(exercise.id);
      return;
    }
    const tried = pending.current;
    const id = tried !== null && !active.exercises.some(item => item.sets.some(set => set.id === tried)) ? tried : newId();
    pending.current = id;
    const result = await store.getState().addSet(exercise.id, amount, weight, kind, rpe, id);
    if (!result.ok) return;
    pending.current = null;
    const now = store.getState().data.active;
    if (!now) return;
    keep(key, undefined);
    const next = plan.afterSet(now, exercise.id, kind), setId = result.id ?? id;
    const to = next.exerciseId;
    if (next.rest) {
      const lead = now.exercises.find(item => item.id === (to ?? exercise.id))!;
      rest.current?.startForExercise(restSettings.getChosen(exercise.name) ?? plan.usualRest(exercise), lead.name);
    } else rest.current?.stop();
    go({ screen: to ? 'log' : 'list', ...(to ? { exerciseId: to, ...(next.rest ? { restFor: { exerciseId: to, saved: { exerciseId: exercise.id, setId } } } : {}) } : {}) });
  }
  function entryKey(item: WorkoutExercise) { return editing ? `set:${editing.id}` : `${item.id}:${item.sets.length}:${item.timed === true}:${item.bodyweight === true}`; }

  const scene = ((): BodyScene => {
    if (screen === 'pick') return { frame: turned ? 'allBack' : 'all', lights: groups.flatMap(group => plan.GROUP_LIGHTS[group]) };
    if (screen === 'choose') return suggested.why === 'first' ? WHOLE_BODY : { frame: 'all', lights: suggested.why === 'plan' ? suggested.groups.flatMap(group => plan.GROUP_LIGHTS[group]) : sceneFor(suggested.last!.exercises).lights };
    if (screen === 'sum' && active) return { frame: 'all', lights: sceneFor(active.exercises.filter(item => item.sets.length)).lights };
    if (exercise) return sceneFor([exercise]);
    const listed = active?.exercises ?? draft?.exercises;
    return listed ? sceneFor(listed) : WHOLE_BODY;
  })();
  const miniRest = seconds > 0 && !resting && screen !== 'sum' && <p className="lift-mini"><span>Rest</span> <b>{clockText(seconds)}</b></p>;
  const bar = (back: { label: string; to: () => void } | null, right?: ReactNode) => <div className="lift-bar">
    {back ? <button type="button" data-app-back className="lift-icon lift-back" aria-label={back.label} onClick={back.to}><ChevronLeftIcon aria-hidden="true" width="26" height="26" /></button> : <span />}
    <div className="lift-bar-end">{miniRest}{right}</div>
  </div>;

  function body(): ReactNode {
    if (!state.loaded) return <>{bar({ label: 'Back to Home', to: onHome })}<h1 ref={heading} tabIndex={-1}>Lift</h1><p className="lift-dim">{state.busy ? 'Opening your workouts…' : 'Your workouts could not be opened.'}</p></>;
    if (screen === 'choose') return choose();
    if (screen === 'pick') return <>
      {bar({ label: 'Back', to: () => go(LIFT_START) }, <>
        <div className="lift-units" role="group" aria-label="Weight unit">{(['kg', 'lb'] as const).map(value => <button key={value} type="button" aria-pressed={unit === value} onClick={() => setUnit(value)}>{value}</button>)}</div>
        <button type="button" className="lift-icon" aria-label="Turn the body around" aria-pressed={turned} onClick={() => setTurned(!turned)}><UpdateIcon aria-hidden="true" width="22" height="22" /></button></>)}
      <h1 ref={heading} tabIndex={-1} aria-live="polite">{plan.dayName(groups) || 'Tap your muscles'}</h1>
      <BodySlot onTap={toggle} />
      <div className="lift-foot">
        <div className="lift-chips" role="group" aria-label="Muscles">{plan.GROUPS.map(group => <button key={group} type="button" aria-pressed={groups.includes(group)} onClick={() => toggle(group)}>{plan.GROUP_NAMES[group]}</button>)}</div>
        <button type="button" className="lift-go" disabled={!groups.length} onClick={() => openDraft(draftForMuscles(groups, unit, data.history, newId, wishes))}>Build workout</button>
        <div className="lift-links"><button type="button" className="lift-quiet" onClick={() => openDraft({ name: 'Workout', unit, exercises: [] })}>Start with an empty list</button></div>
      </div>
    </>;
    if (screen === 'saved') return <>
      {bar({ label: 'Back', to: () => go(LIFT_START) })}
      <BodySlot />
      <div className="lift-foot lift-foot--list"><h1 ref={heading} tabIndex={-1}>My workouts</h1>
        <ul role="list" className="lift-list">{planDays(data.training?.plan).map(day => <li key={`plan:${day.name}`}><button type="button" className="lift-option" onClick={() => openDraft(planOf(day))}>
          <span><b>{day.name}</b><small>In your plan</small></span><ChevronRightIcon aria-hidden="true" width="22" height="22" /></button></li>)}{(data.routines ?? []).map(routine => <li key={routine.id}><button type="button" className="lift-option" onClick={() => openDraft(plan.draftFromRoutine(routine, newId))}>
          <span><b>{routine.name}</b><small>{routine.exercises.map(item => item.name).join(', ')}</small></span><ChevronRightIcon aria-hidden="true" width="22" height="22" /></button></li>)}</ul>
        <div className="lift-links"><button type="button" className="lift-quiet" onClick={onRoutines}>Edit my workouts</button></div>
      </div>
    </>;
    if (screen === 'sum' && active) return <>{bar({ label: 'Back to the workout', to: toList })}<WorkoutDone store={store} workout={active} disabled={disabled} heading={heading} onFinished={onFinished} /></>;
    if (exercise && active) {
      const previous = lastTime(data, exercise, active.unit, active.startedAt), key = entryKey(exercise);
      const entry = entries[key] ?? firstEntry(exercise, editing, previous, active);
      const saved = place.restFor?.saved, from = saved && active.exercises.find(item => item.id === saved.exerciseId), done = from?.sets.find(set => set.id === saved!.setId);
      const link = editing ? { workoutId: active.id, exerciseId: exercise.id, setId: editing.id } : resting && from && done ? { workoutId: active.id, exerciseId: from.id, setId: done.id } : null;
      const top = bar({ label: 'Back to all exercises', to: toList }, link && <button type="button" className="lift-film" disabled={disabled} onClick={() => onCheckForm(link)}><VideoIcon aria-hidden="true" width="22" height="22" />Check form</button>);
      if (resting) return <>{top}<BodySlot />
        <div className="lift-foot">
          <h1 ref={heading} tabIndex={-1} className="sr-only">Rest</h1>
          <p className="lift-clock" role="timer" aria-label="Rest time remaining">{clockText(seconds)}</p>
          <div className="lift-next"><span className="lift-dim">{exercise.targetSets === undefined ? `Next, set ${plan.regularCount(exercise) + 1}` : `Next, set ${plan.regularCount(exercise) + 1} of ${exercise.targetSets}`}</span>
            <div><b>{exercise.name}</b><b>{setText(exercise, Number(entry.weight) || 0, Number(entry.amount) || 0, active.unit)}</b></div></div>
          {from && done && <button type="button" className="lift-saved" disabled={disabled} onClick={() => openExercise(from.id, { setId: done.id })}>
            <span>{done.kind === 'warmup' ? 'Warm-up' : `Set ${from.sets.filter(set => set.kind !== 'warmup').indexOf(done) + 1}`} saved, {loggedText(from, done, active.unit)}</span><b>Edit</b></button>}
          <div className="lift-three">
            <button type="button" aria-label="15 seconds less" onClick={() => rest.current?.adjust(-15)}>−15 s</button>
            <button type="button" aria-label="15 seconds more" onClick={() => rest.current?.adjust(15)}>+15 s</button>
            <button type="button" onClick={() => rest.current?.stop()}>Skip rest</button></div>
          <div className="lift-links"><button type="button" className="lift-quiet" onClick={toList}><ChevronUpIcon aria-hidden="true" width="20" height="20" />All exercises</button></div>
        </div></>;
      return <>{top}<SetLogger key={`${exercise.id}:${editing?.id ?? exercise.sets.length}`} store={store} workout={active} exercise={exercise} set={editing} previous={previous} entry={entry}
        onEntry={next => keep(key, next)} disabled={disabled} restSettings={restSettings}
        onSave={(weight, amount) => { void saveSet(weight, amount); }} onList={toList} onAnother={() => openExercise(exercise.id)} heading={heading} /></>;
    }
    return list();
  }

  function choose(): ReactNode {
    const { why, last: before } = suggested, { last } = plan.workoutOffers(data.history, today);
    const ago = before && agoText(before.finishedAt!, today);
    const note = suggested.dayOff ?? suggested.reasons[0] ?? (why === 'plan' ? ago ? `Next in your plan, last done ${ago}` : 'Next in your plan' : why === 'turn' ? `Up next, last done ${ago}` : why === 'again' ? `Repeat it, done ${ago}` : 'A good first workout');
    const option = (key: string, title: string, note: string, act: () => void) => <button key={key} type="button" className="lift-option" onClick={act}>
      <span><b>{title}</b><small>{note}</small></span><ChevronRightIcon aria-hidden="true" width="24" height="24" /></button>;
    return <>
      {bar({ label: 'Back to Home', to: onHome }, <button type="button" className="lift-film" onClick={onFullForm}>Full form</button>)}
      <h1 ref={heading} tabIndex={-1} className="sr-only">Lift</h1>
      <BodySlot />
      <div className="lift-foot">
        <button type="button" className="lift-pick" onClick={() => openDraft(suggested.draft(unit, newId))}><span><b>{suggested.name}</b><small>{note}</small></span><ChevronRightIcon aria-hidden="true" width="26" height="26" /></button>
        {/* The plan's day is often the last workout too. A last time with other exercises is still worth offering. */}
        {last && why !== 'again' && !sameExercises(last.exercises, suggested.draft(unit, newId).exercises) && option('last', `Repeat ${last.name}`, `Done ${agoText(last.finishedAt!, today)}`, () => openDraft(plan.draftFromWorkout(last, newId)))}
        {option('new', 'Start new', 'Tap the muscles you want', () => { setGroups([]); setTurned(false); go({ screen: 'pick' }); })}
        {(why === 'plan' || !!data.routines?.length) && option('saved', 'My workouts', [why === 'plan' && 'Your plan', data.routines?.length && `${data.routines.length} saved by you`].filter(Boolean).join(', '), () => go({ screen: 'saved' }))}
      </div>
    </>;
  }

  function list(): ReactNode {
    const items = active?.exercises ?? draft?.exercises ?? [], listUnit = active?.unit ?? draft?.unit ?? unit, name = active?.name ?? draft?.name ?? 'Workout';
    const rows = items.map((item): ListRow => {
      const live: WorkoutExercise = { ...item, sets: (item as WorkoutExercise).sets ?? [] };
      const previous = lastTime(data, item, listUnit, active?.startedAt ?? today), next = plan.suggestedSet(live, previous, listUnit), count = plan.regularCount(live);
      const known = live.sets.length > 0 || previous.length > 0 || item.targetWeight !== undefined, amount = `${next.amount}${item.timed ? ' s' : ''}`;
      return { id: item.id, name: item.name, done: plan.isDone(live), ...(item.superset !== undefined ? { superset: item.superset } : {}),
        plan: count ? item.targetSets ? `${count} of ${item.targetSets}` : countOf(count, 'set') : item.targetSets ? `${item.targetSets} × ${amount}` : '',
        weight: !known || (item.bodyweight && !next.weight) ? '' : `${item.bodyweight && next.weight > 0 ? '+' : ''}${plainNumber(next.weight).replace('-', '−')} ${listUnit}` };
    });
    const main = items[0], best = main && plan.bestWeight(data, main, listUnit);
    const before = [...data.history].filter(workout => workout.name === name).sort((a, b) => b.finishedAt! - a.finishedAt!)[0];
    const days = before && plan.daysBetween(before.finishedAt!, today);
    const next = active && plan.nextExercise(active), begun = !!active?.exercises.some(item => item.sets.length);
    return <>
      {bar(active ? { label: 'Back to Home', to: onHome } : { label: 'Back', to: () => go(place.from && place.from !== 'list' ? { screen: place.from } : LIFT_START) })}
      <h1 ref={heading} tabIndex={-1}>{name}</h1>
      {draft?.note && <p className="lift-dim">{draft.note}</p>}
      {marked && draft?.exercises === marked.after && <p className="lift-marked"><span>Lift won’t suggest {plan.nameInSentence(marked.name)} again.</span>
        <button type="button" disabled={disabled} onClick={() => { void undoMark(marked); }}>Undo</button></p>}
      <div className="lift-split"><BodySlot />
        {(days !== undefined || best !== undefined) && <dl className="lift-stats">
          {days !== undefined && <div><dd>{days === 0 ? 'Today' : <>{days} <small>{days === 1 ? 'day' : 'days'}</small></>}</dd><dt>{days === 0 ? 'Last done' : 'Since last time'}</dt></div>}
          {best !== undefined && <div><dd>{plainNumber(best)} <small>{listUnit}</small></dd><dt>Best {plan.nameInSentence(main.name)}</dt></div>}
        </dl>}
      </div>
      <div className="lift-foot lift-foot--list">
        <ExerciseList rows={rows} disabled={disabled} onAdd={() => setSheet({ kind: 'add' })}
          onOpen={id => {
            if (!active) { setSheet({ kind: 'plan', id }); return; }
            const item = active.exercises.find(other => other.id === id)!;
            openExercise(id, plan.isFull(item) ? { setId: item.sets.filter(set => set.kind !== 'warmup').at(-1)!.id } : {});
          }}
          onOrder={ids => {
            if (active) void store.getState().orderExercises(ids);
            else changeDraft(ids.map(id => draft!.exercises.find(item => item.id === id)!));
          }} />
        {active ? <div className="lift-pair-buttons">
          {begun && <button type="button" className={next ? 'lift-second' : 'lift-go'} disabled={disabled} onClick={() => go({ screen: 'sum' })}>{next ? 'Finish' : 'Finish workout'}</button>}
          {next && <button type="button" className="lift-go" disabled={disabled} onClick={() => openExercise(next.id)}>{begun ? 'Next exercise' : 'Start first set'}</button>}
        </div> : <button type="button" className="lift-go" disabled={disabled || !items.length} onClick={() => { void start(); }}>Start workout</button>}
        {active && <div className="lift-links">
          <button type="button" className="lift-quiet" onClick={onFullForm}>Full form</button>
          <button type="button" className="lift-quiet" disabled={disabled} onClick={async () => {
            if (begun && !window.confirm('Discard this workout and its logged sets?')) return;
            if ((await store.getState().discardWorkout()).ok) go(LIFT_START);
          }}>Discard workout</button></div>}
      </div>
      {sheet?.kind === 'add' && <ExerciseChooser data={data} groups={plan.groupsOf(items)} have={items.map(item => item.name)} onClose={() => setSheet(null)}
        onChoose={async chosen => {
          const planned = plan.plannedExercise(chosen, data.history);
          if (!active) { changeDraft([...draft!.exercises, { ...planned, id: newId() }]); setSheet(null); }
          else if ((await store.getState().placeExercise(planned)).ok) setSheet(null);
        }} />}
      {draft && sheet?.kind === 'plan' && planSheet(sheet.id)}
      {draft && sheet?.kind === 'swap' && <ExerciseChooser data={data} groups={plan.groupsOf(items)} have={items.map(item => item.name)} swapping={items.find(item => item.id === sheet.id)?.name}
        onClose={() => setSheet(null)} onChoose={chosen => {
          changeDraft(draft.exercises.map(item => item.id === sheet.id ? { ...plan.plannedExercise(chosen, data.history, item.targetSets), id: item.id, ...(item.superset !== undefined ? { superset: item.superset } : {}) } : item));
          setSheet(null);
        }} />}
    </>;
  }

  /** Sets, reps, swap or remove for one exercise, before the workout starts. */
  function planSheet(id: string): ReactNode {
    const item = draft!.exercises.find(other => other.id === id);
    if (!item) return null;
    const change = (next: Partial<plan.DraftExercise>) => changeDraft(draft!.exercises.map(other => other === item ? { ...other, ...next } : other));
    const sets = item.targetSets ?? 3, size = item.timed ? 5 : 1, amount = (item.timed ? item.targetSeconds : item.targetReps) ?? (item.timed ? 45 : 10);
    return <LiftSheet title={item.name} onClose={() => setSheet(null)}>{state.error && <p role="alert" className="lift-problem">{state.error}</p>}<div className="lift-rows">
      <Stepper label="Sets" what="sets" text={String(sets)} atLeast={sets <= 1} atMost={sets >= 20} onStep={by => change({ targetSets: sets + by })} />
      <Stepper label={item.timed ? 'Seconds' : 'Reps'} what={item.timed ? 'time' : 'reps'} text={String(amount)} atLeast={amount <= size} atMost={amount >= 600}
        onStep={by => change(item.timed ? { targetSeconds: amount + by * size } : { targetReps: amount + by })} />
      <button type="button" className="lift-row" onClick={() => setSheet({ kind: 'swap', id })}><span>Swap exercise</span><ChevronRightIcon aria-hidden="true" width="20" height="20" /></button>
      {isAvoided(item.name, data.training?.avoid) ? <button type="button" className="lift-row" disabled={disabled} onClick={() => { void suggestAgain(item.name); }}><span>Suggest this again</span></button>
        : <button type="button" className="lift-row" disabled={disabled} onClick={() => { void suggestLess(item); }}><span>Don’t suggest this</span></button>}
      <button type="button" className="lift-row is-danger" onClick={() => { changeDraft(plan.withoutExercise(draft!.exercises, id)); setSheet(null); }}>Remove exercise</button>
    </div></LiftSheet>;
  }

  useBodyScene(scene);
  return <div className="lift-screen" data-screen={resting ? 'rest' : screen} data-crop={/^legs/.test(scene.frame) || undefined}>
    <LiveStatus message={said.text} repeat={said} className="sr-only" />
    {body()}
  </div>;
}
