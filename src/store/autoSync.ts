import type { WorkoutCloud } from '@/core/workoutSync';
import type { Workout } from '@/types/workout';
import type { WorkoutStore } from './useWorkoutStore';

/**
 * 'waiting': the cloud could not be reached, or its changes wait for an open form. Nothing is lost and it tries again.
 * 'problem' needs the person, and `message` says what to do. 'signed-out' waits for a new sign-in.
 */
export interface SyncStatus {
  readonly phase: 'syncing' | 'synced' | 'waiting' | 'problem' | 'signed-out';
  readonly message: string;
  /** Epoch milliseconds of the last complete sync since the app opened. */
  readonly syncedAt: number | null;
}
export interface AutoSync {
  getStatus: () => SyncStatus;
  subscribe: (listener: () => void) => () => void;
  /** Starts now, or right after the pass in progress. */
  syncNow: () => Promise<void>;
  /** Stops every timer and listener; a request in progress no longer changes the status. */
  dispose: () => void;
}
/** What the screens see of a sync, which exists before the account service has opened. */
export type SyncView = Pick<AutoSync, 'getStatus' | 'subscribe' | 'syncNow'>;
export interface SyncSlot extends SyncView {
  /** Shows and runs `sync` until the returned release, which also disposes it. */
  connect: (sync: AutoSync) => () => void;
}
const NOT_CONNECTED: SyncStatus = { phase: 'waiting', message: '', syncedAt: null };
export function createSyncSlot(): SyncSlot {
  let current: AutoSync | null = null;
  const listeners = new Set<() => void>(), tell = () => listeners.forEach(listener => listener());
  return {
    getStatus: () => current?.getStatus() ?? NOT_CONNECTED,
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    syncNow: async () => { await current?.syncNow(); },
    connect(sync) {
      current = sync;
      const release = sync.subscribe(tell);
      tell();
      return () => { release(); sync.dispose(); if (current === sync) current = null; tell(); };
    },
  };
}
const SAVE_DELAY = 3_000;
/** Every save sends the whole library, so a workout in progress is not uploaded after each set. */
const WORKOUT_DELAY = 5 * 60_000;
const CHECK_EVERY = 2 * 60_000;
const RETURN_GAP = 15_000;
const HELD_CHECK = 5_000;
const RETRIES = [30_000, 2 * 60_000, 5 * 60_000];

/** Keeps one signed-in library in step with its cloud copy without anyone asking for it. */
export function createAutoSync({ store, cloud, canApply, onClosed = () => {} }: {
  store: WorkoutStore; cloud: WorkoutCloud;
  /** False while a form holds typed input that a library change could disturb. */
  canApply: () => boolean;
  /** A workout left open on one device moved to History because a newer one is open. */
  onClosed?: (workout: Workout) => void;
}): AutoSync {
  let status: SyncStatus = { phase: 'syncing', message: '', syncedAt: null };
  const listeners = new Set<() => void>();
  let disposed = false, failures = 0, lastStart = 0;
  let running: Promise<void> | null = null, again = false;
  /** Changes not yet sent, so going to the background knows whether there is anything to hurry for. */
  let unsent = false;
  let timer: ReturnType<typeof setTimeout> | undefined, due = Infinity;
  let held: ReturnType<typeof setInterval> | undefined;

  function show(next: Partial<SyncStatus>) {
    if (disposed) return;
    status = { ...status, ...next };
    listeners.forEach(listener => listener());
  }
  /** An earlier appointment stands; a later one never postpones it. */
  function plan(delay: number) {
    const at = Date.now() + delay;
    if (disposed || status.phase === 'signed-out' || at >= due) return;
    clearTimeout(timer);
    due = at;
    timer = setTimeout(() => { void start(); }, delay);
  }
  function start(): Promise<void> {
    clearTimeout(timer); due = Infinity;
    clearInterval(held);
    if (disposed) return Promise.resolve();
    if (running) { again = true; return running; }
    running = (async () => {
      do { again = false; await pass(); } while (again && !disposed && status.phase === 'synced');
      running = null;
    })();
    return running;
  }
  async function pass() {
    const { loaded, needsReload } = store.getState();
    // The first load, or the person's reload, starts the next pass through the store subscription.
    if (!loaded || needsReload) return;
    lastStart = Date.now(); unsent = false;
    show({ phase: 'syncing', message: '' });
    const outcome = await store.getState().sync(cloud, canApply);
    if (disposed) return;
    if (outcome.status === 'synced') {
      // A complete pass includes whatever was saved while it ran, so its own local save needs no further one.
      failures = 0; unsent = false; again = false;
      show({ phase: 'synced', syncedAt: Date.now() });
      if (outcome.closed) onClosed(outcome.closed);
      return;
    }
    unsent = true;
    if (outcome.status === 'held') {
      show({ phase: 'waiting', message: 'Changes from your other device will appear when you finish editing.' });
      held = setInterval(() => { if (canApply() && !store.getState().busy) void start(); }, HELD_CHECK);
      return;
    }
    const phase = outcome.problem === 'signed-out' ? 'signed-out' : outcome.problem === 'offline' || outcome.problem === 'busy' ? 'waiting' : 'problem';
    show({ phase, message: outcome.message });
    plan(RETRIES[Math.min(failures, RETRIES.length - 1)]);
    failures += 1;
  }
  const release = store.subscribe((state, previous) => {
    if (!state.loaded || state.needsReload) return;
    if (!previous.loaded || previous.needsReload) { void start(); return; }
    if (state.data === previous.data) return;
    unsent = true;
    const continuing = state.data.active !== null && state.data.active.id === previous.data.active?.id;
    if (!running) plan(continuing ? Math.max(SAVE_DELAY, lastStart + WORKOUT_DELAY - Date.now()) : SAVE_DELAY);
    else if (!continuing) again = true;
    else plan(WORKOUT_DELAY);
  });
  const onVisibility = () => {
    if (status.phase === 'signed-out') return;
    if (document.visibilityState === 'hidden' ? unsent : Date.now() - lastStart > RETURN_GAP) void start();
  };
  const onOnline = () => { failures = 0; if (status.phase !== 'signed-out') void start(); };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('online', onOnline);
  const checking = setInterval(() => {
    // Unsent changes have their own appointment.
    if (document.visibilityState === 'visible' && !running && !unsent && status.phase === 'synced') void start();
  }, CHECK_EVERY);
  void start();

  return {
    getStatus: () => status,
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    syncNow: start,
    dispose() {
      disposed = true;
      release(); clearTimeout(timer); clearInterval(held); clearInterval(checking);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
    },
  };
}
