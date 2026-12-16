import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Workout, WorkoutData } from '@/types/workout';
import { WorkoutProgress } from './WorkoutProgress';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;

function workout(id: string, day: number, names: readonly string[]): Workout {
  return {
    id, name: `Workout ${id}`, unit: 'kg', startedAt: 0, finishedAt: new Date(2026, 10, day, 10).getTime(),
    exercises: names.map((name, index) => ({ id: `${id}-${index}`, name, sets: [{ id: `${id}-${index}-set`, reps: 5, weight: 60 + index }] })),
  };
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

const rowLabels = () => [...container.querySelectorAll('button[data-group-key]')].map(button => button.querySelector('span')!.textContent);
/** What a reader sees: composed accents, no invisible format characters, collapsed spaces as HTML renders them. */
const looks = (text: string | null) => text!.normalize('NFC').replace(/\p{Cf}/gu, '').replace(/\s+/g, ' ');
const optionLabels = () => [...container.querySelectorAll<HTMLOptionElement>('#progress-exercise option')].map(option => option.textContent);

describe('WorkoutProgress exact names that look alike', () => {
  it('keeps names that differ only in hidden spacing or encoding separate and labels them apart', async () => {
    const data: WorkoutData = { version: 4, revision: 1, active: null, history: [
      workout('a', 1, ['Bench press', 'Café row']),
      // A double space, a decomposed "é" and a zero-width space render exactly like the names above.
      workout('b', 2, ['Bench  press', 'Café row', 'Bench​ press']),
    ], goals: [
      { id: 'g1', name: 'Bench  press', unit: 'kg', weight: 100, reps: 5, createdAt: 0 },
      { id: 'g2', name: 'Bench press', unit: 'kg', weight: 100, reps: 5, createdAt: 0 },
    ] };
    await act(async () => {
      root.render(<WorkoutProgress data={data} available onHistory={vi.fn()} />);
    });

    // Five exact names stay five groups; the marker never merges them.
    expect(rowLabels()).toHaveLength(5);
    expect(new Set(rowLabels().map(looks)).size).toBe(5);
    expect(new Set(optionLabels().map(looks)).size).toBe(5);
    expect(rowLabels()).toContain('Bench press (kg, spelling 2)');
    expect(rowLabels()).toContain('Café row (kg, spelling 2)');
    expect(container.textContent).toContain('look alike but were saved with different spacing or characters');

    const goalTitles = [...container.querySelectorAll('article[data-goal-id] h3')].map(title => looks(title.textContent));
    expect(new Set(goalTitles).size).toBe(2);
    expect(goalTitles.every(title => /, spelling \d\)$/.test(title))).toBe(true);
  });

  it('adds no marker when names already look different, such as by letter case', async () => {
    const data: WorkoutData = { version: 4, revision: 1, active: null, history: [workout('a', 1, ['Bench press', 'bench press'])] };
    await act(async () => {
      root.render(<WorkoutProgress data={data} available onHistory={vi.fn()} />);
    });

    expect(rowLabels()).toEqual(['Bench press (kg)', 'bench press (kg)']);
    expect(container.textContent).not.toContain('spelling');
  });
});
