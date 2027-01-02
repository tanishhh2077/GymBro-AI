import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeftIcon } from '@radix-ui/react-icons';
import type { PlanDay, TrainingGoal } from '@/types/training';
import type { WorkoutData } from '@/types/workout';
import { careAreas, CARE_AREAS, GOAL_NAMES, OWN_PLAN, SPLITS, type CareArea } from '@/core/trainingPlan';
import { DEFAULT_VOICE, VOICES } from '@/core/mitraCoach';
import { COACH_NAME } from '@/core/names';
import { unitFor } from '@/core/nextUp';
import type { BodyScene } from '@/lift/bodyScene';
import { BodySlot } from '@/lift/LiftBody';
import { AboutForm } from './AboutForm';
import { DayBuilder, type DayChoices } from './DayBuilder';
import { withAreas, type Answers, type Topic } from './setupAnswers';

// Text takes half the screen here, so the figure shows head and shoulders only.
const NO_CHOICES: DayChoices = { whole: [], named: [] };
const FACE: BodyScene = { frame: 'head', lights: [] };
const JOINTS: Record<CareArea, readonly string[]> = { Knees: ['Shin_L', 'Shin_R'], Hips: ['Thigh_L', 'Thigh_R'], 'Lower back': ['Spine_Lower'], Shoulders: ['UpperArm_L', 'UpperArm_R'], Elbows: ['ForeArm_L', 'ForeArm_R'], Wrists: ['Hand_L', 'Hand_R'] };
/** Long enough to see which answer was taken. */
const TAKEN = 180;

/** The questions, one to a screen. First-time setup asks them in a row; later one topic is changed at a time. */
export function Setup({ data, topics, first, figure, onFigure, onBack, onFinish }: {
  data: WorkoutData; topics: readonly Topic[]; /** First-time setup, where every question can be skipped. */ first: boolean;
  figure: 'man' | 'woman'; onFigure: (figure: 'man' | 'woman') => void;
  /** Leaves the first question; absent when there is nowhere to go back to. */ onBack?: () => void;
  /** Resolves to false when the answers could not be saved. */ onFinish: (answers: Answers, keep: boolean) => Promise<boolean>;
}) {
  const [at, setAt] = useState(0);
  const [answers, setAnswers] = useState<Answers>({ training: {}, about: {} });
  const [areas, setAreas] = useState<readonly CareArea[]>(() => careAreas(data.about?.injuries));
  const [own, setOwn] = useState<{ days: readonly PlanDay[]; choices: readonly DayChoices[] } | null>(null);
  const [way, setWay] = useState<'tap' | 'list'>('tap');
  const [taken, setTaken] = useState<string | null>(null);
  const [saving, setSaving] = useState<'no' | 'yes' | 'failed'>('no');
  const heading = useRef<HTMLHeadingElement>(null), timer = useRef(0);
  const topic = topics[at], view = `${topic}:${own ? own.days.length : ''}`;
  const training = { ...data.training, ...answers.training };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.closest('.lift-screen')?.scrollTo?.(0, 0);
  }, [view]);

  async function finish(all: Answers) {
    setAnswers(all); setSaving('yes');
    if (!await onFinish(all, true)) setSaving('failed');
  }
  function next(all: Answers, from: Topic = topic) {
    setAnswers(all); setTaken(null); setOwn(null);
    const later = topics.indexOf(from) + 1;
    if (later < topics.length) setAt(later); else void finish(all);
  }
  const answer = (change: Partial<Answers['training']>, all: Answers = answers): Answers => ({ ...all, training: { ...all.training, ...change } });
  /** Shows the choice for a moment, then moves on. A second tap meanwhile is ignored. */
  function take(key: string, then: () => void) {
    if (taken !== null || saving === 'yes') return;
    setTaken(key);
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    timer.current = window.setTimeout(() => { setTaken(null); then(); }, still ? 0 : TAKEN);
  }
  function back() {
    window.clearTimeout(timer.current); setTaken(null); setSaving('no');
    if (own) { setOwn(own.days.length ? { days: own.days.slice(0, -1), choices: own.choices } : null); return; }
    // Without a number of days there was no split to choose.
    if (at) setAt(topics[at - 1] === 'split' && !training.daysPerWeek ? at - 2 : at - 1); else onBack?.();
  }
  function skip() {
    if (topic === 'about') { void finish(answers); return; }
    if (topic === 'days') { next(answer({ daysPerWeek: undefined, plan: undefined }), 'split'); return; }
    next(answers);
  }

  const option = (key: string, title: string, note: string, on: boolean, act: () => void) => <button key={key} type="button" className="lift-option" aria-pressed={taken ? taken === key : on} data-taken={taken === null ? undefined : taken === key} onClick={() => take(key, act)}>
    <span><b>{title}</b>{note && <small>{note}</small>}</span></button>;
  const days = training.daysPerWeek ?? 3;

  function question(): ReactNode {
    if (own) return <DayBuilder key={own.days.length} data={data} day={own.days.length + 1} days={days} start={own.choices[own.days.length] ?? NO_CHOICES} way={way} onWay={setWay} heading={heading}
      onDone={(day, choices) => {
        const all = [...own.days, day], kept = [...own.choices]; kept[own.days.length] = choices;
        if (all.length < days) setOwn({ days: all, choices: kept }); else next(answer({ plan: { name: OWN_PLAN, days: all } }));
      }} />;
    if (topic === 'goal') return <><BodySlot scene={FACE} /><div className="lift-foot">
      <h1 ref={heading} tabIndex={-1}>What’s your goal?</h1>
      <div className="welcome-options" role="group" aria-label="Goal">{(Object.keys(GOAL_NAMES) as TrainingGoal[]).map(goal => option(goal, GOAL_NAMES[goal], '', training.goal === goal, () => next(answer({ goal }))))}</div></div></>;
    if (topic === 'days') return <><BodySlot scene={FACE} /><div className="lift-foot">
      <h1 ref={heading} tabIndex={-1}>How many days a week do you lift?</h1>
      <div className="welcome-days" role="group" aria-label="Days a week">{[1, 2, 3, 4, 5, 6, 7].map(count => <button key={count} type="button" aria-label={count === 1 ? '1 day' : `${count} days`} aria-pressed={taken ? taken === String(count) : training.daysPerWeek === count}
        onClick={() => take(String(count), () => next(answer({ daysPerWeek: count, ...(count === training.daysPerWeek ? {} : { plan: undefined }) })))}>{count}</button>)}</div></div></>;
    if (topic === 'split') return <><BodySlot scene={FACE} /><div className="lift-foot">
      <h1 ref={heading} tabIndex={-1}>{days === 1 ? 'What do you train that day?' : 'How do you split them?'}</h1>
      <div className="welcome-options" role="group" aria-label="Plan">
        {SPLITS[days].map(({ name, note, days: plan }) => option(name, name, note, training.plan?.name === name, () => next(answer({ plan: { name, days: plan } }))))}
        {option('own', 'Build my own', 'Tap the body, or choose and type', training.plan?.name === OWN_PLAN, () => setOwn({ days: [], choices: [] }))}
        {option('none', 'No plan', 'Choose each time', false, () => next(answer({ plan: undefined })))}
      </div></div></>;
    if (topic === 'care') {
      const flip = (area: CareArea) => setAreas(CARE_AREAS.filter(item => (item === area) !== areas.includes(item)));
      return <><BodySlot scene={{ frame: 'all', lights: [], marks: CARE_AREAS.map(area => ({ key: area, joints: JOINTS[area], on: areas.includes(area) })) }} onMark={key => flip(key as CareArea)} />
        <div className="lift-foot">
          <h1 ref={heading} tabIndex={-1}>Anything we should work around?</h1>
          <p className="welcome-note">New workouts go easy on it, and this isn’t uploaded. If something hurts now, see a doctor or physio first.</p>
          <div className="lift-chips welcome-areas" role="group" aria-label="Areas">{CARE_AREAS.map(area => <button key={area} type="button" aria-pressed={areas.includes(area)} onClick={() => flip(area)}>{area}</button>)}</div>
          <button type="button" className="lift-go" disabled={saving === 'yes'} onClick={() => next({ ...answers, about: { ...answers.about, injuries: withAreas(data.about?.injuries, areas) } })}>{!first ? 'Save' : areas.length ? 'Continue' : 'Nothing right now'}</button>
        </div></>;
    }
    if (topic === 'voice') return <><BodySlot scene={FACE} /><div className="lift-foot">
      <h1 ref={heading} tabIndex={-1}>How should {COACH_NAME} talk?</h1>
      <p className="welcome-note">{COACH_NAME} is your coach here. Say you missed two workouts.</p>
      <div className="welcome-options welcome-voices" role="group" aria-label={`How ${COACH_NAME} talks`}>{VOICES.map(({ id, name, sample }) => option(id, name, unitFor(data) === 'lb' ? sample.replace('85 kg', '185 lb') : sample, (training.coachVoice ?? (first ? undefined : DEFAULT_VOICE)) === id, () => next(answer({ coachVoice: id }))))}</div></div></>;
    return <><BodySlot scene={FACE} /><div className="lift-foot"><AboutForm about={{ ...data.about, ...answers.about }} figure={figure} onFigure={onFigure} heading={heading} busy={saving === 'yes'} action={first ? 'Done' : 'Save'}
      onDone={about => { void finish({ ...answers, about: { ...answers.about, ...about } }); }} /></div></>;
  }

  return <div className="lift-screen welcome-screen" data-screen={own ? 'own' : topic}>
    <div className="lift-bar">
      {at || own || onBack ? <button type="button" data-app-back className="lift-icon lift-back" aria-label="Back" disabled={saving === 'yes'} onClick={back}><ChevronLeftIcon aria-hidden="true" width="26" height="26" /></button> : <span className="welcome-gap" />}
      {topics.length > 1 && first && <div className="welcome-steps" role="img" aria-label={`Question ${at + 1} of ${topics.length}`}>{topics.map((item, i) => <i key={item} data-on={i <= at || undefined} />)}</div>}
      {first && !own && topic !== 'care' ? <button type="button" className="lift-quiet welcome-skip" disabled={saving === 'yes'} onClick={() => take('skip', skip)}>Skip</button> : <span className="welcome-gap" />}
    </div>
    {question()}
    {saving === 'failed' && first && <div className="lift-links"><button type="button" className="lift-quiet" onClick={() => { void onFinish(answers, false); }}>Continue without saving</button></div>}
  </div>;
}
