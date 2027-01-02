import { Component, createRef, lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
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
import { LiveStatus } from '@/components/LiveStatus';
import { connectNativeLifecycle } from '@/mobile/nativeLifecycle';
import { ensureSharedFolderNote } from '@/mobile/iosSharedFolder';
import { Filesystem } from '@capacitor/filesystem';
import { useNativeAppearance } from '@/mobile/useNativeAppearance';
import { useNativeKeyboard } from '@/mobile/useNativeKeyboard';
import { Home } from '@/home/Home';
import { HomeStat } from '@/home/HomeStat';
import { DeskBar } from '@/desk/DeskBar';
import { useWide } from '@/desk/useWide';
import { BodyRoom } from '@/lift/LiftBody';
import { LiftFlow } from '@/lift/LiftFlow';
import { LIFT_START, resumePlace, type LiftPlace } from '@/lift/liftPlace';
import { WorkoutEditor } from '@/components/WorkoutEditor';
import { WorkoutRestTimer, type WorkoutRestTimerHandle } from '@/components/WorkoutRestTimer';
import { WorkoutSummary } from '@/components/WorkoutSummary';
import { CalendarIcon, BarChartIcon, HomeIcon, VideoIcon } from '@radix-ui/react-icons';
import { AppSettings } from '@/components/AppSettings';
import { WeeklyTrainingSummary } from '@/components/WeeklyTrainingSummary';
import { FirstRunIntro, ShowIntroAgain } from '@/components/FirstRunIntro';
import { useIntro } from '@/components/useIntro';
import { HealthPage } from '@/health/HealthPage';
import { BuildBody } from '@/shape/BuildBody';
import { useHealth, useHealthReading } from '@/health/useHealth';
import { unitFor } from '@/core/nextUp';
import type { WorkoutDraft } from '@/core/liftPlan';
import { withUsualSets } from '@/store/usualSets';
import { applyMitraChange } from '@/mitra/applyMitraChange';
import { DeskScreen } from '@/care/DeskScreen';
import { SoreScreen } from '@/care/SoreScreen';
import { useMitra } from '@/mitra/useMitra';
import { Details } from '@/welcome/Details';
import { Welcome } from '@/welcome/Welcome';
import { hasOpened, rememberOpened, rememberSetup, setupDone } from '@/welcome/welcomeMemory';
import type { SyncView } from '@/store/autoSync';
import { confirmDiscard, createUnsavedChanges, UnsavedChangesContext, type UnsavedChanges } from '@/components/unsavedChanges';
import { useKeepFocusThroughSave } from '@/components/useKeepFocusThroughSave';
import '@/components/pages.css';

const AnalysisWorkspace = lazy(() => import('@/components/AnalysisWorkspace').then(module => ({ default: module.AnalysisWorkspace })));

// Progress and Backup are opened rarely, so they load on demand and keep the first screen small.
const WorkoutProgress = lazy(() => import('@/components/WorkoutProgress').then(module => ({ default: module.WorkoutProgress })));
// Only a wide window opens the laptop Home, so phones never load it.
const Desk = lazy(() => import('@/desk/Desk').then(module => ({ default: module.Desk })));
const DeskProgress = lazy(() => import('@/desk/DeskProgress').then(module => ({ default: module.DeskProgress })));
const BodyLog = lazy(() => import('@/components/BodyLog'));
const BodyFigure = lazy(() => import('@/components/BodyFigure').then(module => ({ default: module.BodyFigure })));
// History (with its calendar and correction editor) and Routines (with the routine editor) are
// opened from the first screen, not shown on it; the active-workout editor stays in the startup bundle.
const WorkoutHistory = lazy(() => import('@/components/WorkoutHistory').then(module => ({ default: module.WorkoutHistory })));
const WorkoutRoutines = lazy(() => import('@/components/WorkoutRoutines').then(module => ({ default: module.WorkoutRoutines })));
const FutureYou = lazy(() => import('@/future/FutureYou').then(module => ({ default: module.FutureYou })));
const WorkoutBackup = lazy(() => import('@/components/WorkoutBackup').then(module => ({ default: module.WorkoutBackup })));
// Help carries the bundled license texts (about 30 kB), which the first screen never shows.
const HelpCenter = lazy(() => import('@/components/HelpCenter').then(module => ({ default: module.HelpCenter })));

/** Keep logging available if an optional screen cannot be loaded. */
class AnalysisBoundary extends Component<{ children: ReactNode; screen?: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  private reload = createRef<HTMLButtonElement>();
  // A screen that crashed took the focused control with it; Reload app is the one control here that can help.
  componentDidUpdate(_: unknown, previous: { failed: boolean }) {
    const active = document.activeElement;
    if (!previous.failed && this.state.failed && (!active || active === document.body)) this.reload.current?.focus();
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="rounded-xl border border-warn/30 bg-warn/10 p-4 text-sm text-warn">
      <p role="alert">{this.props.screen ?? 'Video analysis'} could not be opened. Reload the app to try again.</p>
      <button ref={this.reload} type="button" className="mt-3 underline underline-offset-4" onClick={() => window.location.reload()}>Reload app</button>
    </div>;
  }
}

/**
 * Rendered after a screen that loads on demand. A screen that was already loaded
 * renders with the view change and App's layout effect focuses it; this covers a
 * screen that appears after its "Opening…" message, when that effect found none.
 */
function ScreenReady({ onReady }: { onReady: () => void }) {
  const ready = useRef(onReady);
  useLayoutEffect(() => ready.current(), []);
  return null;
}

/** The account page belongs to AccountRoot; only the way back is this App's. */
function AccountPage({ panel, onHome }: { panel: (onHome: () => void) => ReactNode; onHome: () => void }) { return <>{panel(onHome)}</>; }

type View = 'welcome' | 'home' | 'details' | 'lift' | 'workout' | 'analysis' | 'history' | 'routines' | 'progress' | 'backup' | 'account' | 'summary' | 'body' | 'figure' | 'shape' | 'health' | 'future' | 'sore' | 'desk' | 'help';
export default function App({ workouts = workoutStore, session = useSessionStore, accountPanel, accountLabel, restScope = 'guest', safetyCopy, arrival, message, unsavedChanges, sync }:
  { workouts?: WorkoutStore; session?: SessionStore; /** The account page, given the way back Home. */ accountPanel?: (onHome: () => void) => ReactNode; accountLabel?: ReactNode; restScope?: string;
    /** The phone's safety copy keeper and restore offer (D-070). */ safetyCopy?: ReactNode;
    /** Said once as this App opens a library after a sign-in or sign-out (AccountRoot), by whether it opened; absent for the first one. */
    arrival?: { opened: string; failed: string };
    /** Something that happened outside this App, such as sync finishing a workout; a new object is said again. */ message?: { text: string };
    /** Shared with automatic sync, which waits while a form is open. */ unsavedChanges?: UnsavedChanges;
    /** The account's sync, which the opening waits for before it asks anything. */ sync?: SyncView } = {}) {
  const appearance = useAppearance();
  const keyboardVisible = useNativeKeyboard();
  const wide = useWide();
  const restSettings = useExerciseRest(restScope);
  const intro = useIntro();
  const health = useHealth(restScope), reading = useHealthReading(health), hasHealth = useStore(health, state => !!state.available), sleepNeed = useStore(health, state => state.sleepNeed);
  const mitra = useMitra(restScope), mitraMemory = useStore(mitra, state => state.memory);
  useEffect(() => connectNativeLifecycle({
    isNative: Capacitor.isNativePlatform(), platform: Capacitor.getPlatform(), app: NativeApp, session, document,
  }), [session]);
  useEffect(() => { void ensureSharedFolderNote({ isNative: Capacitor.isNativePlatform(), platform: Capacitor.getPlatform(), fs: Filesystem }); }, []);
  useEffect(() => { void workouts.getState().load(); }, [workouts]);
  const state = useStore(workouts);
  // A lighter or shorter day counts as it usually is for what Home plans next.
  const planned = useMemo(() => withUsualSets(state.data, restScope), [state.data, restScope]);
  const main = useRef<HTMLElement>(null);
  const reloadButton = useRef<HTMLButtonElement>(null);
  useKeepFocusThroughSave(state.busy, { reload: reloadButton, screen: main });
  // Opening the library is not something the person asked for, so the storage line stays quiet until that first
  // load has settled. It turns on in a later task, after the settled text is on the page, so the change of
  // attribute comes with no change of text and nothing is said then either.
  const [storageSpeaks, setStorageSpeaks] = useState(false);
  const settled = state.loaded || state.loadFailed;
  useEffect(() => {
    if (!settled) return;
    const timer = window.setTimeout(() => setStorageSpeaks(true));
    return () => window.clearTimeout(timer);
  }, [settled]);
  const [view, setView] = useState<View>(() => hasOpened() && setupDone(restScope) ? 'home' : 'welcome');
  // Reloading the page is not opening the app again.
  useEffect(rememberOpened, []);
  // These screens are black in both appearances (D-078), so the system bars follow them. They share one 3D figure.
  const black = view === 'home' || view === 'lift' || view === 'welcome' || view === 'details' || view === 'account' || view === 'health' || view === 'future' || view === 'sore' || view === 'desk' || view === 'shape';
  // Scrolling pages in the same black and ivory (components/pages.css), with the tab bar and no figure.
  const page = view === 'history' || view === 'progress' || view === 'analysis' || view === 'summary';
  // The man or woman being looked at in setup, before it is saved.
  const [tryFigure, setTryFigure] = useState<'man' | 'woman' | null>(null);
  useNativeAppearance(black || page ? 'dark' : appearance.resolved);
  const [soreSpot, setSoreSpot] = useState<string>();
  const [liftPlace, setLiftPlace] = useState<LiftPlace>(LIFT_START);
  const [restEndsAt, setRestEndsAt] = useState<number | null>(null);
  // Which of the two ways of logging is in use, so leaving to a set's video comes back to the same one.
  const logging = useRef<'lift' | 'workout'>('lift');
  // Reopened in the middle of a workout, the app goes straight back to it (D-075).
  const [reopened, setReopened] = useState(false);
  if (state.loaded && !reopened) {
    setReopened(true);
    if (state.data.active && (view === 'home' || view === 'welcome')) { setLiftPlace(resumePlace(state.data.active)); setView('lift'); }
  }
  // The message and Reload are on Home.
  if (state.loadFailed && view === 'welcome') setView('home');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selected, setSelected] = useState<string | undefined>();
  // A new object for every message, so the status region can tell the same text said twice from no change.
  const [notice, setNotice] = useState({ text: '' });
  const [pendingAnalysis, setPendingAnalysis] = useState<SetAnalysisRequest | undefined>();
  // The session holds at most one clip. Selecting its ID/link/name keeps App
  // from re-rendering on every processing progress update.
  const openClipId = session(s => s.clips[0]?.id);
  const openLink = session(s => s.clips[0]?.link);
  const openExerciseName = session(s => s.clips[0]?.linkedExerciseName);
  const detachLink = session(s => s.detachLink);
  const restTimer = useRef<WorkoutRestTimerHandle>(null);
  const previousView = useRef<View>('home');
  // A set row requested by Back to set; this parent effect runs after the new
  // view's children render, so it can focus the row instead of <main>.
  const focusSet = useRef<string | null>(null);
  const [unsaved] = useState(() => unsavedChanges ?? createUnsavedChanges());
  const [said, setSaid] = useState(message);
  if (message !== said) { setSaid(message); if (message) setNotice(message); }
  // Browsers show their own wording for this prompt and ignore custom text.
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) { if (unsaved.forms.size) { event.preventDefault(); event.returnValue = ''; } }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);
  /** Ask once before a view change would unmount forms holding typed, unsaved input. */
  function leave() { return confirmDiscard(unsaved.forms.size > 0); }
  function focusScreen() {
    const row = focusSet.current ? document.getElementById(`set-row-${focusSet.current}`) : null;
    const target = row ?? main.current?.querySelector<HTMLElement>('h1') ?? main.current;
    if (target && !row) target.tabIndex = -1;
    target?.focus();
    if (!row && document.scrollingElement) document.scrollingElement.scrollTop = 0;
  }
  // A sign-in or sign-out replaced the screen the person acted on, focus included. Once the library's first load has
  // settled, say which library it is and whether it opened, and place focus unless it has been placed since: on this
  // screen's heading, or on Reload when the library could not be opened, as Reload is the one control that can help.
  const arrived = useRef(arrival);
  useEffect(() => {
    const message = arrived.current;
    if (!settled || !message) return;
    arrived.current = undefined;
    setNotice({ text: state.loaded ? message.opened : message.failed });
    if (document.activeElement && document.activeElement !== document.body) return;
    const reload = reloadButton.current;
    if (!state.loaded && reload && !reload.disabled) reload.focus();
    else focusScreen();
  }, [settled, state.loaded]);
  // A refused action's message belongs to the screen it happened on; a reload-needed message stays.
  // This runs for every way of changing screens, before paint, so the old message never shows on the new one.
  const dismissedFor = useRef(view);
  useLayoutEffect(() => {
    if (dismissedFor.current === view) return;
    dismissedFor.current = view;
    workouts.getState().dismissError();
  }, [view, workouts]);
  // Set navigation focus before paint so a later effect cannot steal a user's focus.
  useLayoutEffect(() => {
    if (previousView.current !== view) focusScreen();
    // A screen that is still loading keeps the requested set row for ScreenReady.
    if (!main.current?.querySelector('[data-screen-loading]')) focusSet.current = null;
    previousView.current = view;
  }, [view]);
  /**
   * Focus a screen that appeared after loading, or after the Settings sheet released focus,
   * unless the person has moved focus since.
   */
  function screenAppeared(shown: View) {
    // Closing the Settings sheet can leave focus on <body> (or in the sheet as it animates out).
    const active = document.activeElement;
    const unowned = !active || active === document.body || active === main.current || !!active.closest('[role="dialog"][data-state="closed"]');
    if (previousView.current !== shown || !unowned) return;
    focusScreen();
    focusSet.current = null;
  }
  // Return focus after the intro closes, not to <body>. Show intro again closes its Settings sheet first, so the
  // button that opened that sheet is the nearest control still on screen.
  const introWasOpen = useRef(intro.open);
  const settingsButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (introWasOpen.current && !intro.open) settingsButton.current?.focus();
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
    if (!confirmed && next !== view && !leave()) return false;
    if (next === 'workout' || next === 'lift') logging.current = next;
    setView(next); setNotice({ text: '' }); setTryFigure(null);
    // A pending link only applies while its Analyze screen is showing.
    if (next !== 'analysis') setPendingAnalysis(undefined);
    return true;
  }
  /**
   * Open a workout that a save has just started. The save's own render already shows the new
   * workout, and its undocked rest timer, on the screen being left; changing the view in that
   * same task means the browser never paints that in-between screen.
   */
  function openStartedWorkout() { flushSync(() => { const { active } = workouts.getState().data; if (active) setLiftPlace(resumePlace(active)); navigate('lift'); }); }
  function openLift() { if (!state.data.active) setLiftPlace(LIFT_START); navigate('lift'); }
  function openSore(spot?: string) { setSoreSpot(spot); navigate('sore'); }
  function openDraft(draft: WorkoutDraft) { setLiftPlace({ screen: 'list', draft, from: 'choose' }); navigate('lift'); }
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
    if (found.place === 'active' && logging.current === 'lift') {
      setLiftPlace({ screen: 'log', exerciseId: link.exerciseId, setId: link.setId }); navigate('lift'); return;
    }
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
      if (!found) { setNotice({ text: 'That set is no longer available. Choose a set again.' }); return; }
      setPendingAnalysis({ link: { ...link }, exerciseName: found.exercise.name });
      setView('analysis'); setNotice({ text: '' });
    },
    onView: () => navigate('analysis'),
  };
  return <UnsavedChangesContext.Provider value={unsaved}><div className={`app-safe-sides min-h-full${view === 'workout' && state.data.active ? ' app-has-docked-timer' : ''}${black ? ' app-lifting' : ''}${page ? ` app-page${wide ? ' app-desk-page' : ''}` : ''}${view === 'home' ? wide ? ' app-desk' : ' app-home' : ''}${keyboardVisible ? ' app-keyboard-open' : ''}`} aria-hidden={intro.open || undefined}>
    <header className="app-header app-safe-top"><div className="app-toolbar">{wide && (view === 'home' || page) ? <DeskBar at={view} onHome={() => navigate('home')} active={!!state.data.active} ready={available && !state.busy} onLift={openLift} onHistory={() => openHistory()} onProgress={() => navigate('progress')} onCheckForm={() => navigate('analysis')} />
      : view === 'home' && available ? <HomeStat history={state.data.history} onHistory={() => openHistory()} />
      : <span>{view === 'home' || page ? '' : view === 'workout' ? 'Training' : view === 'help' ? 'Support' : 'Library'}</span>}
      <AppSettings open={settingsOpen} onOpenChange={setSettingsOpen} triggerRef={settingsButton}
        appearance={<><AppearanceControl settings={appearance} /><ShowIntroAgain intro={{ ...intro, show: () => { setSettingsOpen(false); intro.show(); } }} /></>}
        accountLabel={accountLabel} hasAccount={!!accountPanel} hasHealth={hasHealth} introOpen={intro.open}
        onNavigate={target => {
          if (!navigate(target)) return false;
          setSettingsOpen(false);
          return target !== view;
        }}
        onNavigated={() => screenAppeared(previousView.current)} />
    </div></header>
    {!(wide && page) && <nav aria-label="Main navigation" className="bottom-navigation">
      {([['home', 'Home', HomeIcon], ['history', 'History', CalendarIcon], ['progress', 'Progress', BarChartIcon], ['analysis', 'Analyze', VideoIcon]] as const).map(([target, label, Icon]) =>
        <button key={target} type="button" aria-current={(view === target || (target === 'home' && ['lift', 'workout', 'routines', 'summary'].includes(view))) ? 'page' : undefined}
          onClick={() => target === 'history' ? openHistory() : navigate(target)}><Icon aria-hidden="true" /><span>{label}</span></button>)}
    </nav>}
    <main ref={main} tabIndex={-1} className="app-safe-bottom mx-auto w-full max-w-5xl px-4 pt-6 outline-none sm:px-6">
      <div className="storage-status" role="status" aria-live={storageSpeaks ? 'polite' : 'off'}>{state.busy ? 'Saving or opening workouts…' : state.needsReload ? 'Workout storage needs a reload.' : state.loaded ? 'Logged sets are saved on this device' : ''}</div>
      {/* Only the message is the alert: a screen reader says an alert's whole text, so Reload and the rescue offer
          beside it would be read out as words of the error. */}
      {state.error && <div data-store-error className="mb-5 rounded-xl border border-warn/30 bg-warn/10 p-4 text-sm text-warn">
        <p role="alert">{state.error}</p>{state.needsReload && <button ref={reloadButton} type="button" disabled={state.busy} className="mt-3 underline underline-offset-4" onClick={() => { void state.load(); }}>Reload saved workouts</button>}
        {state.loadFailed && <LibraryRescue read={state.readStoredRecord} />}
      </div>}
      {safetyCopy}
      {/* Status regions stay mounted: screen readers announce their text changes, not a region inserted with its text. */}
      <LiveStatus message={notice.text} repeat={notice} className="mb-4 text-sm text-accent" />
      <LiveStatus message={restSettings.notice} className="mb-4 text-sm text-warn" />
      {/* Settings says these two in its own regions while open, and the sheet leaves live regions behind it readable.
          This copy keeps its text then, out of sight and quiet, so the notice is said once and closing the sheet says
          nothing again. */}
      <LiveStatus message={appearance.notice} quiet={settingsOpen} className={settingsOpen ? 'sr-only' : 'mb-4 text-sm text-warn'} />
      <BodyRoom on={black && (view !== 'welcome' || state.loaded)} figure={(tryFigure ?? state.data.about?.figure) === 'woman' ? 'female' : 'male'} wake={view === 'welcome'}>
      {/* Keyed by screen, so the wrapper remounts and its fade replays on every change. */}
      <div key={view} className="screen-fade">
      {view === 'welcome' && state.loaded && <Welcome store={workouts} scope={restScope} sync={sync} onFigure={setTryFigure} onDone={() => { rememberSetup(restScope); navigate('home', true); }} />}
      {view === 'details' && <Details store={workouts} mitra={mitra} onFigure={setTryFigure} onClose={() => navigate('home')} />}
      {view === 'shape' && <BuildBody store={workouts} scope={restScope} figure={tryFigure ?? state.data.about?.figure ?? 'man'} onFigure={setTryFigure} onBodyLog={() => navigate('body')} onClose={() => navigate('home')} />}
      {view === 'health' && <HealthPage store={health} unit={unitFor(state.data)} onClose={() => navigate('home')} />}
      {view === 'sore' && <SoreScreen data={state.data} mitra={mitra} start={soreSpot} busy={state.busy} newId={state.newId} onChange={change => applyMitraChange(workouts, mitra, change)} onClose={() => navigate('home')} />}
      {view === 'desk' && <DeskScreen data={state.data} onClose={() => navigate('home')} />}
      {view === 'home' && wide && <AnalysisBoundary screen="Home"><Suspense fallback={<p role="status" data-screen-loading className="sr-only">Opening Home…</p>}>
        <Desk data={planned} available={available} busy={state.busy} synced={!!accountPanel} newId={state.newId} mitra={mitra} onMitraChange={change => applyMitraChange(workouts, mitra, change)} onLift={openLift} onOpenDraft={openDraft} onSore={openSore} onDesk={() => navigate('desk')} onBackup={() => navigate('backup')} onFuture={() => navigate('future')} />
        <ScreenReady onReady={() => screenAppeared('home')} />
      </Suspense></AnalysisBoundary>}
      {view === 'home' && !wide && <Home data={planned} health={reading} sleepNeed={sleepNeed} onSleepNeed={health.getState().setSleepNeed} available={available} busy={state.busy} newId={state.newId} mitra={mitra} onMitraChange={change => applyMitraChange(workouts, mitra, change)}
        onLift={openLift} onOpenDraft={openDraft} onSore={openSore} onDesk={() => navigate('desk')}
        onCheckForm={() => navigate('analysis')} onProgress={() => navigate('progress')} onBackup={() => navigate('backup')} onFuture={() => navigate('future')} />}
      {view === 'future' && <AnalysisBoundary screen="Future you"><Suspense fallback={<p role="status" data-screen-loading className="sr-only">Opening future you…</p>}>
        <FutureYou data={state.data} available={available} scope={restScope} onShape={() => navigate('shape')} onClose={() => navigate('home')} />
        <ScreenReady onReady={() => screenAppeared('future')} />
      </Suspense></AnalysisBoundary>}
      {view === 'lift' && <LiftFlow store={workouts} place={liftPlace} onPlace={setLiftPlace} rest={restTimer} restEndsAt={restEndsAt} restSettings={restSettings} memory={mitraMemory} scope={restScope}
        onHome={() => navigate('home')} onRoutines={() => navigate('routines')}
        onFullForm={() => navigate('workout')} onCheckForm={link => (analysis.openLink && sameSetLink(analysis.openLink, link) ? analysis.onView() : analysis.onAnalyze(link))}
        onFinished={() => { setLiftPlace(LIFT_START); setView('home'); setNotice({ text: 'Workout saved.' }); }} />}
      {view === 'help' && <AnalysisBoundary screen="Help"><Suspense fallback={<p role="status" data-screen-loading className="text-sm text-slate-400">Opening help…</p>}>
        <HelpCenter onClose={() => navigate('home')} />
        <ScreenReady onReady={() => screenAppeared('help')} />
      </Suspense></AnalysisBoundary>}
      {view === 'workout' && <WorkoutEditor store={workouts} analysis={analysis} restSettings={restSettings}
        onRest={(name, seconds) => restTimer.current?.startForExercise(seconds, name)} onSetLogged={(workoutId, name, seconds) => {
        if (workouts.getState().data.active?.id === workoutId) restTimer.current?.afterSetLogged(seconds, name);
      }} onFinished={id => { setSelected(id); setView('summary'); setNotice({ text: 'Workout saved.' }); }} />}
      {view === 'history' && <AnalysisBoundary screen="History"><Suspense fallback={<p role="status" data-screen-loading className="text-sm text-slate-400">Opening history…</p>}>
        <WorkoutHistory wide={wide} store={workouts} initialId={selected} analysis={analysis}
          onSummary={id => { setSelected(id); navigate('summary'); }} onWorkout={openStartedWorkout} />
        <ScreenReady onReady={() => screenAppeared('history')} />
      </Suspense></AnalysisBoundary>}
      {view === 'summary' && <WorkoutSummary data={state.data} id={selected} available={available}
        onHome={() => navigate('home')} onHistory={openHistory} />}
      {view === 'analysis' && <AnalysisBoundary><Suspense fallback={<p role="status" data-screen-loading className="text-sm text-slate-400">Opening video analysis…</p>}>
        <AnalysisWorkspace scope={restScope} session={session} data={state.data} available={available} pendingAnalysis={pendingAnalysis}
          onClearPending={() => setPendingAnalysis(undefined)} onBackToSet={backToSet} />
        <ScreenReady onReady={() => screenAppeared('analysis')} />
      </Suspense></AnalysisBoundary>}
      {view === 'routines' && <AnalysisBoundary screen="Routines"><Suspense fallback={<p role="status" data-screen-loading className="text-sm text-slate-400">Opening routines…</p>}>
        <WorkoutRoutines store={workouts} onStarted={openStartedWorkout} onResume={openStartedWorkout} />
        <ScreenReady onReady={() => screenAppeared('routines')} />
      </Suspense></AnalysisBoundary>}
      {view === 'progress' && <AnalysisBoundary screen="Progress"><Suspense fallback={<p role="status" data-screen-loading className="text-sm text-slate-400">Opening progress…</p>}>
        {wide ? <DeskProgress data={state.data} available={available} store={workouts}
          onWorkout={() => { if (!state.data.active) setLiftPlace(LIFT_START); navigate('lift'); }} onHistory={openHistory} /> : <>
        <WorkoutProgress data={state.data} available={available} store={workouts} onHome={() => navigate('home')}
          onWorkout={() => { if (!state.data.active) setLiftPlace(LIFT_START); navigate('lift'); }} onHistory={openHistory} />
        {/* With no workouts, seven-day totals would only repeat the Progress empty state as zeros. */}
        {state.data.history.length > 0 && <WeeklyTrainingSummary data={state.data} />}</>}
        <ScreenReady onReady={() => screenAppeared('progress')} />
      </Suspense></AnalysisBoundary>}
      {view === 'backup' && <AnalysisBoundary screen="Backup and restore"><Suspense fallback={<p role="status" data-screen-loading className="text-sm text-slate-400">Opening backup…</p>}>
        <WorkoutBackup store={workouts} onHome={() => navigate('home')} />
        <ScreenReady onReady={() => screenAppeared('backup')} />
      </Suspense></AnalysisBoundary>}
      {view === 'body' && <AnalysisBoundary screen="Body log"><Suspense fallback={<p role="status" data-screen-loading className="text-sm text-slate-400">Opening body log…</p>}>
        <BodyLog store={workouts} onHome={() => navigate('home', true)} />
        <ScreenReady onReady={() => screenAppeared('body')} />
      </Suspense></AnalysisBoundary>}
      {view === 'figure' && <AnalysisBoundary screen="3D body"><Suspense fallback={<p role="status" data-screen-loading className="text-sm text-slate-400">Opening 3D body…</p>}>
        <BodyFigure onHome={() => navigate('home')} />
        <ScreenReady onReady={() => screenAppeared('figure')} />
      </Suspense></AnalysisBoundary>}
      {/* AccountRoot loads the panel and its sync code on demand. */}
      {view === 'account' && <AnalysisBoundary screen="Account"><Suspense fallback={<p role="status" data-screen-loading className="text-sm text-slate-400">Opening account…</p>}>
        {accountPanel && <AccountPage panel={accountPanel} onHome={() => navigate('home')} />}
        <ScreenReady onReady={() => screenAppeared('account')} />
      </Suspense></AnalysisBoundary>}
      </div>
      </BodyRoom>
      {state.data.active && <div className="lift-hides mt-6"><WorkoutRestTimer key={state.data.active.id} ref={restTimer} docked={view === 'workout'} onRunning={setRestEndsAt} /></div>}
    </main>
  </div>{intro.open && <FirstRunIntro onClose={intro.close} />}</UnsavedChangesContext.Provider>;
}
