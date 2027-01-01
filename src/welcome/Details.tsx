import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '@radix-ui/react-icons';
import { useStore } from 'zustand';
import { areaWords, careAreas, GOAL_NAMES, withAvoided } from '@/core/trainingPlan';
import { openSpots, withSore, type SoreSpot } from '@/core/soreSpots';
import { plainNumber } from '@/core/weightDisplay';
import type { PersonalDetails, TrainingSetup } from '@/types/training';
import type { WorkoutStore } from '@/store/useWorkoutStore';
import { LiftSheet } from '@/lift/LiftSheet';
import { BodySlot } from '@/lift/LiftBody';
import { voiceOf, VOICES } from '@/core/mitraCoach';
import { COACH_NAME } from '@/core/names';
import { applyMitraChange } from '@/mitra/applyMitraChange';
import { AISheet, MemorySheet } from '@/mitra/MitraSettings';
import { aiText, memoryText } from '@/mitra/mitraText';
import type { MitraStore } from '@/store/mitraStore';
import { Setup } from './Setup';
import { saveAnswers, type Topic } from './setupAnswers';
import '@/lift/lift.css';
import './welcome.css';

function planText({ plan, daysPerWeek }: TrainingSetup): string {
  const days = daysPerWeek === undefined ? '' : daysPerWeek === 1 ? '1 day a week' : `${daysPerWeek} days a week`;
  return [plan?.name ?? 'No plan', days].filter(Boolean).join(', ');
}
function aboutText({ name, height, lengthUnit, weight, unit, birthYear }: PersonalDetails): string {
  const size = height === undefined ? '' : lengthUnit === 'cm' ? `${plainNumber(height)} cm` : `${Math.floor(Math.round(height) / 12)} ft ${Math.round(height) % 12} in`;
  return [name, size, weight === undefined ? '' : `${plainNumber(weight)} ${unit}`, birthYear === undefined ? '' : `born ${birthYear}`].filter(Boolean).join(', ') || 'Not set';
}
const sentence = (text: string) => text && text[0].toUpperCase() + text.slice(1);

/** The setup answers in one place, each changed on its own. */
export function Details({ store, mitra, onFigure, onClose }: { store: WorkoutStore; mitra: MitraStore; /** Shows the man or the woman while one is being chosen; null goes back to the saved one. */ onFigure: (figure: 'man' | 'woman' | null) => void; onClose: () => void }) {
  const { data, loaded, busy, needsReload } = useStore(store), training = data.training ?? {}, about = data.about ?? {};
  const [open, setOpen] = useState<readonly [Topic, ...Topic[]] | null>(null);
  const [chosen, setChosen] = useState<'man' | 'woman' | null>(null);
  const [unsuggested, setUnsuggested] = useState(false), avoid = training.avoid ?? [], error = useStore(store, state => state.error);
  const coach = useStore(mitra), [sheet, setSheet] = useState<'memory' | 'ai' | null>(null);
  const heading = useRef<HTMLHeadingElement>(null), from = useRef<Topic | null>(null);
  const figure = chosen ?? about.figure ?? 'man';
  useLayoutEffect(() => {
    if (open) { from.current = open[0]; return; }
    // Back on the list, focus returns to the row that was opened.
    if (from.current) document.querySelector<HTMLElement>(`[data-topic="${from.current}"]`)?.focus();
  }, [open]);
  const choose = (next: 'man' | 'woman' | null) => { setChosen(next); onFigure(next); };
  const close = () => { choose(null); setOpen(null); };
  const row = (topics: readonly [Topic, ...Topic[]], title: string, value: string) => <li key={title}><button type="button" data-topic={topics[0]} className="lift-option" disabled={!loaded || busy || needsReload} onClick={() => setOpen(topics)}>
    <span><b>{title}</b><small>{value}</small></span><ChevronRightIcon aria-hidden="true" width="22" height="22" /></button></li>;
  // Forgetting a spot that still hurts also stops the workouts going around it, unless another one there hurts.
  const forgotten = (spot: SoreSpot) => { if (!openSpots(mitra.getState().memory.sore).some(other => other.area === spot.area)) void applyMitraChange(store, mitra, { injuries: (about.injuries ?? []).filter(area => area !== spot.area) }); };
  return open ? <Setup key={open[0]} data={data} topics={open} first={false} figure={figure} onFigure={choose} onBack={close} onFinish={async answers => {
      if (!await saveAnswers(store, answers)) return false;
      // An area that is no longer worked around has no sore spot left in it.
      const areas = careAreas(answers.about.injuries), { memory, remember } = mitra.getState(), over = openSpots(memory.sore).filter(spot => !areas.includes(spot.area));
      if (open.includes('care') && over.length) remember({ ...memory, sore: withSore(memory.sore!, over.map(spot => spot.id), 0, Date.now()) });
      close(); return true;
    }} /> : <div className="lift-screen" data-screen="details">
      <div className="lift-bar"><button type="button" data-app-back className="lift-icon lift-back" aria-label="Back to Home" onClick={onClose}><ChevronLeftIcon aria-hidden="true" width="26" height="26" /></button></div>
      <BodySlot scene={{ frame: 'head', lights: [] }} />
      <div className="lift-foot">
        <h1 ref={heading} tabIndex={-1}>You and your plan</h1>
        <ul role="list" className="welcome-answers">
          {row(['goal'], 'Goal', training.goal ? GOAL_NAMES[training.goal] : 'Not set')}
          {row(['days', 'split'], 'Plan', planText(training))}
          {row(['care'], 'Work around', sentence(areaWords(about.injuries ?? [])) || 'Nothing')}
          <li><button type="button" className="lift-option" disabled={!loaded || busy || needsReload} onClick={() => setUnsuggested(true)}>
            <span><b>Not suggested</b><small>{avoid.join(', ') || 'Nothing'}</small></span><ChevronRightIcon aria-hidden="true" width="22" height="22" /></button></li>
          {row(['about'], 'About you', aboutText(about))}
          {row(['voice'], `How ${COACH_NAME} talks`, VOICES.find(voice => voice.id === voiceOf(data))!.name)}
          <li><button type="button" className="lift-option" onClick={() => setSheet('memory')}><span><b>What {COACH_NAME} remembers</b><small>{memoryText(coach.memory)}</small></span><ChevronRightIcon aria-hidden="true" width="22" height="22" /></button></li>
          <li><button type="button" className="lift-option" onClick={() => setSheet('ai')}><span><b>{COACH_NAME}’s AI</b><small>{aiText(coach)}</small></span><ChevronRightIcon aria-hidden="true" width="22" height="22" /></button></li>
        </ul>
      </div>
      {sheet === 'memory' && <MemorySheet store={mitra} onForgotten={forgotten} onClose={() => setSheet(null)} />}
      {sheet === 'ai' && <AISheet store={mitra} onClose={() => setSheet(null)} />}
      {unsuggested && <LiftSheet title="Not suggested" onClose={() => setUnsuggested(false)}
        note={avoid.length ? 'Lift leaves these out of the workouts it builds. You can still add them yourself.' : 'To leave an exercise out, tap it in a workout you’re about to start and choose “Don’t suggest this”.'}>
        {error && <p role="alert" className="lift-problem">{error}</p>}
        <ul role="list" className="lift-options">{avoid.map(name => <li key={name} className="lift-row"><span>{name}</span>
          <button type="button" className="lift-allow" aria-label={`Suggest ${name} again`} disabled={!loaded || busy || needsReload} onClick={event => {
            // The row goes away with its button, so focus moves to the sheet's heading first.
            event.currentTarget.closest('.lift-sheet')?.querySelector<HTMLElement>('h2')?.focus();
            void store.getState().saveTraining(withAvoided(store.getState().data.training, name, false));
          }}>Suggest again</button></li>)}</ul>
      </LiftSheet>}
    </div>;
}
