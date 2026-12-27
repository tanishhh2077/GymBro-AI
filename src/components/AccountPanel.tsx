import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useStore } from 'zustand';
import type { Account, AccountService } from '@/core/accountService';
import { hasSyncConflicts, mergeWorkoutSync, syncRemovalCount, syncRemovals, syncReplacementList, type GoalSyncConflict, type SyncChoice, type SyncConflict, type SyncConflictLists,
  type SyncPreview, type SyncRemovals, type SyncReplacements } from '@/core/workoutSync';
import { mergeWorkoutBackup, type WorkoutBackup, type BackupMerge } from '@/core/workoutBackup';
import type { Workout, WorkoutData, WorkoutGoal, WorkoutRoutine } from '@/types/workout';
import type { WorkoutRepository } from '@/store/workoutRepository';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import { BodyNoteConflicts } from './BodyNoteConflicts';
import { bodyEntryDate, bodyEntryValues, bodyNotePreview } from './bodyText';
import { plannedTarget } from './plannedTarget';
import { distinctTitles, reuseLastTitles } from './distinctTitles';
import { countOf, unbroken } from './trainingDetailText';
import { groupLabel, weightParts } from './weightText';
import { LiveStatus } from './LiveStatus';
import { useKeepFocusThroughSave } from './useKeepFocusThroughSave';

interface Props { service: AccountService | null; account: Account | null; store: WorkoutStore; guest: WorkoutRepository }
const inputClass = 'mt-2 w-full rounded-lg border border-white/15 bg-ink-900 px-3 py-2 text-base text-white disabled:opacity-60';
/** One side of a sync conflict; shows every synced field so versions differing only in notes or targets are distinguishable. */
export function RecordVersion({ value }: { value: Workout | WorkoutRoutine | null }) {
  if (!value) return <p className="text-sm text-slate-400">Deleted</p>;
  return <div className="space-y-2 break-words text-sm text-slate-300">
    <p>{value.name} · {value.unit}{'finishedAt' in value ? value.finishedAt === null ? ' · Active' : ' · Completed' : ' · Routine'}</p>
    {'note' in value && value.note && <p className="whitespace-pre-wrap">Note: {value.note}</p>}
    <ul role="list" className="space-y-2">{value.exercises.map(exercise => <li key={exercise.id}>
      <span className="font-medium">{exercise.name}</span>
      {exercise.bodyweight && <span> · Bodyweight</span>}
      {exercise.superset && <span> · Superset {exercise.superset}</span>}
      {'sets' in exercise && <span> · {exercise.sets.length ? exercise.sets.map(set => `${set.kind === 'warmup' ? 'Warm-up' : 'Regular'} ${set.reps} reps × ${weightParts(set.weight, value.unit, exercise.bodyweight === true, { inSentence: true }).text}${set.rpe !== undefined ? ` RPE ${set.rpe}` : ''}`).join(', ') : 'No logged sets'}</span>}
      {'sets' in exercise && plannedTarget(exercise, value.unit) && <span> · Planned: {plannedTarget(exercise, value.unit)}</span>}
      {!('sets' in exercise) && <span> · {exercise.targetSets ?? '—'} sets / {exercise.targetReps ?? '—'} reps{exercise.targetWeight !== undefined ? ` / ${weightParts(exercise.targetWeight, value.unit, exercise.bodyweight === true).text}` : ''} planned</span>}
    </li>)}</ul>
  </div>;
}
/** One side of a goal conflict, with every synced goal field. */
export function GoalVersion({ value }: { value: WorkoutGoal | null }) {
  if (!value) return <p className="text-sm text-slate-400">Deleted</p>;
  return <p className="break-words text-sm text-slate-300">{groupLabel(value)} · {value.reps} {value.reps === 1 ? 'rep' : 'reps'} × {weightParts(value.weight, value.unit, value.bodyweight === true, { inSentence: true }).text}
    {' '}· Created {new Date(value.createdAt).toLocaleDateString()}</p>;
}
/**
 * Two goals can share an exercise name in different units or bodyweight settings, so a goal conflict is titled by its exact
 * group; when one side moved the goal to another group, both groups are named.
 */
function goalConflictTitle(conflict: { device: WorkoutGoal | null; cloud: WorkoutGoal | null }): string {
  const groups = [...new Set([conflict.device, conflict.cloud].flatMap(value => value ? [groupLabel(value)] : []))];
  return `Goal conflict · ${groups.join(' or ')}`;
}
/**
 * Titles for every listed goal conflict. A goal deleted on one side and another goal moved into its group on the other
 * leave two conflicts that each name only that group, so titles that still match add the target, then the creation
 * date, of this phone's version (the cloud's when this phone deleted it).
 */
function goalConflictTitles(conflicts: readonly GoalSyncConflict[]): string[] {
  // One formatter for the list: toLocaleDateString builds a new one for every call. It uses the person's locale, as
  // that did.
  const date = new Intl.DateTimeFormat();
  return distinctTitles(conflicts.map(conflict => {
    // A `goal-key/` conflict (often revealed by an earlier choice) is two separate goals for one exercise group,
    // not one goal edited twice, so its title names the whole group to tell it from the conflict that revealed it.
    const goal = (conflict.device ?? conflict.cloud)!;
    return { title: conflict.key.startsWith('goal-key/') ? `Two goals for one exercise · ${groupLabel(goal)}` : goalConflictTitle(conflict),
      details: [`${countOf(goal.reps, 'rep')} × ${weightParts(goal.weight, goal.unit, goal.bodyweight === true, { inSentence: true }).text}`,
        `created ${date.format(goal.createdAt)}`] };
  }));
}
/**
 * Titles for every listed workout and routine conflict. Two records can share a name, and a workout started from a
 * routine often takes its name, so titles that still match add details of this phone's version (the cloud's when this
 * phone deleted it): a workout's completion date in the removal list's style, then its start time (with its date when
 * that differs); a routine's exercise count, then its first exercise, both shown in its version box.
 */
const isWorkout = (record: Workout | WorkoutRoutine): record is Workout => 'startedAt' in record;
function recordConflictTitles(conflicts: readonly SyncConflict[]): string[] {
  // Two formatters for the list: toLocaleDateString and toLocaleTimeString build a new one for every call. Both use the
  // person's locale, as those did.
  const dateFormat = new Intl.DateTimeFormat();
  const clockFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const date = (time: number) => dateFormat.format(time);
  const clock = (time: number) => unbroken(clockFormat.format(time));
  // A workout that ran past midnight would otherwise read as starting after it was completed.
  const started = (start: number, end: number) => date(start) === date(end) ? `started ${clock(start)}`
    : `started ${date(start)} at ${clock(start)}`;
  return distinctTitles(conflicts.map(conflict => {
    const record = (conflict.device ?? conflict.cloud)!;
    const details = isWorkout(record)
      ? record.finishedAt === null ? [`active, started ${date(record.startedAt)}`, `at ${clock(record.startedAt)}`]
        : [`completed ${date(record.finishedAt)}`, started(record.startedAt, record.finishedAt)]
      : [`routine with ${countOf(record.exercises.length, 'exercise')}`, ...record.exercises.slice(0, 1).map(exercise => `starts with ${exercise.name}`)];
    return { title: `Conflict · ${conflict.name}`, details };
  }));
}
function counts(data: WorkoutData): string {
  return `${countOf(data.history.length, 'completed workout')}, ${countOf(data.routines?.length ?? 0, 'routine')} and ${countOf(data.goals?.length ?? 0, 'goal')}`;
}
/** Names at most this many records in each list so the preview stays short; the summary still counts every one. */
const REMOVALS_NAMED = 5;
const amount = (count: number, one: string, many: string) => count ? [`${count} ${count === 1 ? one : many}`] : [];
const joinWithAnd = (parts: string[]) => parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
// Each detail stays on one line; a note is free text, so it alone may wrap.
type RecordRow = { key: string; kind: string; name: string; details?: string[]; note?: string };
/** Rows are built only for the records named, since a reset can remove thousands. */
function recordRows(records: SyncRemovals): (() => RecordRow)[] {
  const date = (time: number) => new Date(time).toLocaleDateString();
  const active = records.active;
  return [
    ...(active ? [() => ({ key: `active/${active.id}`, kind: 'Active workout', name: active.name, details: [`started ${date(active.startedAt)}`] })] : []),
    ...records.workouts.map(item => () => ({ key: `workout/${item.id}`, kind: 'Workout', name: item.name, details: [`completed ${date(item.finishedAt!)}`] })),
    ...records.routines.map(item => () => ({ key: `routine/${item.id}`, kind: 'Routine', name: item.name })),
    ...records.goals.map(item => () => ({ key: `goal/${item.id}`, kind: 'Goal', name: groupLabel(item),
      details: [`${countOf(item.reps, 'rep')} × ${weightParts(item.weight, item.unit, item.bodyweight === true, { inSentence: true }).text}`] })),
    ...records.bodyEntries.map(item => () => ({ key: `body/${item.id}`, kind: 'Body entry', name: bodyEntryDate(item.date), details: bodyEntryValues(item),
      note: item.note && bodyNotePreview(item.note) })),
    ...records.exerciseNotes.map(name => () => ({ key: `note/${name}`, kind: 'Exercise note', name })),
  ];
}
/** The first records of one list, named by kind, then how many more the list holds. */
function RecordRows({ labelledBy, records, total }: { labelledBy: string; records: SyncRemovals; total: number }) {
  return <>
    {/* Tailwind removes list markers, and iOS VoiceOver then stops announcing a list without this role. */}
    <ul role="list" aria-labelledby={labelledBy} className="divide-y divide-white/10 text-sm text-slate-300">{recordRows(records).slice(0, REMOVALS_NAMED).map(make => make()).map(row => <li key={row.key} className="break-words py-2">
      <span className="text-slate-400">{row.kind} · </span><span className="font-medium text-white">{row.name}</span>
      {row.details?.map(detail => <Fragment key={detail}> · <span className="whitespace-nowrap">{detail}</span></Fragment>)}
      {row.note && <> · <span>Note: {row.note}</span></>}
    </li>)}</ul>
    {total > REMOVALS_NAMED && <p className="text-sm text-slate-300">Plus {total - REMOVALS_NAMED} more.</p>}
  </>;
}
/**
 * Names the records Confirm sync deletes from this phone and those it replaces with the cloud's version, so an
 * unexpected loss is visible before confirming. `removals` is null while the choices give no result to confirm.
 * The summary stays one live paragraph in every state, so a choice that changes the outcome is announced.
 */
export function SyncRemovalList({ removals, replaced: replacedRecords }: { removals: SyncRemovals | null; replaced: SyncReplacements | null }) {
  const id = useId();
  const total = removals ? syncRemovalCount(removals) : 0;
  // Replacements come from the same merge as removals, so neither is shown without the other.
  const replacements = removals ? replacedRecords : null;
  const replaced = replacements ? syncRemovalCount(replacements) : 0;
  const kinds = removals ? [...amount(removals.active ? 1 : 0, 'active workout', 'active workouts'),
    ...amount(removals.workouts.length, 'completed workout', 'completed workouts'), ...amount(removals.routines.length, 'routine', 'routines'),
    ...amount(removals.goals.length, 'goal', 'goals'), ...amount(removals.bodyEntries.length, 'body entry', 'body entries'),
    ...amount(removals.exerciseNotes.length, 'exercise note', 'exercise notes')] : [];
  const replacing = replaced === 1 ? " It replaces 1 record on this phone with the cloud's version."
    : replaced ? ` It replaces ${replaced} records on this phone with the cloud's versions.` : '';
  const summary = !removals ? 'Confirm sync is unavailable until the problem above is resolved.'
    : total ? `Confirm sync deletes ${joinWithAnd(kinds)} from this phone.${replacing}`
    : replaced ? `Confirm sync deletes no records from this phone.${replacing}` : 'Confirm sync deletes nothing from this phone.';
  const changes = total + replaced;
  return <div className="space-y-2 border-t border-white/10 pt-4">
    {total > 0 && <h3 id={`${id}-removed`} className="text-sm font-semibold text-warn">Will be removed from this phone</h3>}
    <p aria-live="polite" className="text-sm text-slate-300">{summary}</p>
    {removals && total > 0 && <RecordRows labelledBy={`${id}-removed`} records={removals} total={total} />}
    {replacements && replaced > 0 && <>
      {/* This phone's versions are named, since those are the ones the lifter knows and the ones Confirm sync overwrites. */}
      <h3 id={`${id}-replaced`} className="pt-2 text-sm font-semibold text-warn">Will be replaced with the cloud's version</h3>
      <RecordRows labelledBy={`${id}-replaced`} records={replacements} total={replaced} />
    </>}
    {changes > 0 && <p className="text-sm text-slate-400">If you did not expect {changes === 1 ? 'this change' : 'these changes'}, cancel sync and export a backup from Backup and restore first.</p>}
  </div>;
}
export function AccountPanel({ service, account, store, guest }: Props) {
  const baseId = useId();
  const state = useStore(store);
  const [email, setEmail] = useState(''); const [sentTo, setSentTo] = useState(''); const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState<SyncPreview | null>(null);
  const [choices, setChoices] = useState<Record<string, SyncChoice>>({});
  const [copy, setCopy] = useState<{ backup: WorkoutBackup; revision: number; merge: BackupMerge } | null>(null);
  // Kept for the panel's lifetime, so a conflict choice reuses the titles of conflicts that hold the same records.
  const [recordTitlesFor] = useState(() => reuseLastTitles(recordConflictTitles));
  const [goalTitlesFor] = useState(() => reuseLastTitles(goalConflictTitles));
  const operation = useRef(0); const running = useRef(false);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const codeInputRef = useRef<HTMLInputElement | null>(null);
  const previewBtnRef = useRef<HTMLButtonElement | null>(null);
  const guestCopyBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevSentTo = useRef(sentTo);
  const pendingFocus = useRef<{ token: number; target: 'sync' | 'guest' } | null>(null);

  useEffect(() => () => { operation.current++; pendingFocus.current = null; }, []);

  // A layout effect declared before useKeepFocusThroughSave runs first, so the hook finds focus placed and leaves it:
  // the pressed button survives a sent code as Verify email code, and focusing it first would be announced.
  useLayoutEffect(() => {
    if (sentTo && !prevSentTo.current) {
      codeInputRef.current?.focus();
    } else if (!sentTo && prevSentTo.current) {
      emailInputRef.current?.focus();
    }
    prevSentTo.current = sentTo;
  }, [sentTo]);

  async function run(job: (token: number) => Promise<string>) {
    if (running.current) return;
    running.current = true; const token = ++operation.current;
    pendingFocus.current = null;
    setBusy(true); setError(''); setNotice('');
    try { const message = await job(token); if (operation.current === token) setNotice(message); }
    catch (failure) { if (operation.current === token) setError(failure instanceof Error ? failure.message : 'The action could not be completed. Try again.'); }
    finally { running.current = false; if (operation.current === token) setBusy(false); }
  }
  // App returns focus after a workout store save; a sign-in, preview or guest read disables the pressed button too, but
  // only this panel knows it is busy, so a button that survives its request gets focus back here.
  useKeepFocusThroughSave(busy);
  const disabled = busy || state.busy || !state.loaded || state.needsReload;
  // Wait for React to commit both the panel and store busy states before focusing.
  useEffect(() => {
    const request = pendingFocus.current;
    if (disabled || !request) return;
    pendingFocus.current = null;
    if (request.token !== operation.current) return;
    const target = request.target === 'sync' ? previewBtnRef.current : guestCopyBtnRef.current;
    if (target && !target.disabled) target.focus();
  });
  const current = preview?.localRevision === state.data.revision ? preview : null;
  let merged: ReturnType<typeof mergeWorkoutSync> | undefined;
  let mergeError = '';
  // Every conflict stays listed with its selected radio, including one that only an earlier choice revealed.
  let listed: SyncConflictLists = { conflicts: [], goalConflicts: [], bodyConflicts: [], noteConflicts: [] };
  if (current) {
    try {
      merged = mergeWorkoutSync(current.base, state.data, current.remote.data, choices);
      listed = merged.listed;
    } catch (failure) {
      mergeError = failure instanceof Error ? failure.message : 'Preview sync again.';
      // The choices led to a result that cannot be saved; keep the choosers so a choice can be changed.
      try { listed = mergeWorkoutSync(current.base, state.data, current.remote.data).listed; }
      catch { /* The message above already explains why no preview is available. */ }
    }
  }

  const recordTitles = recordTitlesFor(listed.conflicts);
  const goalTitles = goalTitlesFor(listed.goalConflicts);

  function handleConflictKeyDown(key: string, event: React.KeyboardEvent<HTMLInputElement>) {
    if (disabled) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      setChoices(value => ({ ...value, [key]: 'cloud' }));
      const fieldset = event.currentTarget.closest('fieldset');
      fieldset?.querySelector<HTMLInputElement>('input[value="cloud"]')?.focus();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault();
      setChoices(value => ({ ...value, [key]: 'device' }));
      const fieldset = event.currentTarget.closest('fieldset');
      fieldset?.querySelector<HTMLInputElement>('input[value="device"]')?.focus();
    }
  }

  function submitCode(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      if (!service) throw new Error('Accounts are not configured.');
      if (sentTo) { await service.verifyCode(sentTo, code); return 'Signed in.'; }
      await service.sendCode(email); setSentTo(email.trim()); return 'Check your email for a sign-in code.';
    });
  }
  return <div className="max-w-2xl space-y-6">
    <div><h1 className="text-3xl font-bold text-white">Account and sync</h1>
      <p className="mt-2 text-sm text-slate-400">Use guest mode or sign in to sync your workout records across devices.</p></div>
    <p className="text-sm text-slate-400">Sync includes workout logs, routines, goals, body log and exercise notes. Video processing stays on your device.</p>
    {error && <p role="alert" className="break-words text-sm text-warn">{error}</p>}
    <p role="status" aria-live="polite" className="text-sm text-accent">{busy ? 'Working…' : notice}</p>
    {!service ? <div className="card p-5"><h2 className="font-semibold text-white">Accounts are not configured</h2>
      <p className="mt-2 text-sm text-slate-400">Guest workouts are available. The app owner needs to connect Supabase using the account setup instructions.</p></div> :
      !account ? <form aria-label="Sign in" onSubmit={submitCode} className="space-y-4">
        <label htmlFor={`${baseId}-email`} className="block text-sm text-slate-300">Email address
          <input ref={emailInputRef} id={`${baseId}-email`} aria-label="Email address" type="email" autoComplete="email" maxLength={254} required disabled={busy || !!sentTo}
            className={inputClass} value={email} onChange={event => setEmail(event.target.value)} /></label>
        {sentTo && <label htmlFor={`${baseId}-code`} className="block text-sm text-slate-300">Email code
          <input ref={codeInputRef} id={`${baseId}-code`} aria-label="Email code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" minLength={6} maxLength={10} required
            disabled={busy} className={inputClass} value={code} onChange={event => setCode(event.target.value)} /></label>}
        <div className="flex flex-wrap gap-3"><button className="btn-primary" disabled={busy} type="submit">{sentTo ? 'Verify email code' : 'Send email code'}</button>
          {sentTo && <button className="btn-ghost" disabled={busy} type="button" onClick={() => { setSentTo(''); setCode(''); setError(''); setNotice(''); }}>Request another code</button>}</div>
        <p className="text-xs text-slate-500">Your guest library stays available when you sign out. Signing in opens a separate account library.</p>
      </form> : <>
        <section className="space-y-3 rounded-xl border border-white/10 p-4">
          <h2 className="break-words font-semibold text-white">Signed in as {account.email}</h2>
          <p className="text-sm text-slate-400">Workout edits save locally. Use Preview sync, review any conflicts, then Confirm sync to transfer records.</p>
          <div className="flex flex-wrap gap-3"><button ref={previewBtnRef} type="button" className="btn-primary" disabled={disabled} onClick={() => { void run(async () => {
            setPreview(null); setCopy(null); setChoices({}); const value = await store.getState().previewSync(service.cloud(account.id));
            setPreview(value); return 'Sync preview ready. Review the records before confirming.';
          }); }}>Preview sync</button>
          <button type="button" className="btn-ghost" disabled={disabled} onClick={() => {
            if (!window.confirm('Sign out and open the guest library? Account workouts stay saved on this device. Unsaved form fields will be cleared.')) return;
            void run(async () => { await service.signOut(); return 'Signed out.'; });
          }}>Sign out</button></div>
        </section>
        {/* Both stale-preview notices stay on the page, empty and out of the layout, so a change is announced. Neither
            speaks while this panel works: its own Confirm sync or guest copy changes the revision a render before it
            drops the preview it saved, which would warn falsely between "Working…" and the success message. */}
        <LiveStatus message={preview && !current && !busy ? 'Workouts changed after the preview. Preview sync again.' : ''} className="text-sm text-warn" />
        {current && <section aria-label="Sync preview" className="space-y-4 rounded-xl border border-white/10 p-4">
          <h2 className="font-semibold text-white">Sync preview</h2>
          <p className="text-sm text-slate-400">This device has {counts(state.data)}.
            {' '}Cloud has {counts(current.remote.data)}.</p>
          {mergeError && <p role="alert" className="break-words text-sm text-warn">{mergeError}</p>}
          {merged && <p className="text-sm text-slate-300">Merged result has {counts(merged.data)},
            {' '}and {merged.data.active ? 'one active workout' : 'no active workout'}.</p>}
          {listed.conflicts.map((conflict, index) => {
            const legendId = `${baseId}-record-conflict-${index}`;
            return (
              <fieldset key={conflict.key} role="radiogroup" aria-labelledby={legendId} className="min-w-0 space-y-3 rounded-lg border border-warn/30 p-3">
                <legend id={legendId} className="max-w-full break-words px-1 text-sm font-semibold text-white">{recordTitles[index]}</legend>
                {(['device', 'cloud'] as const).map(source => {
                  const inputId = `${legendId}-${source}`;
                  const detailsId = `${legendId}-${source}-details`;
                  const checked = choices[conflict.key] === source;
                  return (
                    <div key={source} className="space-y-2">
                      <label htmlFor={inputId} className="flex items-center gap-2 text-sm text-white">
                        <input id={inputId} type="radio" name={conflict.key} value={source} role="radio"
                          aria-checked={checked} aria-describedby={detailsId} disabled={disabled}
                          checked={checked} onChange={() => setChoices(value => ({ ...value, [conflict.key]: source }))}
                          onKeyDown={e => handleConflictKeyDown(conflict.key, e)} />
                        {source === 'device' ? 'Keep device version' : 'Keep cloud version'}
                      </label>
                      <div id={detailsId}><RecordVersion value={conflict[source]} /></div>
                    </div>
                  );
                })}
              </fieldset>
            );
          })}
          {listed.goalConflicts.map((conflict, index) => {
            const legendId = `${baseId}-goal-conflict-${index}`;
            return (
              <fieldset key={conflict.key} role="radiogroup" aria-labelledby={legendId} className="min-w-0 space-y-3 rounded-lg border border-warn/30 p-3">
                <legend id={legendId} className="max-w-full break-words px-1 text-sm font-semibold text-white">
                  {goalTitles[index]}</legend>
                {(['device', 'cloud'] as const).map(source => {
                  const inputId = `${legendId}-${source}`;
                  const detailsId = `${legendId}-${source}-details`;
                  const checked = choices[conflict.key] === source;
                  return (
                    <div key={source} className="space-y-2">
                      <label htmlFor={inputId} className="flex items-center gap-2 text-sm text-white">
                        <input id={inputId} type="radio" name={conflict.key} value={source} role="radio"
                          aria-checked={checked} aria-describedby={detailsId} disabled={disabled}
                          checked={checked} onChange={() => setChoices(value => ({ ...value, [conflict.key]: source }))}
                          onKeyDown={e => handleConflictKeyDown(conflict.key, e)} />
                        {source === 'device' ? 'Keep device goal' : 'Keep cloud goal'}
                      </label>
                      <div id={detailsId}><GoalVersion value={conflict[source]} /></div>
                    </div>
                  );
                })}
              </fieldset>
            );
          })}
          {/* This fieldset only disables the body and note choices together; each conflict inside has a visible title,
              so the group's own name is for screen readers, which otherwise announce an unnamed group. */}
          {(listed.bodyConflicts.length > 0 || listed.noteConflicts.length > 0) && <fieldset disabled={disabled} className="min-w-0">
            <legend className="sr-only">{listed.bodyConflicts.length === 0 ? 'Exercise note conflicts'
              : listed.noteConflicts.length === 0 ? 'Body log conflicts' : 'Body log and exercise note conflicts'}</legend>
            <BodyNoteConflicts bodyConflicts={listed.bodyConflicts} noteConflicts={listed.noteConflicts}
              choices={choices} onChoose={(key, choice) => setChoices(value => ({ ...value, [key]: choice }))} /></fieldset>}
          {/* Recomputed from the merge on every render, so each conflict choice updates it. It stays mounted through a
              merge error, so its live summary announces the outcome that a later choice restores. */}
          <SyncRemovalList removals={merged ? syncRemovals(state.data, merged.data) : null} replaced={merged ? syncReplacementList(state.data, merged.data) : null} />
          <div className="flex flex-wrap gap-3"><button type="button" className="btn-primary" disabled={disabled || !merged || hasSyncConflicts(merged)} onClick={() => { void run(async token => {
            const result = await store.getState().confirmSync(current, choices, service.cloud(account.id));
            setPreview(null);
            if (operation.current === token) pendingFocus.current = { token, target: 'sync' };
            if (!result.ok) throw new Error(result.message);
            return 'Sync complete. Workout records are saved on this device and in your account.';
          }); }}>Confirm sync</button>
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => {
              setPreview(null);
              previewBtnRef.current?.focus();
            }}>Cancel sync</button></div>
        </section>}
        <section className="space-y-3 border-t border-white/10 pt-5">
          <h2 className="font-semibold text-white">Bring guest records into this account</h2>
          <p className="text-sm text-slate-400">Preview a copy of this device’s guest workouts, routines, goals, body log and exercise notes. After copying, use sync to transfer them to your account.</p>
          <button ref={guestCopyBtnRef} type="button" className="btn-ghost" disabled={disabled} onClick={() => { void run(async () => {
            setCopy(null); setPreview(null);
            const revision = state.data.revision;
            const backup: WorkoutBackup = { format: 'gymbro-ai-workout-backup', version: 1, exportedAt: Date.now(), data: await guest.load() };
            const merge = mergeWorkoutBackup(state.data, backup, 'guest'); setCopy({ backup, revision, merge });
            return 'Guest copy preview ready.';
          }); }}>Preview guest copy</button>
          {copy && <div className="space-y-3 rounded-xl border border-white/10 p-4">
            {/* One summary names every kind of record the copy carries, so body entries and notes are not a separate list. */}
            <p className="text-sm text-slate-300">Add {countOf(copy.merge.addedWorkouts, 'completed workout')}, {countOf(copy.merge.addedRoutines, 'routine')},
              {' '}{countOf(copy.merge.addedGoals, 'goal')}, {countOf(copy.merge.addedBodyEntries, 'body entry', 'body entries')},
              {' '}{countOf(copy.merge.addedExerciseNotes, 'exercise note')} and {copy.merge.addedActive ? 'one active workout' : 'no active workout'}.
              {' '}Skip {countOf(copy.merge.duplicates, 'identical record')}.
              {copy.merge.skippedGoals > 0 && ` Skip ${countOf(copy.merge.skippedGoals, 'guest goal')} because this account already has a goal for that exercise.`}
              {copy.merge.skippedExerciseNotes > 0 && ` Skip ${countOf(copy.merge.skippedExerciseNotes, 'guest exercise note')}`
                + ' because this account already has a different note for that exercise.'}</p>
            <button type="button" className="btn-primary" disabled={disabled || copy.revision !== state.data.revision} onClick={() => { void run(async token => {
              const result = await store.getState().restoreBackup(copy.backup, copy.revision, 'guest');
              setCopy(null);
              if (operation.current === token) pendingFocus.current = { token, target: 'guest' };
              if (!result.ok) throw new Error(result.message); return 'Guest records copied into this account’s local library.';
            }); }}>Copy guest records</button>
            <LiveStatus message={copy.revision !== state.data.revision && !busy ? 'Workouts changed. Preview the guest copy again.' : ''} className="text-sm text-warn" />
          </div>}
        </section>
      </>}
  </div>;
}
