import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RecordedSet } from '@/types/progress';
import { WorkoutProgressChart } from './WorkoutProgressChart';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('WorkoutProgressChart converted axis tick labels', () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it('shows converted unit in axis ticks as "≈ …" for standard loaded workouts', async () => {
    const workouts: RecordedSet[] = [
      { workoutId: 'w1', workoutName: 'Leg Day', finishedAt: 1000, exerciseId: 'e1', setId: 's1', reps: 5, weight: 100 },
    ];

    await act(async () => {
      root.render(<WorkoutProgressChart workouts={workouts} unit="kg" />);
    });

    const axis = container.querySelector('[aria-hidden="true"]');
    expect(axis).toBeTruthy();
    const text = axis!.textContent ?? '';

    // Primary values
    expect(text).toContain('100');
    expect(text).toContain('50');
    expect(text).toContain('0');

    // Converted values with ≈
    expect(text).toContain('≈ 220.5 lb');
    expect(text).toContain('≈ 110 lb');
    expect(text).toContain('≈ 0 lb');
  });

  it('formats converted units for lb correctly', async () => {
    const workouts: RecordedSet[] = [
      { workoutId: 'w1', workoutName: 'Chest Day', finishedAt: 1000, exerciseId: 'e1', setId: 's1', reps: 5, weight: 100 },
    ];

    await act(async () => {
      root.render(<WorkoutProgressChart workouts={workouts} unit="lb" />);
    });

    const axis = container.querySelector('[aria-hidden="true"]');
    expect(axis).toBeTruthy();
    const text = axis!.textContent ?? '';

    expect(text).toContain('≈ 45.5 kg');
    expect(text).toContain('≈ 22.5 kg');
    expect(text).toContain('≈ 0 kg');
  });

  it('shows correct converted signs and unicode minus for negative assisted bodyweight ticks', async () => {
    const workouts: RecordedSet[] = [
      { workoutId: 'w1', workoutName: 'Pull Day 1', finishedAt: 1000, exerciseId: 'e1', setId: 's1', reps: 5, weight: 20 },
      { workoutId: 'w2', workoutName: 'Pull Day 2', finishedAt: 2000, exerciseId: 'e1', setId: 's2', reps: 5, weight: -20 },
    ];

    await act(async () => {
      root.render(<WorkoutProgressChart workouts={workouts} unit="kg" bodyweight />);
    });

    const axis = container.querySelector('[aria-hidden="true"]');
    expect(axis).toBeTruthy();
    const text = axis!.textContent ?? '';

    // Primary bodyweight labels (+20, 0, −20 with unicode minus)
    expect(text).toContain('+20');
    expect(text).toContain('0');
    expect(text).toContain('−20');

    // Converted bodyweight labels (+44 lb, 0 lb, −44 lb with unicode minus)
    expect(text).toContain('≈ +44 lb');
    expect(text).toContain('≈ 0 lb');
    expect(text).toContain('≈ −44 lb');
  });

  it('labels the axis with the exact logged weights instead of rounding them', async () => {
    const set = (id: string, weight: number): RecordedSet =>
      ({ workoutId: id, workoutName: id, finishedAt: Number(id.slice(1)), exerciseId: 'e', setId: id, reps: 5, weight });
    const ticks = () => [...container.querySelectorAll('[aria-hidden="true"] > span > span:first-child')].map(span => span.textContent);

    // The heaviest point sits on the top line, so "103" there would claim a load nobody lifted.
    await act(async () => { root.render(<WorkoutProgressChart workouts={[set('w1', 102.5), set('w2', 102.5)]} unit="kg" />); });
    expect(ticks()).toEqual(['102.5', '51.25', '0']);

    await act(async () => { root.render(<WorkoutProgressChart workouts={[set('w1', 1002.5), set('w2', 1005)]} unit="lb" />); });
    expect(ticks()).toEqual(['1,005', '502.5', '0']);

    await act(async () => { root.render(<WorkoutProgressChart workouts={[set('w1', 142.5), set('w2', 137.5)]} unit="lb" />); });
    expect(ticks()).toEqual(['142.5', '71.25', '0']);
  });

  it('sizes the label column to its widest exact tick instead of a fixed width', async () => {
    const set = (id: string, weight: number): RecordedSet =>
      ({ workoutId: id, workoutName: id, finishedAt: Number(id.slice(1)), exerciseId: 'e', setId: id, reps: 1, weight });
    await act(async () => { root.render(<WorkoutProgressChart workouts={[set('w1', 9999.875), set('w2', 9999.5)]} unit="kg" bodyweight />); });
    const column = container.querySelector<HTMLElement>('[aria-hidden="true"]')!;
    // jsdom has no layout, so this checks the structure the browser sizes from: a fixed width let "+4,999.9375" spill
    // past the column's left edge at Larger text, while in-flow copies of every label make the column at least that wide.
    expect(column.className).not.toMatch(/(^|\s)w-/);
    const sizer = column.querySelector<HTMLElement>(':scope > div')!;
    expect(sizer.className).toContain('invisible');
    expect([...sizer.children].map(line => line.textContent)).toEqual(
      ['+9,999.875', '≈ +22046 lb', '+4,999.9375', '≈ +11023 lb', '0', '≈ 0 lb']);
  });

  it('ends an all-assisted scale at bodyweight instead of an added load nobody logged', async () => {
    const set = (id: string, weight: number): RecordedSet =>
      ({ workoutId: id, workoutName: id, finishedAt: Number(id.slice(1)), exerciseId: 'e', setId: id, reps: 8, weight });
    const ticks = () => [...container.querySelectorAll('[aria-hidden="true"] > span > span:first-child')].map(span => span.textContent);

    await act(async () => { root.render(<WorkoutProgressChart workouts={[set('w1', -20), set('w2', -20)]} unit="kg" bodyweight />); });
    expect(ticks()).toEqual(['0', '−10', '−20']);

    // A flat series still needs a span to draw, so all-bodyweight sets keep their one-unit scale.
    await act(async () => { root.render(<WorkoutProgressChart workouts={[set('w1', 0), set('w2', 0)]} unit="kg" bodyweight />); });
    expect(ticks()).toEqual(['+1', '+0.5', '0']);
  });

  it('labels a tiny assisted load exactly instead of rounding it to 0, as the workout table writes it', async () => {
    const set = (id: string, weight: number): RecordedSet =>
      ({ workoutId: id, workoutName: id, finishedAt: Number(id.slice(1)), exerciseId: 'e', setId: id, reps: 8, weight });
    const ticks = () => [...container.querySelectorAll('[aria-hidden="true"] > span > span:first-child')].map(span => span.textContent);

    // 20 decimals still fit a phone in ordinary notation; past that the label keeps scientific notation, as formatWeight does.
    await act(async () => { root.render(<WorkoutProgressChart workouts={[set('w1', -1e-20), set('w2', -1e-20)]} unit="kg" bodyweight />); });
    expect(ticks()).toEqual(['+1', '+0.5', '−0.00000000000000000001']);

    await act(async () => { root.render(<WorkoutProgressChart workouts={[set('w1', -1e-25), set('w2', -1.5e-20)]} unit="kg" bodyweight />); });
    expect(ticks()).toEqual(['+1', '+0.5', '−1.5E-20']);

    await act(async () => { root.render(<WorkoutProgressChart workouts={[set('w1', -3e-25), set('w2', -3e-25)]} unit="lb" bodyweight />); });
    expect(ticks()).toEqual(['+1', '+0.5', '−3E-25']);
  });

  it('makes SVG chart focusable for keyboard users with tabIndex={0} and accessible role and label', async () => {
    const workouts: RecordedSet[] = [
      { workoutId: 'w1', workoutName: 'Leg Day', finishedAt: 1000, exerciseId: 'e1', setId: 's1', reps: 5, weight: 100 },
    ];

    await act(async () => {
      root.render(<WorkoutProgressChart workouts={workouts} unit="kg" />);
    });

    const svg = container.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute('role')).toBe('img');
    expect(svg?.getAttribute('tabindex')).toBe('0');
    const titleId = svg?.getAttribute('aria-labelledby');
    expect(titleId).toBeTruthy();
    const title = document.getElementById(titleId!);
    expect(title?.textContent).toBe('Heaviest logged load per completed workout (kg)');
  });

  // The chart showed a 1 px focus:ring, which also appeared after a tap. Buttons and links draw a 2 px accent
  // outline 4 px out (index.css), and only for keyboard focus.
  it('draws the same keyboard-only 2 px accent outline as the rest of the app on the focusable chart', async () => {
    const workouts: RecordedSet[] = [
      { workoutId: 'w1', workoutName: 'Leg Day', finishedAt: 1000, exerciseId: 'e1', setId: 's1', reps: 5, weight: 100 },
    ];
    await act(async () => { root.render(<WorkoutProgressChart workouts={workouts} unit="kg" />); });
    const tokens = container.querySelector('svg')!.getAttribute('class')!.split(/\s+/);
    // Chromium's SVG style draws an "auto" ring on any focused SVG, so focus without -visible must remove it.
    expect(tokens.filter(token => token.startsWith('focus:'))).toEqual(['focus:outline-none']);
    expect(tokens.filter(token => /^focus-visible:(outline|ring)/.test(token)).sort()).toEqual([
      'focus-visible:outline', 'focus-visible:outline-2', 'focus-visible:outline-accent', 'focus-visible:outline-offset-4',
    ]);
  });
});
