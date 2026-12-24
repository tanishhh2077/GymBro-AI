import { useEffect, useId, useRef, useState } from 'react';
import type { WorkoutData } from '@/types/workout';
import { ArrowRightIcon, ChevronRightIcon, PlusIcon, ReloadIcon, VideoIcon } from '@radix-ui/react-icons';
import { Button } from './ui-button';
import { BackupReminder } from './BackupReminder';
import { LibraryCapacityNote } from './LibraryCapacityNote';
import { HomeWeek } from './HomeWeek';
import { countOf } from './trainingDetailText';

interface Props {
  data: WorkoutData; available: boolean; busy: boolean;
  onWorkout: () => void; onAnalyze: () => void; onProgress: () => void; onRoutines: () => void;
  onStartRoutine: (id: string) => void;
  onHistory: (id?: string) => void; onBackup: () => void;
  onRepeatLast?: (id: string) => void;
}

// A section's text link has no visible box, so its padding is pulled back into the gutter: its text starts under the
// heading when it wraps, and its chevron ends at the content edge like the rows below it.
const sectionLink = '-mx-3';

const todayText =() => new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

/** Today's date, kept current while Home stays open past midnight or returns from the background. */
function useTodayText() {
  const [text, setText] = useState(todayText);
  useEffect(() => {
    // An unchanged string does not re-render Home.
    const refresh = () => setText(todayText());
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  return text;
}

export function WorkoutHome({ data, available, busy, onWorkout, onAnalyze, onProgress, onRoutines, onStartRoutine, onHistory, onBackup, onRepeatLast }: Props) {
  const history = [...data.history].sort((a, b) => b.finishedAt! - a.finishedAt!);
  const routines = data.routines ?? [];
  const startDetail = useId(), analyzeDetail = useId(), routinesHeading = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const today = useTodayText();
  return <div className="workout-landing">
    <header className="page-heading"><h1 ref={heading} tabIndex={-1}>Workout</h1><p>{today}</p></header>
    <section aria-label="Quick start" className="quick-start">
      <button type="button" aria-label={data.active ? 'Resume workout' : 'Start workout'} aria-describedby={startDetail} className="training-start" disabled={!available || busy} onClick={onWorkout}>
        <span className="training-start__content">
          <span className="training-start__title">{data.active ? 'Resume workout' : 'Start workout'}</span>
          <span id={startDetail} className="training-start__detail">{data.active ? data.active.name : 'Add exercises as you go.'}</span>
        </span>
        <span className="training-start__icon" aria-hidden="true">{data.active ? <ArrowRightIcon /> : <PlusIcon />}</span>
      </button>
      {/* Laptop-width windows only (index.css): a phone in the gym leads with logging and has the Analyze tab. */}
      <button type="button" aria-label="Analyze video" aria-describedby={analyzeDetail} className="training-start training-start--analyze" onClick={onAnalyze}>
        <span className="training-start__content">
          <span className="training-start__title">Analyze video</span>
          <span id={analyzeDetail} className="training-start__detail">See joint angles on a clip.</span>
        </span>
        <span className="training-start__icon" aria-hidden="true"><VideoIcon /></span>
      </button>
    </section>
    {available && history.length > 0 && <HomeWeek data={data} onProgress={onProgress} />}
    <section aria-labelledby={routinesHeading} className="routine-section">
      <div className="section-title"><h2 id={routinesHeading}>Routines</h2><Button variant="ghost" size="sm" className={sectionLink} onClick={onRoutines}>Manage routines<ChevronRightIcon aria-hidden="true" /></Button></div>
      {routines.length ? <ul role="list" className="routine-list">{routines.map(routine => <li key={routine.id}>
        <div className="routine-list__body"><h3>{routine.name}</h3><p>{routine.exercises.map(exercise => exercise.name).join(', ') || 'No exercises yet'}</p></div>
        <Button type="button" variant="secondary" size="sm" disabled={!available || busy || !!data.active} onClick={() => onStartRoutine(routine.id)}>Start routine<span className="sr-only"> {routine.name}</span></Button>
      </li>)}</ul> : <div className="routine-empty"><h3>Your exercises, in order.</h3><p>Save a routine once. Start a fresh workout from it next time.</p><Button variant="outline" disabled={!available || busy} onClick={onRoutines}><PlusIcon aria-hidden="true" />Create a routine</Button></div>}
      {data.active && routines.length > 0 && <p className="mt-3 text-xs text-slate-400">Finish your active workout before starting a routine.</p>}
    </section>
    {available && history.length > 0 && <section aria-label="Last workout" className="last-session">
      <div className="section-title"><h2>Last workout</h2><Button variant="ghost" size="sm" className={sectionLink} onClick={() => onHistory()}>View workout history<ChevronRightIcon aria-hidden="true" /></Button></div>
      <button className="last-session__row" type="button" onClick={() => onHistory(history[0].id)}><span><strong>{history[0].name}</strong><span>{new Date(history[0].finishedAt!).toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })} · {countOf(history[0].exercises.length, 'exercise')}</span></span><ChevronRightIcon aria-hidden="true" /></button>
      {onRepeatLast && !data.active && <Button variant="outline" className="w-full" disabled={busy} onClick={() => onRepeatLast(history[0].id)}><ReloadIcon aria-hidden="true" />Repeat last workout</Button>}
    </section>}
    <BackupReminder showSettings={false} blocked={!available || busy} onBackup={async () => { onBackup(); return false; }}
      onHidden={() => heading.current?.focus()} />
    {available && <LibraryCapacityNote data={data} />}
  </div>;
}
