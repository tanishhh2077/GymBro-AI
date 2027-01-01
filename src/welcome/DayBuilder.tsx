import { useMemo, useRef, useState, type RefObject } from 'react';
import { CheckIcon, UpdateIcon } from '@radix-ui/react-icons';
import type { MuscleGroup, PlanDay } from '@/types/training';
import type { WorkoutData } from '@/types/workout';
import { buildExerciseLibrary, searchExerciseLibrary } from '@/core/exerciseCatalog';
import { dayName, groupFor, GROUP_LIGHTS, GROUP_NAMES, GROUPS } from '@/core/liftPlan';
import { dayFromChoices } from '@/core/trainingPlan';
import { BodySlot } from '@/lift/LiftBody';

/** Names people use for a whole day, offered once they start typing one. */
const DAY_NAMES: ReadonlyArray<readonly [string, readonly MuscleGroup[]]> = [['Push day', ['chest', 'shoulders', 'arms']], ['Pull day', ['back', 'arms']],
  ['Upper body', ['chest', 'back', 'shoulders', 'arms']], ['Lower body', ['legs', 'core']], ['Full body', GROUPS]];
const tidy = (text: string) => { const one = text.replace(/\s+/g, ' ').trim(); return one && one[0].toUpperCase() + one.slice(1); };

function Row({ name, on, what, onPick }: { name: string; on: boolean; /** What the row adds, shown until it is chosen. */ what: string; onPick: () => void }) {
  return <li><button type="button" className="lift-row" aria-pressed={on} onClick={onPick}><span>{name}</span>{on ? <CheckIcon aria-hidden="true" width="22" height="22" /> : <span className="lift-dim">{what}</span>}</button></li>;
}

export interface DayChoices { readonly whole: readonly MuscleGroup[]; readonly named: ReadonlyArray<{ readonly name: string; readonly muscle: MuscleGroup }> }

/** One day of a person's own plan: tap muscles on the body, or choose and type muscles and exercises. */
export function DayBuilder({ data, day, days, start, way, onWay, heading, onDone }: {
  data: WorkoutData; day: number; days: number; start: DayChoices; way: 'tap' | 'list'; onWay: (way: 'tap' | 'list') => void;
  heading: RefObject<HTMLHeadingElement>; onDone: (day: PlanDay, choices: DayChoices) => void;
}) {
  const [{ whole, named }, setChoices] = useState(start);
  const [text, setText] = useState(''); const [turned, setTurned] = useState(false);
  /** A typed exercise whose muscle nobody knows yet. */
  const [adding, setAdding] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const library = useMemo(() => buildExerciseLibrary(data), [data]);
  const lit = GROUPS.filter(group => whole.includes(group) || named.some(item => item.muscle === group));
  const typed = tidy(text), said = typed.toLowerCase();

  // A tap on a lit muscle clears it, with the exercises chosen for it.
  const tapMuscle = (group: MuscleGroup) => setChoices(lit.includes(group) ? { whole: whole.filter(item => item !== group), named: named.filter(item => item.muscle !== group) } : { whole: [...whole, group], named });
  const toggleWhole = (group: MuscleGroup) => setChoices({ whole: whole.includes(group) ? whole.filter(item => item !== group) : [...whole, group], named });
  const toggleDay = (groups: readonly MuscleGroup[]) => setChoices({ named, whole: groups.every(group => whole.includes(group)) ? whole.filter(group => !groups.includes(group)) : [...new Set([...whole, ...groups])] });
  function toggleExercise(name: string) {
    if (named.some(item => item.name === name)) { setChoices({ whole, named: named.filter(item => item.name !== name) }); return; }
    const muscle = groupFor(name);
    if (muscle) setChoices({ whole, named: [...named, { name, muscle }] });
    else { setAdding(name); heading.current?.focus({ preventScroll: true }); }
  }
  /** After a typed search, the field is ready for the next one. */
  function pick(act: () => void) { act(); if (text) { setText(''); field.current?.focus({ preventScroll: true }); } }

  const matches = (name: string) => !said || name.toLowerCase().split(' ').some((_, i, words) => words.slice(i).join(' ').startsWith(said));
  const exercises = searchExerciseLibrary(library, text);
  const known = library.some(option => option.name.toLowerCase() === said) || [...DAY_NAMES.map(([name]) => name), ...Object.values(GROUP_NAMES)].some(name => name.toLowerCase() === said);
  const chosen = [...whole.map(group => `all ${GROUP_NAMES[group].toLowerCase()}`), ...named.map(item => item.name)].join(', ');

  if (adding !== null) return <>
    <BodySlot scene={{ frame: 'head', lights: [] }} />
    <div className="lift-foot"><h1 ref={heading} tabIndex={-1}>Which muscle is it for?</h1><p className="welcome-note">{adding}</p>
      <div className="lift-chips" role="group" aria-label="Muscles">{GROUPS.map(group => <button key={group} type="button" onClick={() => {
        setChoices({ whole, named: [...named, { name: adding, muscle: group }] }); setAdding(null); setText(''); heading.current?.focus({ preventScroll: true });
      }}>{GROUP_NAMES[group]}</button>)}</div>
      <div className="lift-links"><button type="button" className="lift-quiet" onClick={() => { setAdding(null); heading.current?.focus({ preventScroll: true }); }}>Cancel</button></div></div>
  </>;
  return <>
    <BodySlot scene={{ frame: turned ? 'allBack' : 'all', lights: lit.flatMap(group => GROUP_LIGHTS[group]) }} onTap={tapMuscle} />
    <div className={`lift-foot${way === 'list' ? ' lift-foot--list welcome-choose' : ''}`}>
      <div className="welcome-day"><p className="lift-dim">Day {day} of {days}</p>
        <button type="button" className="lift-icon" aria-label="Turn the body around" aria-pressed={turned} onClick={() => setTurned(!turned)}><UpdateIcon aria-hidden="true" width="22" height="22" /></button></div>
      <h1 ref={heading} tabIndex={-1} aria-live="polite">{dayName(lit) || (way === 'tap' ? 'Tap your muscles' : 'What do you train?')}</h1>
      <div className="welcome-ways" role="group" aria-label="How to choose">
        <button type="button" aria-pressed={way === 'tap'} onClick={() => onWay('tap')}>Tap the body</button>
        <button type="button" aria-pressed={way === 'list'} onClick={() => onWay('list')}>Choose or type</button></div>
      {way === 'tap' ? <div className="lift-chips" role="group" aria-label="Muscles">{GROUPS.map(group => <button key={group} type="button" aria-pressed={lit.includes(group)} onClick={() => tapMuscle(group)}>{GROUP_NAMES[group]}</button>)}</div>
        : <><input ref={field} className="lift-field" type="search" value={text} maxLength={80} autoComplete="off" enterKeyHint="done" aria-label="Type a muscle or exercise" placeholder="Type a muscle or exercise"
            onChange={event => setText(event.target.value)} />
          <ul role="list" className="lift-options welcome-list">
            {typed && DAY_NAMES.filter(([name]) => matches(name)).map(([name, groups]) => <Row key={`day:${name}`} name={name} on={groups.every(group => whole.includes(group))} what="Whole day" onPick={() => pick(() => toggleDay(groups))} />)}
            {GROUPS.filter(group => matches(GROUP_NAMES[group])).map(group => <Row key={`all:${group}`} name={GROUP_NAMES[group]} on={whole.includes(group)} what="Whole muscle" onPick={() => pick(() => toggleWhole(group))} />)}
            {exercises.map(option => { const muscle = groupFor(option.name); return <Row key={option.name} name={option.name} on={named.some(item => item.name === option.name)} what={muscle ? GROUP_NAMES[muscle] : 'Yours'} onPick={() => pick(() => toggleExercise(option.name))} />; })}
            {named.filter(item => !library.some(option => option.name === item.name) && matches(item.name)).map(item => <Row key={item.name} name={item.name} on what="" onPick={() => pick(() => toggleExercise(item.name))} />)}
            {typed.length > 1 && !known && !named.some(item => item.name.toLowerCase() === said) && <Row name={`Add “${typed}”`} on={false} what="Your own" onPick={() => pick(() => toggleExercise(typed))} />}
          </ul></>}
      {(way === 'list' || named.length > 0) && <p className="welcome-chosen">{chosen && chosen[0].toUpperCase() + chosen.slice(1)}</p>}
      <button type="button" className="lift-go" disabled={!lit.length} onClick={() => onDone(dayFromChoices(whole, named, data.training?.avoid), { whole, named })}>{day < days ? 'Next day' : 'Save my plan'}</button>
    </div>
  </>;
}
