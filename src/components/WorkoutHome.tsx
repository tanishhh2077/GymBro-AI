import type { WorkoutData } from '@/types/workout';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { WeeklyTrainingSummary } from './WeeklyTrainingSummary';
import { HelpCenter } from './HelpCenter';
import { BackupReminder } from './BackupReminder';
import { LibraryCapacityNote } from './LibraryCapacityNote';
import { AngleReviewIcon, DirectionIcon, TrainingGraphic } from './TrainingGraphic';

interface Props {
  data: WorkoutData; available: boolean; busy: boolean;
  onWorkout: () => void; onAnalyze: () => void; onHistory: (id?: string) => void;
  onRoutines: () => void;
  onProgress: () => void;
  onBackup: () => void;
  onBodyLog?: () => void;
  /** Starts a fresh workout from a finished one; the editor opens when it succeeds. */
  onRepeatLast?: (id: string) => void;
  appearance?: ReactNode;
  onAccount?: () => void;
  accountLabel?: string;
}
export function WorkoutHome({ data, available, busy, onWorkout, onAnalyze, onHistory, onRoutines, onProgress, onBackup, onBodyLog, onRepeatLast, appearance, onAccount, accountLabel }: Props) {
  const [helpOpen, setHelpOpen] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const wasHelpOpen = useRef(false);
  useLayoutEffect(() => {
    if (wasHelpOpen.current && !helpOpen) {
      heading.current?.focus({ preventScroll: true });
      if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
    }
    wasHelpOpen.current = helpOpen;
  }, [helpOpen]);
  if (helpOpen) return <HelpCenter onClose={() => setHelpOpen(false)} />;
  const sets = data.history.reduce((total, w) => total + w.exercises.reduce((n, e) => n + e.sets.length, 0), 0);
  const history = [...data.history].sort((a, b) => b.finishedAt! - a.finishedAt!);
  return <div className="home-layout">
    <div className="home-intro"><h1 ref={heading} tabIndex={-1} className="home-title outline-none">Your training.</h1>
      <p className="mt-2 text-slate-400">Log your workouts. Review your exercise video.</p></div>
    <div className="home-actions">
      <button type="button" aria-label={data.active ? 'Resume workout' : 'Start workout'} onClick={onWorkout}
        disabled={!available || busy} className="training-action">
        <span className="training-action__copy"><span className="training-action__title">{data.active ? 'Resume workout' : 'Start workout'}</span>
          <span className="training-action__description">{data.active ? data.active.name : 'Sets, reps and weights'}</span></span>
        <TrainingGraphic />
        <span className="training-action__direction"><DirectionIcon /></span>
      </button>
      <button type="button" aria-label="Analyze video" onClick={onAnalyze}
        className="analysis-action">
        <span className="analysis-action__icon"><AngleReviewIcon /></span>
        <span className="min-w-0 flex-1"><span className="block text-lg font-semibold text-white">Analyze video</span>
          <span className="mt-1 block text-sm text-slate-400">Exercise pose and angle review</span></span>
        <DirectionIcon />
      </button>
    </div>
    {available && onRepeatLast && !data.active && history.length > 0 && <button type="button" disabled={busy}
      aria-label="Repeat last workout" onClick={() => onRepeatLast(history[0].id)}
      className="flex w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-white/10 px-4 py-3 text-left transition hover:bg-white/5 disabled:opacity-50">
      <span className="min-w-0"><span className="block font-semibold text-white">Repeat last workout</span>
        <span className="block break-words text-sm text-slate-400">{history[0].name} · same exercises, no sets logged</span></span>
    </button>}
    {available && <section aria-labelledby="recent-workouts" className="home-section">
      <div className="home-section__heading"><h2 id="recent-workouts">Recent workouts</h2>
        {history.length > 0 && <button type="button" className="text-sm text-accent underline underline-offset-4" onClick={() => onHistory()}>View workout history</button>}</div>
      {!history.length ? <div className="home-empty"><p className="font-medium text-white">Your first workout starts here.</p>
        <p className="mt-1 text-sm text-slate-400">Your completed workouts will appear here. Start a workout to log your first set.</p></div> :
        <ul className="workout-ledger">{history.slice(0, 5).map(w => <li key={w.id}>
          <button type="button" onClick={() => onHistory(w.id)} className="workout-ledger__row">
            <span className="min-w-0 flex-1"><span className="block break-words font-semibold text-white">{w.name}</span><span className="mt-1 block text-sm text-slate-400">{new Date(w.finishedAt!).toLocaleDateString()} · {w.exercises.length} exercises</span></span>
            <span className="workout-ledger__date" aria-hidden="true"><span>{new Date(w.finishedAt!).toLocaleDateString(undefined, { month: 'short' })}</span>
              <strong>{new Date(w.finishedAt!).getDate()}</strong></span>
            <span className="text-slate-400"><span className="sr-only">View</span><DirectionIcon /></span>
          </button></li>)}</ul>}
    </section>}
    {available && <section className="home-section flex flex-wrap items-center justify-between gap-3" aria-label="Saved routines">
      <div><h2 className="text-lg font-semibold text-white">Your routines</h2>
        <p className="mt-1 text-sm text-slate-400">{data.routines?.length ?? 0} saved · exercise plans for a fresh workout</p></div>
      <button type="button" className="btn-ghost" disabled={busy} onClick={onRoutines}>Manage routines</button>
    </section>}
    {available && <WeeklyTrainingSummary data={data} />}
    {available && <section aria-label="Training totals" className="home-section space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold text-white">Training totals</h2>
        <button type="button" className="text-sm text-accent underline underline-offset-4" onClick={onProgress}>View progress</button>
      </div>
      <dl className="training-totals">
        <div><dt className="text-sm text-slate-400">Workouts saved</dt><dd className="mt-1 text-3xl font-semibold text-white">{data.history.length}</dd></div>
        <div><dt className="text-sm text-slate-400">Sets logged</dt><dd className="mt-1 text-3xl font-semibold text-white">{sets}</dd></div>
      </dl>
      <LibraryCapacityNote data={data} />
      {onBodyLog && <button type="button" className="home-link-row" disabled={!available || busy} onClick={onBodyLog}><span>Body log</span><DirectionIcon /></button>}
    </section>}
    <BackupReminder showSettings={false} blocked={!available || busy} onBackup={async () => { onBackup(); return false; }} />
    <section className="home-settings space-y-3">
      {appearance}
      {onAccount && <div className="space-y-2"><button type="button" className="btn-ghost" onClick={onAccount}>Account and sync</button>
        <p className="break-words text-xs text-slate-500">{accountLabel}</p></div>}
      <button type="button" className="home-link-row" onClick={onBackup}><span>Backup and restore</span><DirectionIcon /></button>
      <button type="button" className="home-link-row" onClick={() => setHelpOpen(true)}><span>Help</span><DirectionIcon /></button>
      <p className="text-xs leading-relaxed text-slate-500">Workout logs are saved on this device. Clearing this app or browser’s data removes them. Keep a backup file for recovery. Choose from 31 exercises for unvalidated pose and angle observations.</p>
    </section>
  </div>;
}
