import { useMemo, useState } from 'react';
import type { WorkoutData } from '@/types/workout';
import type { MuscleGroup } from '@/types/training';
import { buildExerciseLibrary, searchExerciseLibrary } from '@/core/exerciseCatalog';
import { groupFor, GROUP_NAMES } from '@/core/liftPlan';
import { isAvoided } from '@/core/trainingPlan';
import { LiftSheet } from './LiftSheet';

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Every built-in and saved exercise, today's muscles first, or a new name typed in. */
export function ExerciseChooser({ data, groups, have, swapping, onChoose, onClose }: {
  data: WorkoutData; groups: readonly MuscleGroup[]; have: readonly string[]; swapping?: string;
  onChoose: (name: string) => void; onClose: () => void;
}) {
  const [text, setText] = useState('');
  const library = useMemo(() => buildExerciseLibrary(data), [data]);
  const first = swapping === undefined ? groups : [groupFor(swapping)];
  const { training } = data, avoided = (name: string) => isAvoided(name, training?.avoid);
  const rank = (name: string) => { if (avoided(name)) return 2; const group = groupFor(name); return group && first.includes(group) ? 0 : 1; };
  const found = searchExerciseLibrary(library, text).filter(option => !have.includes(option.name));
  // With words typed the best match leads; without, today's muscles do, and exercises not to be suggested come last.
  const shown = tidy(text) ? found : [...found].sort((a, b) => rank(a.name) - rank(b.name));
  const typed = tidy(text), known = library.some(option => option.name.toLowerCase() === typed.toLowerCase());
  return <LiftSheet tall title={swapping === undefined ? 'Add exercise' : `Swap ${swapping}`} onClose={onClose}>
    <input className="lift-field" type="search" value={text} maxLength={80} autoComplete="off" enterKeyHint="search" aria-label="Search or type a new exercise"
      placeholder="Search or type a new one" onChange={event => setText(event.target.value)} />
    <ul role="list" className="lift-options">
      {typed && !known && <li><button type="button" className="lift-row" onClick={() => onChoose(typed)}><span>Add “{typed}”</span><span className="lift-dim">New</span></button></li>}
      {shown.map(option => { const group = groupFor(option.name); return <li key={option.name}><button type="button" className="lift-row" onClick={() => onChoose(option.name)}>
        <span>{option.name}</span><span className="lift-dim">{avoided(option.name) ? 'Not suggested' : group ? GROUP_NAMES[group] : 'Yours'}</span></button></li>; })}
    </ul>
    {typed && known && !shown.length && <p className="lift-dim">That one is already in this workout.</p>}
  </LiftSheet>;
}
