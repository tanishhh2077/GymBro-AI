import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyWorkoutData, WorkoutError } from '@/core/workouts';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import type { BodyEntry } from '@/types/body';
import { BodyLog } from './BodyLog';
import { createUnsavedChanges, DISCARD_MESSAGE, UnsavedChangesContext } from './unsavedChanges';

vi.setConfig({ testTimeout: 30_000 });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('BodyLog', () => {
  let root: Root;
  let container: HTMLDivElement;
  let store: WorkoutStore;
  let repository: ReturnType<typeof createWorkoutRepository>;

  function idle() {
    if (!store.getState().busy) return Promise.resolve();
    return new Promise<void>(resolve => {
      const unsubscribe = store.subscribe(state => {
        if (!state.busy) {
          unsubscribe();
          resolve();
        }
      });
    });
  }

  beforeEach(() => {
    repository = createWorkoutRepository(new IDBFactory());
    store = createWorkoutStore(repository);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  // Heading levels in reading order, e.g. "1 Body log".
  function outline() {
    return [...container.querySelectorAll('h1, h2, h3, h4, h5, h6')].map(h => `${h.tagName.slice(1)} ${h.textContent}`);
  }

  function expectNoSkippedLevel() {
    const levels = outline().map(entry => Number(entry.split(' ')[0]));
    levels.forEach((level, index) => {
      if (index > 0) expect(level - levels[index - 1], outline().join(' > ')).toBeLessThanOrEqual(1);
    });
  }

  it('renders header, empty state and navigates onHome', async () => {
    await store.getState().load();
    const onHome = vi.fn();

    await act(async () => {
      root.render(<BodyLog store={store} onHome={onHome} />);
    });

    expect(container.querySelector('h1')?.textContent).toBe('Body log');
    expect(container.textContent).toContain('No body log entries yet.');
    // With nothing logged, the empty trend and its two selects would only repeat the list's empty state.
    expect(container.textContent).not.toContain('trend');
    expect(container.querySelector('select')).toBeNull();

    const homeBtn = [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Back to Workout');
    expect(homeBtn).toBeTruthy();

    await act(async () => {
      homeBtn?.click();
    });

    expect(onHome).toHaveBeenCalled();
  });

  it('does not call the body log empty, or offer a form the store would refuse, before saved data opens', async () => {
    await act(async () => {
      root.render(<BodyLog store={store} onHome={vi.fn()} />);
    });
    expect(container.textContent).not.toContain('No body log entries yet.');
    expect(container.textContent).toContain('Open saved workouts to view the body log.');
    const add = () => [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Add entry')!;
    expect(add().disabled).toBe(true);

    await act(async () => { await store.getState().load(); });
    expect(container.textContent).toContain('No body log entries yet.');
    expect(add().disabled).toBe(false);
    // After an unconfirmed save the store refuses edits until a reload, so the form would lose what was typed.
    await act(async () => { store.setState({ needsReload: true }); });
    expect(add().disabled).toBe(true);
  });

  it('guards onHome with useConfirmLeave when unsaved changes exist in form', async () => {
    await store.getState().load();
    const onHome = vi.fn();
    const unsaved = createUnsavedChanges();

    await act(async () => {
      root.render(
        <UnsavedChangesContext.Provider value={unsaved}>
          <BodyLog store={store} onHome={onHome} />
        </UnsavedChangesContext.Provider>
      );
    });

    // Open add form
    const addBtn = [...container.querySelectorAll('button')].find(b => /add entry/i.test(b.textContent ?? ''));
    await act(async () => {
      addBtn?.click();
    });

    // Type a value to make form dirty
    const weightInput = container.querySelector('input[type="number"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(weightInput, '185');
      weightInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(unsaved.forms.size).toBe(1);

    // Clicking home prompts confirmation
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const homeBtn = [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Back to Workout');

    await act(async () => {
      homeBtn?.click();
    });

    expect(confirmSpy).toHaveBeenCalledWith(DISCARD_MESSAGE);
    expect(onHome).not.toHaveBeenCalled();

    // Now accept discard
    confirmSpy.mockReturnValue(true);
    await act(async () => {
      homeBtn?.click();
    });
    expect(onHome).toHaveBeenCalled();
  });

  it('lists body entries newest first and displays formatted weight and measurements', async () => {
    const older: BodyEntry = {
      id: 'b1',
      date: new Date(2026, 10, 1).getTime(),
      weight: 180,
      unit: 'lb',
      measurements: { waist: 34 },
      lengthUnit: 'in',
    };
    const newer: BodyEntry = {
      id: 'b2',
      date: new Date(2026, 10, 5).getTime(),
      weight: 178.5,
      unit: 'lb',
      measurements: { waist: 33.5, chest: 42 },
      lengthUnit: 'in',
      note: 'Looking leaner',
    };

    await repository.save(0, { ...emptyWorkoutData(), revision: 0, bodyLog: [older, newer] });
    await store.getState().load();

    await act(async () => {
      root.render(<BodyLog store={store} onHome={() => {}} />);
    });

    const articles = container.querySelectorAll('article');
    expect(articles.length).toBe(2);
    // Rows in one hairline-separated list, not a card around each entry.
    const list = container.querySelector('ul[role="list"]');
    expect(list?.querySelectorAll(':scope > li > article')).toHaveLength(2);
    expect(list?.closest('.card')).toBeNull();
    expect(list?.querySelector('.card')).toBeNull();
    expect(outline()).toEqual([
      '1 Body log',
      '2 Body weight trend',
      '2 Entries',
      `3 ${new Date(2026, 10, 5).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}`,
      `3 ${new Date(2026, 10, 1).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}`,
    ]);

    // Newest first: articles[0] corresponds to newer entry
    expect(articles[0].textContent).toContain('178.5 lb');
    expect(articles[0].textContent).toContain('Waist: 33.5 in');
    expect(articles[0].textContent).toContain('Chest: 42 in');
    expect(articles[0].textContent).toContain('Looking leaner');

    expect(articles[1].textContent).toContain('180 lb');
    expect(articles[1].textContent).toContain('Waist: 34 in');
  });

  it('writes tiny logged values in ordinary decimal notation instead of exponent notation', async () => {
    const entry: BodyEntry = {
      id: 'b1',
      date: new Date(2026, 10, 1).getTime(),
      weight: 1e-10,
      unit: 'kg',
      measurements: { waist: 2.5e-8 },
      lengthUnit: 'cm',
    };
    await repository.save(0, { ...emptyWorkoutData(), revision: 0, bodyLog: [entry] });
    await store.getState().load();

    await act(async () => {
      root.render(<BodyLog store={store} onHome={() => {}} />);
    });

    const article = container.querySelector('article')!;
    expect(article.textContent).toContain('0.0000000001 kg');
    expect(article.textContent).toContain('Waist: 0.000000025 cm');
    expect(article.textContent).not.toMatch(/\de-\d/);
    // jsdom has no layout: at 360 px with Larger text a 20-decimal weight overflowed the row while the date
    // wrapped to three lines, so the figure may wrap and the date keeps its width.
    const figure = article.querySelector('.figure')!.parentElement!;
    expect(figure.className).toContain('min-w-0');
    expect(figure.className).toContain('[overflow-wrap:anywhere]');
    expect(figure.className).not.toContain('shrink-0');
    expect(article.querySelector('h3')!.className).toContain('shrink-0');
  });

  it('deletes an entry after confirmation dialog', async () => {
    const entry: BodyEntry = {
      id: 'b1',
      date: new Date(2026, 10, 1).getTime(),
      weight: 180,
      unit: 'lb',
    };
    await repository.save(0, { ...emptyWorkoutData(), revision: 0, bodyLog: [entry] });
    await store.getState().load();

    vi.spyOn(window, 'confirm').mockReturnValue(true);

    await act(async () => {
      root.render(<BodyLog store={store} onHome={() => {}} />);
    });

    const deleteBtn = [...container.querySelectorAll('button')].find(b => /delete/i.test(b.getAttribute('aria-label') ?? '') || /delete/i.test(b.textContent ?? ''));
    expect(deleteBtn).toBeTruthy();

    await act(async () => {
      deleteBtn?.click();
      await idle();
    });

    expect(window.confirm).toHaveBeenCalled();
    expect(store.getState().data.bodyLog?.length ?? 0).toBe(0);
    expect(container.textContent).toContain('Body log entry deleted.');
  });

  it('does not delete when confirmation is cancelled', async () => {
    const entry: BodyEntry = {
      id: 'b1',
      date: new Date(2026, 10, 1).getTime(),
      weight: 180,
      unit: 'lb',
    };
    await repository.save(0, { ...emptyWorkoutData(), revision: 0, bodyLog: [entry] });
    await store.getState().load();

    vi.spyOn(window, 'confirm').mockReturnValue(false);

    await act(async () => {
      root.render(<BodyLog store={store} onHome={() => {}} />);
    });

    const deleteBtn = [...container.querySelectorAll('button')].find(b => /delete/i.test(b.getAttribute('aria-label') ?? '') || /delete/i.test(b.textContent ?? ''));

    await act(async () => {
      deleteBtn?.click();
      await idle();
    });

    expect(window.confirm).toHaveBeenCalled();
    expect(store.getState().data.bodyLog?.length ?? 0).toBe(1);
  });

  it('tells entries on the same date apart by what they record, in their names and the delete question', async () => {
    const day = new Date(2026, 11, 24).getTime();
    await repository.save(0, { ...emptyWorkoutData(), revision: 0, bodyLog: [
      { id: 'b1', date: day, weight: 81.9, unit: 'kg' },
      { id: 'b2', date: day, measurements: { waist: 33.5, chest: 40 }, lengthUnit: 'in' },
      { id: 'b3', date: new Date(2026, 11, 20).getTime(), weight: 82, unit: 'kg' },
    ] });
    await store.getState().load();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await act(async () => { root.render(<BodyLog store={store} onHome={() => {}} />); });

    const names = (selector: string) => [...container.querySelectorAll(selector)].map(el => el.getAttribute('aria-label'));
    expect(names('article')).toEqual(['Body log entry for 2026-12-24, chest 40 in, waist 33.5 in',
      'Body log entry for 2026-12-24, 81.9 kg', 'Body log entry for 2026-12-20']);
    expect(names('button[data-entry-action="edit"]')).toEqual(['Edit entry for 2026-12-24, chest 40 in, waist 33.5 in',
      'Edit entry for 2026-12-24, 81.9 kg', 'Edit entry for 2026-12-20']);
    const deletes = [...container.querySelectorAll('button')].filter(b => b.textContent?.trim() === 'Delete');
    expect(deletes.map(b => b.getAttribute('aria-label'))).toEqual(['Delete entry for 2026-12-24, chest 40 in, waist 33.5 in',
      'Delete entry for 2026-12-24, 81.9 kg', 'Delete entry for 2026-12-20']);
    await act(async () => deletes[1].click());
    expect(confirm).toHaveBeenLastCalledWith('Delete body log entry for 2026-12-24, 81.9 kg?');
    await act(async () => deletes[2].click());
    expect(confirm).toHaveBeenLastCalledWith('Delete body log entry for 2026-12-20?');
  });

  it('opens add form, creates an entry, and closes form with success notice', async () => {
    await store.getState().load();

    await act(async () => {
      root.render(<BodyLog store={store} onHome={() => {}} />);
    });

    const addBtn = [...container.querySelectorAll('button')].find(b => /add entry/i.test(b.textContent ?? ''));
    expect(addBtn).toBeTruthy();

    await act(async () => {
      addBtn?.click();
    });

    expect(container.querySelector('form')).toBeTruthy();
    // The form's own heading sits inside Entries, so the outline never jumps from h1 to h3.
    expectNoSkippedLevel();

    const weightInput = container.querySelector('input[type="number"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(weightInput, '190');
      weightInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    await act(async () => {
      container.querySelector<HTMLFormElement>('form')!.requestSubmit();
      await idle();
    });

    expect(container.querySelector('form')).toBeNull();
    expect(container.textContent).toContain('Body log entry saved.');
    expect(store.getState().data.bodyLog?.length).toBe(1);
  });

  it('saves a new entry once when the first save landed but could not be confirmed', async () => {
    await store.getState().load();
    // The write is stored, but the app hears a failure, as when the commit finishes after the 10 s bound.
    const save = repository.save;
    vi.spyOn(repository, 'save').mockImplementationOnce(async (revision, next) => {
      await save(revision, next);
      throw new WorkoutError('storage', 'The save or read could not be confirmed. Reload saved workouts before trying again.');
    });
    await act(async () => {
      root.render(<BodyLog store={store} onHome={() => {}} />);
    });
    await act(async () => {
      [...container.querySelectorAll('button')].find(b => /add entry/i.test(b.textContent ?? ''))!.click();
    });
    const weightInput = container.querySelector('input[type="number"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(weightInput, '190');
      weightInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      container.querySelector<HTMLFormElement>('form')!.requestSubmit();
      await idle();
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('could not be confirmed');
    expect((await repository.load()).bodyLog).toHaveLength(1);

    // The app's Reload saved workouts button reloads in place, so the form and its values stay.
    await act(async () => { await store.getState().load(); });
    expect(container.querySelector<HTMLInputElement>('input[type="number"]')!.value).toBe('190');
    await act(async () => {
      container.querySelector<HTMLFormElement>('form')!.requestSubmit();
      await idle();
    });

    expect(container.querySelector('form')).toBeNull();
    expect(container.textContent).toContain('Body log entry saved.');
    expect((await repository.load()).bodyLog?.map(entry => entry.weight)).toEqual([190]);
    expect(container.querySelectorAll('article')).toHaveLength(1);
  });

  it('gives each newly opened add form its own entry', async () => {
    await store.getState().load();
    await act(async () => {
      root.render(<BodyLog store={store} onHome={() => {}} />);
    });
    for (const weight of ['190', '191']) {
      await act(async () => {
        [...container.querySelectorAll('button')].find(b => /add entry/i.test(b.textContent ?? ''))!.click();
      });
      const weightInput = container.querySelector('input[type="number"]') as HTMLInputElement;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(weightInput, weight);
        weightInput.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => {
        container.querySelector<HTMLFormElement>('form')!.requestSubmit();
        await idle();
      });
    }
    expect((await repository.load()).bodyLog?.map(entry => entry.weight)).toEqual([190, 191]);
  });

  it('opens edit form, updates entry, and refreshes the row and chart', async () => {
    const entry: BodyEntry = {
      id: 'b1',
      date: new Date(2026, 10, 1).getTime(),
      weight: 180,
      unit: 'lb',
    };
    await repository.save(0, { ...emptyWorkoutData(), revision: 0, bodyLog: [entry] });
    await store.getState().load();

    await act(async () => {
      root.render(<BodyLog store={store} onHome={() => {}} />);
    });

    const editBtn = [...container.querySelectorAll('button')].find(b => /edit/i.test(b.getAttribute('aria-label') ?? '') || /edit/i.test(b.textContent ?? ''));
    expect(editBtn).toBeTruthy();

    await act(async () => {
      editBtn?.click();
    });

    expect(container.querySelector('form')).toBeTruthy();
    expectNoSkippedLevel();
    expect(outline().indexOf('2 Entries')).toBeLessThan(outline().indexOf('3 Edit body log entry'));

    const weightInput = container.querySelector('input[type="number"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(weightInput, '184');
      weightInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    await act(async () => {
      container.querySelector<HTMLFormElement>('form')!.requestSubmit();
      await idle();
    });

    expect(container.querySelector('form')).toBeNull();
    expect(container.textContent).toContain('Body log entry saved.');
    expect(store.getState().data.bodyLog?.[0].weight).toBe(184);
    expect(container.querySelector('article')?.textContent).toContain('184 lb');
  });
});
