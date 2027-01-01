import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useStore } from 'zustand';
import { APP_NAME } from '@/core/names';
import { greeting } from '@/core/greeting';
import type { WorkoutData } from '@/types/workout';
import type { SyncView } from '@/store/autoSync';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import { WHOLE_BODY } from '@/lift/bodyScene';
import { BodySlot, useBodyDrawn } from '@/lift/LiftBody';
import { Setup } from './Setup';
import { saveAnswers, topicsFor, type Topic } from './setupAnswers';
import { lastGreeting, rememberGreeting, rememberSetup, setupDone } from './welcomeMemory';
import '@/lift/lift.css';
import './welcome.css';

/** Milliseconds. The body stands after about two seconds; the rest is time to take it in. */
const WAKE = 2600, WAKE_THEN_HELLO = 3700, HELLO = 2600, STILL = 1500, NO_BODY_YET = 5000, FIRST_SYNC = 6000;
const NO_SYNC = { subscribe: () => () => {}, getStatus: () => null };

type Phase = { name: 'wake' } | { name: 'setup'; topics: readonly Topic[] } | { name: 'hello'; text: string; woke: boolean };

function hello(data: WorkoutData, first: boolean): string {
  const last = data.history.reduce((latest, workout) => Math.max(latest, workout.finishedAt ?? 0), 0);
  const text = greeting({ name: data.about?.name, now: Date.now(), first, before: lastGreeting(), ...(last ? { lastFinishedAt: last } : {}) });
  rememberGreeting(text);
  return text;
}

/**
 * The app opening (D-075): the body wakes up, setup asks its questions the first time, and a greeting leads to Home.
 * Mounted once the library is open.
 */
export function Welcome({ store, scope, sync, onFigure, onDone }: { store: WorkoutStore; scope: string; /** The account's sync, which may bring earlier answers. */ sync?: SyncView;
  /** Shows the man or the woman as soon as one is chosen. */ onFigure: (figure: 'man' | 'woman') => void; onDone: () => void }) {
  const data = useStore(store, state => state.data);
  const topics = setupDone(scope) ? [] : topicsFor(data);
  const [phase, setPhase] = useState<Phase>(() => topics.length ? { name: 'wake' } : { name: 'hello', text: hello(data, false), woke: true });
  const drawn = useBodyDrawn();
  const [waited, setWaited] = useState(false), [gaveUp, setGaveUp] = useState(false);
  const [chosen, setChosen] = useState<'man' | 'woman' | null>(null);
  const figure = chosen ?? data.about?.figure ?? 'man';
  const [still] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  const status = useSyncExternalStore<ReturnType<SyncView['getStatus']> | null>((sync ?? NO_SYNC).subscribe, (sync ?? NO_SYNC).getStatus);
  // Before sync connects its status is "waiting" without a reason.
  const synced = !status || !['syncing', 'waiting'].includes(status.phase) || (status.phase === 'waiting' && status.message !== '');
  const done = useRef(onDone), heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { done.current = onDone; });
  const leave = useCallback(() => done.current(), []);
  const { name } = phase, woke = phase.name === 'hello' && phase.woke;

  useEffect(() => {
    if (name === 'setup') return;
    heading.current?.focus({ preventScroll: true });
    // A body that cannot be drawn leaves nothing to watch; one that is slow is not waited for.
    const time = drawn === false ? 0 : drawn === null ? NO_BODY_YET : still ? STILL : name === 'wake' ? WAKE : woke ? WAKE_THEN_HELLO : HELLO;
    const timer = window.setTimeout(() => { if (name === 'wake') setWaited(true); else leave(); }, time);
    return () => window.clearTimeout(timer);
  }, [name, woke, drawn, still, leave]);
  useEffect(() => {
    if (name !== 'wake' || !waited) return;
    const timer = window.setTimeout(() => setGaveUp(true), FIRST_SYNC);
    return () => window.clearTimeout(timer);
  }, [name, waited]);
  // Answers given on another device arrive with the first sync, so wait for it rather than ask again.
  if (name === 'wake' && waited && (synced || gaveUp)) setPhase(topics.length ? { name: 'setup', topics } : { name: 'hello', text: hello(data, false), woke: false });

  return phase.name === 'setup' ? <Setup data={data} topics={phase.topics} first figure={figure} onFigure={next => { setChosen(next); onFigure(next); }} onFinish={async (answers, keep) => {
      if (keep && !await saveAnswers(store, answers)) return false;
      if (!keep) store.getState().dismissError();
      rememberSetup(scope);
      setPhase({ name: 'hello', text: hello(store.getState().data, true), woke: false });
      return true;
    }} /> : <div className="lift-screen welcome-open" data-screen={name}>
      {phase.name === 'wake' ? <div className="welcome-mark"><h1 ref={heading} tabIndex={-1}>{APP_NAME}</h1><p>Your second set of eyes.</p></div>
        : <h1 ref={heading} tabIndex={-1}>{phase.text}</h1>}
      <BodySlot scene={WHOLE_BODY} />
      {phase.name === 'wake' && <p role="status" className="welcome-waiting">{waited && !synced ? 'Looking for your workouts…' : ''}</p>}
      {/* A tap anywhere moves on. */}
      <button type="button" className="welcome-tap" aria-label="Continue" onClick={() => { if (name === 'wake') setWaited(true); else leave(); }} />
    </div>;
}
