import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { expect, it, vi } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore } from '@/store/useWorkoutStore';
import { emulateChromiumDisabledBlur } from '@/testFocus';
import { waitUntil } from '@/testWait';
import { CompletedWorkoutEditor } from './CompletedWorkoutEditor';
import { WorkoutHistory } from './WorkoutHistory';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
it('opens a correction draft, cancels without writes and retains failed edits through reload', async () => {
  const repository = createWorkoutRepository(new IDBFactory());
  await repository.save(0, { ...emptyWorkoutData(), history: [{ id: 'w', name: 'Upper', unit: 'kg', startedAt: 100, finishedAt: 200,
    exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 8, weight: 60 }] }] }] });
  const store = createWorkoutStore(repository); await store.getState().load();
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
  const click = async (name: string) => {
    const button = [...container.querySelectorAll('button')].find(b => b.textContent === name);
    expect(button, name).toBeTruthy(); await act(async () => { button!.click(); });
  };
  try {
    await act(async () => root.render(<WorkoutHistory store={store} initialId="w" />));
    await click('Edit completed workout');
    const input = container.querySelector<HTMLInputElement>('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Corrected');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // Typed corrections make Cancel ask before discarding them (Q30).
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await click('Cancel workout edit'); expect(confirm).toHaveBeenCalledWith('Discard unsaved changes?');
    expect((await repository.load()).revision).toBe(1);
    await click('Edit completed workout');
    vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk'));
    await act(async () => {
      const name = container.querySelector<HTMLInputElement>('input')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, 'Corrected');
      name.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click('Save corrections');
    expect(container.querySelector<HTMLInputElement>('input')!.value).toBe('Corrected');
    // App's page alert shows the store error; App.store-errors checks it appears exactly once.
    expect(store.getState().error).toContain('could not be confirmed');
    expect(container.querySelector('[role="alert"]')).toBeNull();
    await act(async () => { await store.getState().load(); });
    await click('Save corrections');
    expect((await repository.load()).history[0].name).toBe('Corrected');
    expect(container.querySelector('h1')!.textContent).toBe('Corrected');
  } finally { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); }
});

it.each([true, false])('saves all correction fields together or keeps the whole draft (valid note=%s)', async valid => {
  const repository = createWorkoutRepository(new IDBFactory());
  const workout = { id: 'w', name: 'Upper', unit: 'kg' as const, startedAt: 100, finishedAt: 200, note: 'Original note',
    exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 8, weight: 60 }] }] };
  await repository.save(0, { ...emptyWorkoutData(), history: [workout] });
  const store = createWorkoutStore(repository); await store.getState().load(); const before = await repository.load();
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container); const close = vi.fn();
  try {
    await act(async () => root.render(<CompletedWorkoutEditor store={store} workout={workout} expectedRevision={1} onClose={close} />));
    const name = container.querySelector<HTMLInputElement>('input')!; const note = container.querySelector<HTMLTextAreaElement>('textarea')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, 'Corrected'); name.dispatchEvent(new Event('input', { bubbles: true }));
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(note, valid ? 'New note' : 'bad\u0001note'); note.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const save = vi.spyOn(repository, 'save');
    await act(async () => {
      container.querySelector<HTMLFormElement>('form')!.requestSubmit();
      while (store.getState().busy) await new Promise(resolve => setTimeout(resolve, 1));
    });
    if (valid) {
      expect(save).toHaveBeenCalledTimes(1); expect(close).toHaveBeenCalledTimes(1);
      expect((await repository.load()).history[0]).toMatchObject({ name: 'Corrected', note: 'New note' });
    } else {
      expect(save).not.toHaveBeenCalled(); expect(close).not.toHaveBeenCalled();
      expect(await repository.load()).toEqual(before);
      expect(name.value).toBe('Corrected'); expect(note.value).toBe('bad\u0001note');
      // App's page alert shows the store error; the editor does not repeat it.
      expect(store.getState().error).toContain('control characters');
      expect(container.querySelector('[role="alert"]')).toBeNull();
    }
  } finally { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); }
});

// The save raises the revision before the editor closes, and Chromium rendered that frame: a screen reader could
// announce a second-tab conflict after every successful save.
it('does not report its own saved correction as a change from another tab', async () => {
  const repository = createWorkoutRepository(new IDBFactory());
  const workout = { id: 'w', name: 'Upper', unit: 'kg' as const, startedAt: 100, finishedAt: 200,
    exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 8, weight: 60 }] }] };
  await repository.save(0, { ...emptyWorkoutData(), history: [workout] });
  const store = createWorkoutStore(repository); await store.getState().load();
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container); const close = vi.fn();
  try {
    await act(async () => root.render(<CompletedWorkoutEditor store={store} workout={workout} expectedRevision={1} onClose={close} />));
    await act(async () => {
      const name = container.querySelector<HTMLInputElement>('input')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, 'Corrected');
      name.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      container.querySelector<HTMLFormElement>('form')!.requestSubmit();
      await waitUntil(() => !store.getState().busy, 'the correction is saved');
    });
    // close does not unmount here, so the frame between the save and the close stays on screen.
    expect(close).toHaveBeenCalledTimes(1);
    expect(store.getState().data.revision).toBe(2);
    expect(container.querySelector('[role="alert"]')).toBeNull();
    // A change from another tab after the save is still a conflict.
    await act(async () => { store.setState({ data: { ...store.getState().data, revision: 3 } }); });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Saved workouts changed');
  } finally { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); }
});

it('fills a tiny saved set weight in ordinary decimals and saves it back unchanged', async () => {
  const repository = createWorkoutRepository(new IDBFactory());
  const workout = { id: 'w', name: 'Upper', unit: 'kg' as const, startedAt: 100, finishedAt: 200,
    exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 8, weight: 1e-7 }] }] };
  await repository.save(0, { ...emptyWorkoutData(), history: [workout] });
  const store = createWorkoutStore(repository); await store.getState().load();
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container); const close = vi.fn();
  try {
    await act(async () => root.render(<CompletedWorkoutEditor store={store} workout={workout} expectedRevision={1} onClose={close} />));
    // String(1e-7) is "1e-7", which reads as a code and invites a "correction".
    expect(container.querySelector<HTMLInputElement>('input[id$="-weight"]')!.value).toBe('0.0000001');
    await act(async () => {
      container.querySelector<HTMLFormElement>('form')!.requestSubmit();
      await waitUntil(() => !store.getState().busy, 'the correction is saved');
    });
    expect(close).toHaveBeenCalledTimes(1);
    expect((await repository.load()).history[0].exercises[0].sets[0].weight).toBe(1e-7);
  } finally { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); }
});

it('keeps a refusal beside the form when the store sets no page alert for it', async () => {
  const repository = createWorkoutRepository(new IDBFactory());
  const workout = { id: 'w', name: 'Upper', unit: 'kg' as const, startedAt: 100, finishedAt: 200,
    exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 8, weight: 60 }] }] };
  await repository.save(0, { ...emptyWorkoutData(), history: [workout] });
  const store = createWorkoutStore(repository); await store.getState().load();
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
  try {
    await act(async () => root.render(<CompletedWorkoutEditor store={store} workout={workout} expectedRevision={1} onClose={vi.fn()} />));
    // A save still running elsewhere makes the store refuse without setting its page error.
    await act(async () => { store.setState({ busy: true }); });
    await act(async () => {
      container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(store.getState().error).toBeNull();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe('Wait for the current save or load to finish.');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

// The page alert sits above the editor while Save sits below every set, so a refusal changed nothing on screen,
// and a save that disabled the form left focus on the page body.
it.each([['a blank name', false], ['an unconfirmed save', true]])('returns to the top of the editor after %s', async (_, storage) => {
  const repository = createWorkoutRepository(new IDBFactory());
  const workout = { id: 'w', name: 'Upper', unit: 'kg' as const, startedAt: 100, finishedAt: 200,
    exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 8, weight: 60 }] }] };
  await repository.save(0, { ...emptyWorkoutData(), history: [workout] });
  const store = createWorkoutStore(repository); await store.getState().load();
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
  try {
    await act(async () => root.render(<CompletedWorkoutEditor store={store} workout={workout} expectedRevision={1} onClose={vi.fn()} />));
    emulateChromiumDisabledBlur();
    if (storage) vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk'));
    else await act(async () => {
      const name = container.querySelector<HTMLInputElement>('input')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, '   ');
      name.dispatchEvent(new Event('input', { bubbles: true }));
    });
    document.documentElement.scrollTop = 900;
    const save = [...container.querySelectorAll('button')].find(b => b.textContent === 'Save corrections')!;
    await act(async () => { save.focus(); save.click(); });
    await waitUntil(() => !store.getState().busy && !!store.getState().error, 'the store refuses the save');
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    expect(store.getState().error).toBeTruthy();
    expect(document.activeElement).toBe(container.querySelector('h1'));
    expect(document.documentElement.scrollTop).toBe(0);
  } finally { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); }
});

it('lets an exercise name with no spaces wrap inside its set group instead of widening the page', async () => {
  // jsdom has no layout: in Chromium a legend sizes to its longest word, and break-words does not shrink that, so a
  // 57-letter name pushed the editor 131 px past a 360 px screen. overflow-wrap:anywhere lets the legend shrink.
  const store = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
  const workout = { id: 'w', name: 'Upper', unit: 'kg' as const, startedAt: 100, finishedAt: 200,
    exercises: [{ id: 'e', name: 'Supercalifragilisticexpialidociouspulldownwithneutralgrip', sets: [{ id: 's', reps: 8, weight: 60 }] }] };
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
  try {
    await act(async () => root.render(<CompletedWorkoutEditor store={store} workout={workout} expectedRevision={0} onClose={() => {}} />));
    const legend = [...container.querySelectorAll('legend')].find(el => el.textContent === workout.exercises[0].name)!;
    expect(legend.className).toContain('[overflow-wrap:anywhere]');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

it('gives the weight field room for a long decimal and stacks the fields on a row too narrow for both', async () => {
  // jsdom has no layout. In Chromium at 360 px with Larger text two equal columns left the weight field 137 px, and
  // "0.0000001" scrolled out of sight 6 px past its edge. With padding, outline and the number arrows a field needs
  // 7.2rem for "0.0000001", 6.1rem for "9999.75" and 4.6rem for "1000" reps.
  const store = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
  const workout = { id: 'w', name: 'Upper', unit: 'kg' as const, startedAt: 100, finishedAt: 200,
    exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 1000, weight: 1e-7 }] }] };
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
  const flex = (input: Element) => {
    const field = input.parentElement!;
    expect(field.className).toContain('min-w-0');
    const [, grow, basis] = /flex-\[(\d+)_1_([\d.]+)rem\]/.exec(field.className) ?? [];
    return { grow: Number(grow), basis: Number(basis), row: field.parentElement! };
  };
  try {
    await act(async () => root.render(<CompletedWorkoutEditor store={store} workout={workout} expectedRevision={0} onClose={() => {}} />));
    const reps = flex(container.querySelector('input[id$="-reps"]')!);
    const weight = flex(container.querySelector('input[id$="-weight"]')!);
    expect(reps.basis).toBeGreaterThanOrEqual(4.6);
    expect(weight.basis).toBeGreaterThanOrEqual(7.2);
    expect(weight.grow).toBeGreaterThan(reps.grow);
    // The row wraps, so when both starting widths do not fit (320 or 360 px at Larger text) each field takes the row.
    expect(weight.row).toBe(reps.row);
    expect(weight.row.className).toMatch(/\bflex\b.*\bflex-wrap\b/);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

it('lines up the reps and weight inputs side by side when their labels wrap to different line counts', async () => {
  // jsdom has no layout. In Chromium at 320 and 360 px with Normal text "Exercise 1 set 1 reps" took two lines in its
  // narrow column and the weight label one, so the weight input sat 24 px higher. Bottom-aligned fields line the inputs
  // up only if nothing sits below an input inside its field, so the "≈ lb" hint lives in a row of its own whose
  // columns repeat the field columns: under the weight field side by side, straight below it when stacked.
  const store = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
  const workout = { id: 'w', name: 'Upper', unit: 'kg' as const, startedAt: 100, finishedAt: 200,
    exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 5, weight: 100 }] }] };
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container);
  const columns = (row: Element) => [...row.children].map(child => /flex-\[[^\]]+\]/.exec(child.className)?.[0]);
  try {
    await act(async () => root.render(<CompletedWorkoutEditor store={store} workout={workout} expectedRevision={0} onClose={() => {}} />));
    const reps = container.querySelector('input[id$="-reps"]')!;
    const weight = container.querySelector('input[id$="-weight"]')!;
    const row = reps.parentElement!.parentElement!;
    expect(row.className).toMatch(/\bitems-end\b/);
    for (const input of [reps, weight]) {
      const field = input.parentElement!;
      expect(field.lastElementChild).toBe(input);
      expect(field.firstElementChild!.tagName).toBe('LABEL');
      expect(field.firstElementChild!.className).toMatch(/\bblock\b/);
    }
    const hint = [...container.querySelectorAll('p')].find(p => p.textContent?.startsWith('≈'))!;
    expect(hint.textContent).toBe('≈ 220.5 lb');
    const hintRow = hint.parentElement!.parentElement!;
    expect(hintRow).toBe(row.nextElementSibling);
    expect(columns(hintRow)).toEqual(columns(row));
    expect(hintRow.children[1]).toBe(hint.parentElement);
    expect(hintRow.children[0].getAttribute('aria-hidden')).toBe('true');
    // A row gap would add space under the empty spacer's line when the columns stack.
    expect(hintRow.className).toMatch(/\bflex-wrap\b/);
    expect(hintRow.className).not.toMatch(/\bgap-\d/);
  } finally { await act(async () => root.unmount()); container.remove(); }
});
