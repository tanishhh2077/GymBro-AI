import { Component, lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import { useStore } from 'zustand';
import { useSessionStore, type SessionStore } from '@/store/useSessionStore';
import { resolveSetLink, resolveLinkedSet, sameSetLink } from '@/core/setLinks';
import type { SetLink, SetAnalysisRequest } from '@/types';
import { workoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { useAppearance } from '@/store/useAppearance';
import { useExerciseRest } from '@/store/useExerciseRest';
import { AppearanceControl } from '@/components/AppearanceControl';
import { LibraryRescue } from '@/components/LibraryRescue';
import { connectNativeLifecycle } from '@/mobile/nativeLifecycle';
import { ensureSharedFolderNote } from '@/mobile/iosSharedFolder';
import { Filesystem } from '@capacitor/filesystem';
import { useNativeAppearance } from '@/mobile/useNativeAppearance';
import { WorkoutHome } from '@/components/WorkoutHome';
import { WorkoutEditor } from '@/components/WorkoutEditor';
import { WorkoutHistory } from '@/components/WorkoutHistory';
import { WorkoutRestTimer, type WorkoutRestTimerHandle } from '@/components/WorkoutRestTimer';
import { WorkoutRoutines } from '@/components/WorkoutRoutines';
import { WorkoutSummary } from '@/components/WorkoutSummary';
import { ShieldIcon } from '@/components/icons';
import { FirstRunIntro, ShowIntroAgain } from '@/components/FirstRunIntro';
import { useFirstRunIntro } from '@/components/useFirstRunIntro';
import { confirmDiscard, createUnsavedChanges, UnsavedChangesContext } from '@/components/unsavedChanges';

const AnalysisWorkspace = lazy(() => import('@/components/AnalysisWorkspace').then(module => ({ default: module.AnalysisWorkspace })));

// Progress and Backup are opened rarely, so they load on demand and keep the first screen small.
const WorkoutProgress = lazy(() => import('@/components/WorkoutProgress').then(module => ({ default: module.WorkoutProgress })));
const BodyLog = lazy(() => import('@/components/BodyLog'));
const WorkoutBackup = lazy(() => import('@/components/WorkoutBackup').then(module => ({ default: module.WorkoutBackup })));
const EnduranceScreen = import.meta.env.DEV
  ? lazy(() => import('@/components/EnduranceScreen').then(module => ({ default: module.EnduranceScreen })))
  : null;

/** Keep logging available if an optional screen cannot be loaded. */
class AnalysisBoundary extends Component<{ children: ReactNode; screen?: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div role="alert" className="rounded-xl border border-warn/30 bg-warn/10 p-4 text-sm text-warn">
      <p>{this.props.screen ?? 'Video analysis'} could not be opened. Reload the app to try again.</p>
      <button type="button" className="mt-3 underline underline-offset-4" onClick={() => window.location.reload()}>Reload app</button>
    </div>;
  }
}

type View = 'home' | 'workout' | 'analysis' | 'history' | 'routines' | 'progress' | 'backup' | 'account' | 'summary' | 'body' | 'endurance';
export default function App({ workouts = workoutStore, session = useSessionStore, accountPanel, accountLabel, restScope = 'guest', safetyCopy }:
  { workouts?: WorkoutStore; session?: SessionStore; accountPanel?: ReactNode; accountLabel?: string; restScope?: string;
    /** The phone's safety copy keeper and restore offer (D-070). */ safetyCopy?: ReactNode } = {}) {
  const appearance = useAppearance();
  useNativeAppearance(appearance.resolved);
  const restSettings = useExerciseRest(restScope);
  const intro = useFirstRunIntro();
  useEffect(() => connectNativeLifecycle({
    isNative: Capacitor.isNativePlatform(), platform: Capacitor.getPlatform(), app: NativeApp, session, document,
  }), [session]);
  useEffect(() => { void ensureSharedFolderNote({ isNative: Capacitor.isNativePlatform(), platform: Capacitor.getPlatform(), fs: Filesystem }); }, []);
  useEffect(() => { void workouts.getState().load(); }, [workouts]);
  const state = useStore(workouts);
  const [view, setView] = useState<View>('home');
  const [selected, setSelected] = useState<string | undefined>();
  const [notice, setNotice] = useState('');
  const [pendingAnalysis, setPendingAnalysis] = useState<SetAnalysisRequest | undefined>();
  // The session holds at most one clip. Selecting its ID/link/name keeps App
  // from re-rendering on every processing progress update.
  const openClipId = session(s => s.clips[0]?.id);
  const openLink = session(s => s.clips[0]?.link);
  const openExerciseName = session(s => s.clips[0]?.linkedExerciseName);
  const detachLink = session(s => s.detachLink);
  const main = useRef<HTMLElement>(null);
  const restTimer = useRef<WorkoutRestTimerHandle>(null);
  const previousView = useRef<View>('home');
  // A set row requested by Back to set; this parent effect runs after the new
  // view's children render, so it can focus the row instead of <main>.
  const focusSet = useRef<string | null>(null);
  const [unsaved] = useState(createUnsavedChanges);
  // Browsers show their own wording for this prompt and ignore custom text.
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) { if (unsaved.forms.size) { event.preventDefault(); event.returnValue = ''; } }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);
  /** Ask once before a view change would unmount forms holding typed, unsaved input. */
  function leave() { return confirmDiscard(unsaved.forms.size > 0); }
  // Set navigation focus before paint so a later effect cannot steal a user's focus.
  useLayoutEffect(() => {
    if (previousView.current !== view) {
      const row = focusSet.current ? document.getElementById(`set-row-${focusSet.current}`) : null;
      (row ?? main.current)?.focus();
    }
    focusSet.current = null;
    previousView.current = view;
  }, [view]);
  // Return focus to Home's heading after the intro closes, not to <body>.
  const introWasOpen = useRef(intro.open);
  useEffect(() => {
    if (introWasOpen.current && !intro.open) {
      const heading = main.current?.querySelector('h1');
      if (heading && !heading.hasAttribute('tabindex')) heading.tabIndex = -1;
      (heading ?? main.current)?.focus();
    }
    introWasOpen.current = intro.open;
  }, [intro.open]);
  const available = state.loaded && !state.needsReload;
  // Detach on any screen, before a later restore could bring back the same IDs.
  // Unloaded data would make every link look deleted, so only loaded data counts.
  useEffect(() => {
    if (!available || !openClipId || !openLink) return;
    if (!resolveLinkedSet(state.data, openLink, openExerciseName)) detachLink(openClipId);
  }, [available, openClipId, openLink, openExerciseName, detachLink, state.data]);
  function navigate(next: View, confirmed = false) {
    if (!confirmed && next !== view && !leave()) return;
    setView(next); setNotice('');
    // A pending link only applies while its Analyze screen is showing.
    if (next !== 'analysis') setPendingAnalysis(undefined);
  }
  function openHistory(id?: string) {
    // A new selection closes an open correction even when History is already showing.
    if (!leave()) return;
    setSelected(id); navigate('history', true);
  }
  function backToSet(link: SetLink) {
    const current = session.getState().clips[0];
    if (!current?.link || !sameSetLink(current.link, link)) return;
    const found = resolveLinkedSet(workouts.getState().data, link, current.linkedExerciseName);
    if (!found || !available) return;
    focusSet.current = link.setId;
    if (found.place === 'active') navigate('workout'); else openHistory(link.workoutId);
  }
  const analysis = {
    openLink: openLink && resolveLinkedSet(state.data, openLink, openExerciseName) ? openLink : undefined,
    onAnalyze: (link: SetLink) => {
      if (!leave()) return;
      const current = workouts.getState();
      if (!current.loaded || current.needsReload || current.busy) return;
      const found = resolveSetLink(current.data, link);
      if (!found) { setNotice('That set is no longer available. Choose a set again.'); return; }
      setPendingAnalysis({ link: { ...link }, exerciseName: found.exercise.name });
      setView('analysis'); setNotice('');
    },
    onView: () => navigate('analysis'),
  };
  return <UnsavedChangesContext.Provider value={unsaved}><div className="app-safe-sides min-h-full" aria-hidden={intro.open || undefined}>
    <Header />
    <nav aria-label="Main navigation" className="mx-auto flex w-full max-w-5xl gap-1 border-b border-white/10 px-4 py-2 sm:px-6">
      {([['home', 'Home'], ['workout', 'Workout'], ['analysis', 'Analyze'], ['routines', 'Routines']] as const).map(([target, label]) =>
        <button key={target} type="button" aria-current={view === target ? 'page' : undefined}
          className={`min-h-11 min-w-0 flex-1 rounded-lg px-1 py-2 text-sm font-semibold sm:flex-none sm:px-4 transition-colors duration-150 ${view === target ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white active:bg-white/5 active:text-white'}`}
          onClick={() => navigate(target)}>{label}</button>)}
    </nav>
    <main ref={main} tabIndex={-1} className="app-safe-bottom mx-auto w-full max-w-5xl px-4 pt-6 outline-none sm:px-6">
      <div className="mb-4 text-xs text-slate-400" role="status" aria-live="polite">{state.busy ? 'Saving or opening workouts…' : state.needsReload ? 'Workout storage needs a reload.' : state.loaded ? 'Logged sets are saved on this device' : ''}</div>
      {state.error && <div role="alert" className="mb-5 rounded-xl border border-warn/30 bg-warn/10 p-4 text-sm text-warn">
        <p>{state.error}</p>{state.needsReload && <button type="button" disabled={state.busy} className="mt-3 underline underline-offset-4" onClick={() => { void state.load(); }}>Reload saved workouts</button>}
        {state.loadFailed && <LibraryRescue read={state.readStoredRecord} />}
      </div>}
      {safetyCopy}
      <div role="status" aria-live="polite" className={notice ? 'mb-4 text-sm text-accent' : undefined}>{notice}</div>
      {restSettings.notice && <p role="status" className="mb-4 text-sm text-warn">{restSettings.notice}</p>}
      {state.data.active && <WorkoutRestTimer key={state.data.active.id} ref={restTimer} />}
      {/* Keyed by screen, so the wrapper remounts and its fade replays on every change. */}
      <div key={view} className="screen-fade">
      {view === 'home' && <WorkoutHome data={state.data} available={available} busy={state.busy}
        onWorkout={() => navigate('workout')} onAnalyze={() => navigate('analysis')}
        onRoutines={() => navigate('routines')}
        onBodyLog={() => navigate('body')} onProgress={() => navigate('progress')} onBackup={() => navigate('backup')} onHistory={openHistory}
        onEndurance={EnduranceScreen ? () => navigate('endurance') : undefined}
        onRepeatLast={async id => { if ((await workouts.getState().repeatWorkout(id)).ok) navigate('workout'); }}
        onAccount={accountPanel ? () => navigate('account') : undefined} accountLabel={accountLabel}
        appearance={<><AppearanceControl settings={appearance} /><ShowIntroAgain intro={intro} /></>} />}
      {view === 'workout' && <WorkoutEditor store={workouts} analysis={analysis} restSettings={restSettings}
        onRest={(name, seconds) => restTimer.current?.startForExercise(seconds, name)} onSetLogged={(workoutId, name, seconds) => {
        if (workouts.getState().data.active?.id === workoutId) restTimer.current?.afterSetLogged(seconds, name);
      }} onFinished={id => { setSelected(id); setView('summary'); setNotice('Workout saved.'); }} />}
      {view === 'history' && <WorkoutHistory store={workouts} initialId={selected} analysis={analysis}
        onSummary={id => { setSelected(id); navigate('summary'); }} onWorkout={() => navigate('workout')} />}
      {view === 'summary' && <WorkoutSummary data={state.data} id={selected} available={available}
        onHome={() => navigate('home')} onHistory={openHistory} />}
      {view === 'analysis' && <AnalysisBoundary><Suspense fallback={<p role="status" className="text-sm text-slate-400">Opening video analysis…</p>}>
        <AnalysisWorkspace session={session} data={state.data} available={available} pendingAnalysis={pendingAnalysis}
          onClearPending={() => setPendingAnalysis(undefined)} onBackToSet={backToSet} />
      </Suspense></AnalysisBoundary>}
      {view === 'routines' && <WorkoutRoutines store={workouts} onStarted={() => navigate('workout')} onResume={() => navigate('workout')} />}
      {view === 'progress' && <AnalysisBoundary screen="Progress"><Suspense fallback={<p role="status" className="text-sm text-slate-400">Opening progress…</p>}>
        <WorkoutProgress data={state.data} available={available} store={workouts} onHome={() => navigate('home')}
          onWorkout={() => navigate('workout')} onHistory={openHistory} />
      </Suspense></AnalysisBoundary>}
      {view === 'backup' && <AnalysisBoundary screen="Backup and restore"><Suspense fallback={<p role="status" className="text-sm text-slate-400">Opening backup…</p>}>
        <WorkoutBackup store={workouts} onHome={() => navigate('home')} />
      </Suspense></AnalysisBoundary>}
      {view === 'body' && <AnalysisBoundary screen="Body log"><Suspense fallback={<p role="status" className="text-sm text-slate-400">Opening body log…</p>}>
        <BodyLog store={workouts} onHome={() => navigate('home', true)} />
      </Suspense></AnalysisBoundary>}
      {view === 'account' && accountPanel}
      {view === 'endurance' && EnduranceScreen && <AnalysisBoundary screen="Endurance"><Suspense fallback={<p role="status">Opening Endurance…</p>}>
        <EnduranceScreen />
      </Suspense></AnalysisBoundary>}
      </div>
    </main>
  </div>{intro.open && <FirstRunIntro onClose={intro.close} />}</UnsavedChangesContext.Provider>;
}

function Header() {
  return (
    <header className="app-safe-top sticky top-0 z-30 border-b border-white/5 bg-ink-950/70 backdrop-blur-xl">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5">
          <Logo />
          <div className="leading-none">
            <div className="text-sm font-extrabold tracking-tight text-white">
              GymBro AI
            </div>
            <div className="mt-0.5 text-[0.6875rem] text-slate-500">
              Your second set of eyes.
            </div>
          </div>
        </div>
        <span className="chip border border-white/5 bg-white/5 text-[0.6875rem] text-slate-300">
          <ShieldIcon width={13} className="text-accent" />
          <span className="hidden sm:inline">On-device processing</span>
          <span className="sm:hidden">On-device</span>
        </span>
      </div>
    </header>
  );
}

function Logo() {
  return (
    <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-accent/30 to-electric/20">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" className="text-accent">
        <path
          d="M4 9v6M20 9v6M7 12h10M7 8v8M17 8v8"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
