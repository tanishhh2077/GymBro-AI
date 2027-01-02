import { useMemo, useRef, useState } from 'react';
import { ChevronDownIcon, ChevronLeftIcon } from '@radix-ui/react-icons';
import { FORECAST, forecastLift, forecastLifts, forecastWeight, futureDates, mainFirst, pastForecasts, plannedDays, recentDays, roundRange, weightFor, type ForecastLift, type Habit } from '@/core/forecast';
import { ageGate, bodyNumbers, measuresFrom, shapeAllowed } from '@/core/bodyNumbers';
import { bodyGrowth, enlarged, tapeFor, timesLarger } from '@/core/futureBody';
import { goalPlan } from '@/core/goalPath';
import { futureAnswers, futureOpening, type FutureAnswer } from '@/core/futureVoice';
import type { HealthReading } from '@/core/health';
import { voiceOf } from '@/core/mitraCoach';
import { COACH_NAME } from '@/core/names';
import { groupFor, GROUP_LIGHTS, lightsFor } from '@/core/liftPlan';
import { needsYear, shortDate } from '@/home/homeText';
import { useNow } from '@/home/useNow';
import { WHOLE_BODY, type BodyScene } from '@/lift/bodyScene';
import { BodySlot, useBodyDrawn, useBodyPair } from '@/lift/LiftBody';
import { LiftSheet, Switch } from '@/lift/LiftSheet';
import { averageBody, expectTapes, type Tape } from '@/body3d/reshape/tapes';
import { shapeChoices } from '@/shape/shapeMemory';
import { Goals } from '@/mitra/Goals';
import type { MitraStore } from '@/store/mitraStore';
import { useStore } from 'zustand';
import type { WorkoutData } from '@/types/workout';
import { FutureChart, type Ahead } from './FutureChart';
import { bodyText, daysText, gapText, rangeNumbers, rangeText, repsText, weightText } from './futureText';
import '@/lift/lift.css';
import '@/home/home.css';
import './future.css';

interface Choice { readonly id: 'plan' | 'more' | 'break'; readonly chip: string; readonly title: string; readonly note: string; readonly habit: Habit }
/** What can be tried against today's habit: the plan when it asks for more, a day more, and three weeks away. */
function choicesFor(daysNow: number, planned: number | undefined): Choice[] {
  const more = Math.round(daysNow) + 1, ahead = planned !== undefined && planned >= daysNow + .5;
  return [
    ...(ahead ? [{ id: 'plan' as const, chip: 'Your plan', title: 'If you follow your plan', note: daysText(planned), habit: { days: planned } }] : []),
    ...(more <= 6 && !(ahead && planned === more) ? [{ id: 'more' as const, chip: 'One more day', title: 'With one more day', note: daysText(more), habit: { days: more } }] : []),
    ...(daysNow > 0 ? [{ id: 'break' as const, chip: 'Three weeks off', title: 'After three weeks off', note: 'Then as now', habit: { days: daysNow, breakWeeks: 3 } }] : []),
  ];
}
const WEEK = 7 * 86_400_000, SAMPLES = 10;

/** Two likely versions of the person on a date, from their own log, with goals on the way and how earlier estimates did. */
export function FutureYou({ data, mitra, health = null, available, scope, onShape, onClose }: { data: WorkoutData; mitra: MitraStore; /** Apple Health, while it is on. */ health?: HealthReading | null; available: boolean; /** Whose Build your body choices count. */ scope: string; onShape: () => void; onClose: () => void }) {
  const now = useNow(), lifts = useMemo(() => available ? mainFirst(forecastLifts(data.history, now), now) : [], [data.history, now, available]);
  const [key, setKey] = useState<string | null>(null), lift = lifts.find(item => item.key === key) ?? lifts[0];
  return <div className="lift-screen future-screen" data-screen="future">
    <div className="lift-bar"><button type="button" data-app-back className="lift-icon lift-back" aria-label="Back to Home" onClick={onClose}><ChevronLeftIcon aria-hidden="true" width="26" height="26" /></button></div>
    <h1 tabIndex={-1}>Meet the future you</h1>
    {lift ? <Futures data={data} mitra={mitra} health={health} lifts={lifts} lift={lift} now={now} scope={scope} onShape={onShape} onLift={setKey} /> : <>
      <BodySlot scene={WHOLE_BODY} />
      <p className="lift-foot future-empty">{available ? 'Log the same lift in three workouts over two weeks or more. Then you can see where it is likely to be by the end of the year. Exercises without weight can’t be estimated yet.' : 'Your workouts could not be opened just now.'}</p>
    </>}
  </div>;
}

/** Gives each of the two bodies its shape. They are for people 18 and over, like Build your body, whose choices also decide whether it is their own shape. */
function useBodies(data: WorkoutData, scope: string, now: number, date: number, daysNow: number, days: number, breakWeeks: number | undefined, larger: boolean) {
  const [choices] = useState(() => shapeChoices(scope)), { history } = data, may = shapeAllowed(data.about?.birthYear, choices.ok, now), wearsOwn = may && choices.ok && !choices.hidden;
  const measures = useMemo(() => wearsOwn ? measuresFrom(bodyNumbers(data, new Date(now).setHours(23, 59, 59, 999))) : null, [data, wearsOwn, now]);
  const growth = useMemo(() => may ? [bodyGrowth(history, { days: daysNow }, now, date), bodyGrowth(history, { days, breakWeeks }, now, date)] as const : null, [history, daysNow, days, breakWeeks, now, date, may]);
  // Only the picture is enlarged, and only when asked; every number comes from `growth`.
  const times = growth ? timesLarger(...growth) : 1;
  const drawnAs = useMemo(() => growth && larger && times > 1 ? [growth[0], enlarged(growth[0], growth[1], times)] as const : growth, [growth, larger, times]);
  useBodyPair(measures, drawnAs);
  /** How much more one tape reads on the second body than on the first, in centimetres. */
  const gap = (tape: Tape) => {
    const figure = data.about?.figure === 'woman' ? 'female' : 'male';
    return growth && expectTapes(figure, measures ?? averageBody(figure)).all[tape] * ((growth[1][tape] ?? 1) - (growth[0][tape] ?? 1));
  };
  return { may, own: measures !== null, gap, times };
}

/** Mitra as the person on that date: an opening line, and a few things to ask. */
function FutureVoice({ opening, answers }: { opening: string; answers: readonly FutureAnswer[] }) {
  const [asked, setAsked] = useState<FutureAnswer['id'] | null>(null), answer = answers.find(item => item.id === asked);
  return <section className="future-voice" aria-labelledby="future-voice"><h2 id="future-voice">The future you says</h2>
    <blockquote aria-live="polite"><p>{answer?.answer ?? opening}</p></blockquote>
    <div className="lift-chips future-asks" role="group" aria-label="Ask the future you">{answers.map(item => <button key={item.id} type="button" aria-pressed={asked === item.id} onClick={() => setAsked(asked === item.id ? null : item.id)}>{item.question}</button>)}</div>
    <p className="lift-dim">{COACH_NAME} speaking, with numbers from your log. What lies ahead is an estimate.</p></section>;
}

function Futures({ data, mitra, health, lifts, lift, now, scope, onShape, onLift }: { data: WorkoutData; mitra: MitraStore; health: HealthReading | null; lifts: readonly ForecastLift[]; lift: ForecastLift; now: number; scope: string; onShape: () => void; onLift: (key: string) => void }) {
  const chooser = useRef<HTMLButtonElement>(null), goalsTitle = useRef<HTMLHeadingElement>(null), drawn = useBodyDrawn(), [choosing, setChoosing] = useState(false), [picked, setPicked] = useState(2), [tried, setTried] = useState<Choice['id'] | null>(null), [larger, setLarger] = useState(false);
  const daysNow = useMemo(() => recentDays(data.history, now), [data.history, now]), planned = plannedDays(data), choices = choicesFor(daysNow, planned);
  const choice = choices.find(item => item.id === tried) ?? choices[0], dates = futureDates(now), date = dates[picked], { unit, reps, name } = lift;
  const at = (habit: Habit, when: number) => forecastLift(lift, habit, now, when), asNow: Habit = { days: daysNow };
  const today = at(asNow, now), left = at(asNow, date), right = at(choice.habit, date), leftShown = roundRange(left, unit), rightShown = roundRange(right, unit);
  // Each body's muscles light by its share of the larger gain, so the brighter one is the one that grows more.
  const gains = [left, right].map(range => Math.max(0, range.middle - today.middle)), most = Math.max(...gains), share = (gain: number) => most > 0 ? Math.round(gain / most * 20) / 20 : 0;
  const group = groupFor(name), named = lightsFor(name), lights = named.length ? named : group ? GROUP_LIGHTS[group] : [];
  const scene: BodyScene = { frame: 'all', lights, pair: [share(gains[0]), share(gains[1])] };
  const { may, own, gap, times } = useBodies(data, scope, now, date, daysNow, choice.habit.days, choice.habit.breakWeeks, larger);
  const tape = tapeFor(name), wider = tape ? gap(tape) : null;
  const ahead = Array.from({ length: SAMPLES + 1 }, (_, i): Ahead => { const when = now + (dates[2] - now) * i / SAMPLES; return { at: when, left: at(asNow, when), right: at(choice.habit, when) }; });
  const last = lift.sessions.at(-1)!, shown = lift.sessions.filter(session => last.at - session.at <= FORECAST.window * WEEK);
  const plan = choices.find(item => item.id === 'plan'), memory = useStore(mitra, state => state.memory), goals = goalPlan({ data, memory, now, health, lift: { name, unit } });
  const checks = useMemo(() => pastForecasts(data.history, lift), [data.history, lift]), weight = forecastWeight(data.bodyLog, data.about, now, date);
  const facts = { voice: voiceOf(data), date: new Date(date).toLocaleDateString('en', { month: 'long', day: 'numeric', ...(needsYear(date) ? { year: 'numeric' } : {}) }), lift: name, reps, unit, range: rightShown, today: roundRange(today, unit), gap: right.middle - left.middle,
    choice: choice.id, days: daysText(choice.habit.days), week: goals.stages.find(({ stage }) => stage === 'week')?.goals ?? [], checks, history: data.history, now };
  const side = (title: string, note: string, range: typeof left) => <div><h2>{title}</h2><p className="future-range" aria-hidden="true">{rangeNumbers(range)} <small>{unit}</small></p><p className="sr-only">{rangeText(range, unit)}</p><p className="lift-dim">{note}</p></div>;
  return <>
    <button ref={chooser} type="button" className="future-lift" aria-haspopup={lifts.length > 1 ? 'dialog' : undefined} disabled={lifts.length < 2} onClick={() => setChoosing(true)}>
      <span>{name}, {repsText(reps)}</span>{lifts.length > 1 && <ChevronDownIcon aria-hidden="true" width="20" height="20" />}</button>
    {drawn !== false && <BodySlot scene={scene} />}
    <div className="lift-foot">
      {drawn && larger && times > 1 && <p className="future-larger">Difference drawn {times} times larger than the estimate</p>}
      <div className="future-pair">{side('If nothing changes', daysText(daysNow), leftShown)}{side(choice.title, choice.note, rightShown)}</div>
      <div className="lift-chips future-dates" role="group" aria-label="Date">{dates.map((when, i) => <button key={when} type="button" aria-pressed={picked === i} onClick={() => setPicked(i)}>{shortDate(when)}</button>)}</div>
      <FutureVoice opening={futureOpening(facts)} answers={futureAnswers(facts)} />
      <p className="future-gap" aria-live="polite">{gapText(left, right, unit, at({ days: 0 }, date))}</p>
      {tape && wider !== null && <p className="future-body">{bodyText(wider, tape, unit)}</p>}
      {drawn && times > 1 && <div className="future-enlarge"><Switch label={`Draw the difference ${times} times larger`} on={larger} onChange={setLarger} /></div>}
      <p className="lift-dim">An estimate from your own log. The range is where the lift is most likely to land, and it can still be wrong.</p>

      <section aria-labelledby="future-try"><h2 id="future-try">Try it on the future you</h2>
        {planned !== undefined && !plan && daysNow > 0 && <p className="lift-dim">You already train about as often as you planned.</p>}
        <div className="lift-chips future-choices" role="group" aria-labelledby="future-try">{choices.map(item => <button key={item.id} type="button" aria-pressed={choice.id === item.id} onClick={() => setTried(item.id)}>{item.chip}</button>)}</div>
        <FutureChart label={`${name}: ${rangeText(leftShown, unit)} if nothing changes and ${rangeText(rightShown, unit)} ${choice.title.charAt(0).toLowerCase()}${choice.title.slice(1)}, by ${shortDate(date)}`} sessions={shown} reps={reps} ahead={ahead} picked={date} />
        <p className="future-key"><span><i />If nothing changes</span><span><i data-other="" />{choice.chip}</span></p>
      </section>

      <section aria-labelledby="future-goals"><h2 id="future-goals" ref={goalsTitle} tabIndex={-1}>Goals on the way</h2>
        <Goals data={data} mitra={mitra} health={health} now={now} lift={{ name, unit }} onPicked={() => goalsTitle.current?.focus()} /></section>

      <section aria-labelledby="future-past"><h2 id="future-past">How close it would have been</h2>
        {checks.length ? <>
          <p>{checks.length === 1 ? checks[0].within ? 'The one result so far landed inside its range.' : 'The one result so far landed outside its range.' : `${checks.filter(check => check.within).length} of your last ${checks.length} results landed inside the range.`}</p>
          <ul role="list" className="future-list">{checks.map(({ session, range, value, within }) => <li key={session.at}>
            <span>{shortDate(session.at)}<small>Estimate, {rangeText(range, unit)}</small></span>
            <b>{weightText(session.weight, unit)} × {session.reps}<small>{session.reps !== reps && `Like ${weightText(Math.round(weightFor(session.strength, reps)), unit)} for ${reps}. `}{within ? 'Inside' : value > range.high ? 'Above' : 'Below'}</small></b></li>)}</ul>
          <p className="lift-dim">Worked out today, using only what you had logged four weeks before each workout.</p>
        </> : <p className="lift-dim">Once you have logged this lift for about six weeks, you can see here how the estimates compare with what you lifted.</p>}</section>

      {weight && <section aria-labelledby="future-weight"><h2 id="future-weight">Body weight</h2>
        <p>{rangeText(weight.range, weight.unit)} by {shortDate(weight.date)}, if your recent trend goes on.</p></section>}

      <details className="future-more"><summary>How this is worked out<ChevronDownIcon aria-hidden="true" width="20" height="20" /></summary>
        <p>It follows the trend in your best set of each workout, turned into the weight you could lift for {repsText(reps)}. Gains slow down as months go by, more training days help a little less each time, and strength holds for about four weeks without training. The range widens further ahead.</p>
        {drawn && may && <p>The bodies show only the size that training is likely to add to the muscles you train, at today’s body fat. They are drawn to scale, unless you turn on the larger difference. Nobody should expect that larger body: it only shows where the change would be. The same training can give one person several times what it gives another.</p>}
        <p>Sleep, food and injuries are not counted. It has not been tested on a large group of people, so trust your own results above it.</p></details>
      {drawn && !own && ageGate(data.about?.birthYear, now) !== 'under' && <button type="button" className="lift-quiet future-shape" onClick={onShape}>{may ? 'Use your own shape' : 'See how the bodies could differ'}</button>}
    </div>
    {choosing && <LiftSheet title="Choose a lift" onClose={() => setChoosing(false)} onClosed={() => chooser.current?.focus()}><div className="lift-rows">{lifts.map(item =>
      <button key={item.key} type="button" className="lift-row" aria-pressed={item.key === lift.key} onClick={() => { setChoosing(false); onLift(item.key); }}><span>{item.name}</span><span className="lift-dim">{repsText(item.reps)}, {item.unit}</span></button>)}</div></LiftSheet>}
  </>;
}
