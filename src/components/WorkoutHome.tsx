import type { WorkoutData } from '@/types/workout';
import { ChevronRightIcon, PlusIcon, ReloadIcon } from '@radix-ui/react-icons';
import { Button } from './ui-button';
import { BackupReminder } from './BackupReminder';
import { LibraryCapacityNote } from './LibraryCapacityNote';

interface Props {
  data: WorkoutData; available: boolean; busy: boolean;
  onWorkout: () => void; onRoutines: () => void;
  onStartRoutine: (id: string) => void;
  onHistory: (id?: string) => void; onBackup: () => void;
  onRepeatLast?: (id: string) => void;
}

export function WorkoutHome({ data, available, busy, onWorkout, onRoutines, onStartRoutine, onHistory, onBackup, onRepeatLast }: Props) {
  const history = [...data.history].sort((a, b) => b.finishedAt! - a.finishedAt!);
  const routines = data.routines ?? [];
  return <div className="workout-landing">
    <header className="page-heading"><h1 tabIndex={-1}>Workout</h1><p>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p></header>
    <section aria-label="Quick start" className="quick-start">
      {data.active && <p className="mb-3 break-words text-sm text-slate-300">In progress · {data.active.name}</p>}
      <Button type="button" aria-label={data.active ? 'Resume workout' : 'Start workout'} className="w-full" disabled={!available || busy} onClick={onWorkout}>
        <PlusIcon />{data.active ? 'Resume workout' : 'Start workout'}
      </Button>
      {!data.active && <p className="mt-3 text-center text-xs text-slate-400">An empty session. Add exercises as you go.</p>}
    </section>
    <section aria-label="Saved routines" className="routine-section">
      <div className="section-title"><h2>Routines</h2><Button variant="ghost" size="sm" onClick={onRoutines}>Manage routines<ChevronRightIcon /></Button></div>
      {routines.length ? <ul className="routine-list">{routines.map(routine => <li key={routine.id}>
        <div className="routine-list__body"><h3>{routine.name}</h3><p>{routine.exercises.map(exercise => exercise.name).join(', ') || 'No exercises yet'}</p></div>
        <Button type="button" variant="secondary" size="sm" disabled={!available || busy || !!data.active} onClick={() => onStartRoutine(routine.id)}>Start routine<span className="sr-only"> {routine.name}</span></Button>
      </li>)}</ul> : <div className="routine-empty"><h3>Your exercises, in order.</h3><p>Save a routine once. Start a fresh workout from it next time.</p><Button variant="outline" disabled={!available || busy} onClick={onRoutines}><PlusIcon />Create a routine</Button></div>}
      {data.active && routines.length > 0 && <p className="mt-3 text-xs text-slate-400">Finish your active workout before starting a routine.</p>}
    </section>
    {available && history.length > 0 && <section aria-label="Last workout" className="last-session">
      <div className="section-title"><h2>Last workout</h2><Button variant="ghost" size="sm" onClick={() => onHistory()}>View workout history<ChevronRightIcon /></Button></div>
      <button className="last-session__row" type="button" onClick={() => onHistory(history[0].id)}><span><strong>{history[0].name}</strong><span>{new Date(history[0].finishedAt!).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · {history[0].exercises.length} exercises</span></span><ChevronRightIcon /></button>
      {onRepeatLast && !data.active && <Button variant="outline" className="w-full" disabled={busy} onClick={() => onRepeatLast(history[0].id)}><ReloadIcon />Repeat last workout</Button>}
    </section>}
    <BackupReminder showSettings={false} blocked={!available || busy} onBackup={async () => { onBackup(); return false; }} />
    {available && <LibraryCapacityNote data={data} />}
  </div>;
}
