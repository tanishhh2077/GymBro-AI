import { useEffect, useRef, useState } from 'react';
import type { FirstRunIntroState } from '@/components/useFirstRunIntro';
import { ANALYSIS_EXERCISES, ANALYSIS_GROUPS } from '@/core/analysisExercises';
import { LiveStatus } from './LiveStatus';
import { SquatStage } from './SquatStage';

const EXAMPLE_SETS = [
  { weight: '135', reps: '10', kind: 'Warm-up' },
  { weight: '185', reps: '8', kind: 'Regular' },
  { weight: '185', reps: '7', kind: 'Regular' },
] as const;

const DETAILS = [
  ['Routines', 'Save a routine to start the same exercises again. Planned sets and reps stay apart from what you actually log.'],
  ['Progress', 'Finished workouts appear in your history. Charts and personal records are calculated from the sets in them.'],
  ['Your workouts', 'Saved on this device. You can use the app as a guest; backup files and account sync are optional.'],
  ['Your videos', 'Processed on this device and never uploaded.'],
  ['What analysis shows', 'Estimates of body positions and projected 2D joint angles, not a verdict on your form. Every exercise is unvalidated.'],
] as const;

const WIDE = '(min-width: 64rem)';

/** Logging leads on a phone and video analysis on a big screen; both are offered everywhere. */
function useWideScreen() {
  const [wide, setWide] = useState(() => window.matchMedia?.(WIDE).matches ?? false);
  useEffect(() => {
    const query = window.matchMedia?.(WIDE);
    if (!query) return;
    const update = () => setWide(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return wide;
}

/** The full page a first-time visitor sees in place of the app, on the website and on phones. */
export function LandingPage({ onOpen, onLog, onAnalyze }: {
  /** Return to whichever app screen is behind the page. */ onOpen: () => void; onLog: () => void; onAnalyze: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const wide = useWideScreen();
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
  }, []);
  const log = { label: 'Start logging', action: onLog }, analyze = { label: 'Analyze a video', action: onAnalyze };
  const actions = <div className="landing-actions">{(wide ? [analyze, log] : [log, analyze]).map(({ label, action }, i) =>
    <button key={label} type="button" className={i ? 'btn-ghost' : 'btn-primary'} onClick={action}>{label}</button>)}</div>;
  // Android's back gesture reaches an open surface as Escape (see nativeBackButton).
  return <div className="landing app-safe-sides" data-closes-on-back onKeyDown={event => { if (event.key === 'Escape') onOpen(); }}>
    <header className="landing-bar app-safe-top"><div className="landing-width">
      <p>GymBro AI</p><button type="button" className="btn-ghost" onClick={onOpen}>Open app</button>
    </div></header>
    <main>
      <section className="landing-hero landing-width">
        <div className="landing-hero__text">
          <h1 ref={heading} tabIndex={-1}><span>Log the set. </span><span>See the lift.</span></h1>
          <p>A workout log for the gym floor, and video analysis for when you sit down with a bigger screen.</p>
          {actions}
        </div>
        <SquatStage />
      </section>

      <section className="landing-section landing-width landing-log">
        <div>
          <h2>On your phone, between sets</h2>
          <p>Record the weight and reps of each set while you train. Check what you lifted last time, and let the rest timer count down to the next set.</p>
        </div>
        <table className="landing-ledger">
          <caption><strong>Bench press</strong><span>Example workout</span></caption>
          <thead><tr><th scope="col">Set</th><th scope="col">lb</th><th scope="col">Reps</th><th scope="col">Kind</th></tr></thead>
          <tbody>{EXAMPLE_SETS.map((set, i) => <tr key={i}><th scope="row">{i + 1}</th><td className="figure">{set.weight}</td><td className="figure">{set.reps}</td><td>{set.kind}</td></tr>)}</tbody>
        </table>
      </section>

      <section className="landing-section landing-width">
        <div className="landing-lead">
          <h2>On your computer, after training</h2>
          <p>Open a video of one lift and scrub through it, with a skeleton drawn over your body and the main joint’s angle charted below. Choose from {ANALYSIS_EXERCISES.length} exercises, each with filming advice.</p>
        </div>
        <dl className="landing-catalog">{ANALYSIS_GROUPS.map(group => <div key={group}>
          <dt>{group[0].toUpperCase() + group.slice(1)}</dt>
          <dd>{ANALYSIS_EXERCISES.filter(exercise => exercise.group === group).map(exercise => <span key={exercise.id}>{exercise.name}</span>)}</dd>
        </div>)}</dl>
      </section>

      <section className="landing-section landing-width landing-details">
        <h2>Good to know</h2>
        <dl>{DETAILS.map(([term, text]) => <div key={term}><dt>{term}</dt><dd>{text}</dd></div>)}</dl>
      </section>

      <section className="landing-section landing-width landing-close">
        <h2>{wide ? 'Look back at your last lift' : 'Start with today’s workout'}</h2>
        {actions}
      </section>
    </main>
  </div>;
}

export function ShowWelcomeAgain({ intro }: { intro: FirstRunIntroState }) {
  return <div className="space-y-1">
    <button type="button" className="btn-ghost" onClick={intro.show}>Show welcome page</button>
    <LiveStatus message={intro.notice} className="text-xs text-slate-500" />
  </div>;
}
