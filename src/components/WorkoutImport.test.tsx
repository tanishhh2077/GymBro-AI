import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore, type WorkoutStore } from '@/store/useWorkoutStore';
import { restoreTimeZone, setTimeZone } from '@/testTimeZone';
import { waitUntil } from '@/testWait';
import { WorkoutImport } from './WorkoutImport';
import { dayTimeText } from '@/core/dateText';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const text = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps\n2025-01-02 18:00:00,Synthetic upper,45m,Bench Press,1,60,8';
let root: Root, container: HTMLDivElement, store: WorkoutStore;
let repository: ReturnType<typeof createWorkoutRepository>;
beforeEach(async () => {
  repository = createWorkoutRepository(new IDBFactory()); store = createWorkoutStore(repository); await store.getState().load();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<WorkoutImport store={store} onClose={() => {}} />));
  await act(async () => {
    const select = container.querySelector('select')!; select.value = 'kg'; select.dispatchEvent(new Event('change', { bubbles: true }));
    const input = container.querySelector('input[type="number"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '0'); input.dispatchEvent(new Event('input', { bubbles: true }));
  });
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); });
async function choose(value = text) {
  const input = container.querySelector('input[type="file"]')!;
  const read = FileReader.prototype.readAsArrayBuffer;
  let didRead = false;
  const loaded = new Promise<void>(resolve => {
    vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementationOnce(function(this: FileReader, file) {
      didRead = true; this.addEventListener('loadend', () => resolve(), { once: true }); read.call(this, file);
    });
  });
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([value], 'synthetic.csv')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    if (didRead) await loaded;
  });
}
function button(name: string) { return [...container.querySelectorAll('button')].find(item => item.textContent === name)!; }
async function acknowledgeAndSave() {
  await act(async () => container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  await act(async () => { button('Import additions').click(); await new Promise<void>(resolve => {
    if (!store.getState().busy) { resolve(); return; }
    const off = store.subscribe(state => { if (!state.busy) { off(); resolve(); } });
  }); });
}
it('previews all imported records without writing, then saves once after acknowledgement', async () => {
  const save = vi.spyOn(repository, 'save'); await choose();
  expect(container.textContent).toContain('Import preview'); expect(save).not.toHaveBeenCalled();
  expect(button('Import additions').disabled).toBe(true);
  expect(container.textContent).toContain('60 kg × 8');
  await acknowledgeAndSave(); expect(store.getState().data.history).toHaveLength(1);
  expect(container.textContent).toContain('Imported workout additions saved');
  await choose(); expect(container.textContent).toContain('already on this device'); expect(save).toHaveBeenCalledTimes(1);
});
it('labels an imported start as the start, in the phone time zone, rather than as a UTC instant', async () => {
  // 18:00 at the source's -360 offset is midnight UTC on the next day, which the preview used to show.
  setTimeZone('America/Chicago');
  try {
    await act(async () => {
      const input = container.querySelector('input[type="number"]')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '-360'); input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await choose();
    const start = Date.UTC(2025, 0, 3);
    // History lists a workout by its finish, so the label keeps this start from being read as History's date.
    expect(container.textContent).toContain(`Synthetic upper — Started ${dayTimeText(start)} (kg)`);
    // In Chicago that instant is 6 PM on 2 January, the date and time the source app recorded.
    expect([new Date(start).getDate(), new Date(start).getHours()]).toEqual([2, 18]);
    expect(container.textContent).not.toContain('2025-01-03T00:00:00.000Z');
  } finally { restoreTimeZone(); }
});
it('writes a tiny imported weight in the preview as History writes it, not in exponent notation', async () => {
  await choose(text.replace(',60,8', ',0.0000001,8'));
  expect(container.textContent).toContain('0.0000001 kg × 8'); expect(container.textContent).not.toContain('1e-7');
});
it('names counts of one in the singular in the preview summary', async () => {
  const summary = () => [...container.querySelectorAll('p')].map(item => item.textContent).find(line => line?.includes(' to add; '));
  await choose();
  expect(summary()).toBe('1 completed workout to add; 0 identical workouts skipped; 1 set in file.');
  await acknowledgeAndSave(); await choose();
  expect(summary()).toBe('0 completed workouts to add; 1 identical workout skipped; 1 set in file.');
});
it('invalidates a preview when library data changes or reload starts', async () => {
  await choose(); expect(container.textContent).toContain('Import preview');
  await act(async () => { await store.getState().startWorkout('New', 'kg'); });
  expect(container.textContent).not.toContain('Import preview');
});
it('changing import options invalidates the preview', async () => {
  await choose(); await act(async () => {
    const select = container.querySelector('select')!; select.value = 'lb'; select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(container.textContent).not.toContain('Import preview');
});
it('failed parsing clears an older preview and never saves partial data', async () => {
  await choose(); await choose(text.replace(',60,8', ',60,0'));
  expect(container.querySelector('[role="alert"]')?.textContent).toMatch(/reps/i);
  expect(container.textContent).not.toContain('Import preview'); expect((await repository.load()).history).toHaveLength(0);
});
it('keeps records intact on persistence failure and leaves the failure to the page alert', async () => {
  await choose(); vi.spyOn(repository, 'save').mockRejectedValueOnce(new Error('disk unavailable'));
  await acknowledgeAndSave();
  // App's page alert shows the store error; App.backup checks it appears exactly once.
  expect(store.getState().error).toContain('could not be confirmed');
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect((await repository.load()).history).toHaveLength(0);
});
it('shows a refused save the store did not report', async () => {
  await choose();
  vi.spyOn(store.getState(), 'restoreBackup').mockResolvedValueOnce({ ok: false, message: 'Wait for the current save or load to finish.' });
  await acknowledgeAndSave();
  expect(store.getState().error).toBeNull();
  expect(container.querySelector('[role="alert"]')?.textContent).toBe('Wait for the current save or load to finish.');
});
it('restores as a CSV, so a refusal from the store is worded for the CSV rather than a backup', async () => {
  // The screen checks the revision itself first, so the store's own stale and conflict refusals are a fallback.
  await choose();
  const restore = vi.spyOn(store.getState(), 'restoreBackup');
  await acknowledgeAndSave();
  expect(restore).toHaveBeenCalledWith(expect.objectContaining({ format: 'gymbro-ai-workout-backup' }), expect.any(Number), 'csv');
});
it('asks for the CSV again when a new store interrupts a pending read, and the next choice previews', async () => {
  const second = createWorkoutStore(createWorkoutRepository(new IDBFactory())); await second.getState().load();
  // Hold the first read open so the store change lands while it is pending; later reads use jsdom's FileReader.
  vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementationOnce(() => {});
  await act(async () => {
    const input = container.querySelector('input[type="file"]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [new File([text], 'synthetic.csv')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  // The import's own notice, which takes focus; the reload notice above it keeps a region of its own.
  const notice = () => container.querySelector('[role="status"][tabindex]')?.textContent;
  expect(notice()).toBe('Reading CSV…');
  await act(async () => root.render(<WorkoutImport store={second} onClose={() => {}} />));
  await waitUntil(() => notice() !== 'Reading CSV…', 'the read ends');
  expect(container.querySelector('[role="alert"]')?.textContent).toBe('Saved workouts changed while the CSV was being read. Choose the CSV again.');
  expect(container.textContent).not.toContain('Import preview');
  expect(container.querySelector<HTMLInputElement>('input[type="file"]')!.disabled).toBe(false);
  await choose(); expect(container.textContent).toContain('Import preview');
  expect(container.querySelector('[role="alert"]')).toBeNull();
});
it('explains a changed re-export in CSV terms and what to do next', async () => {
  const noon = text.replace('18:00:00', '12:00:00');
  await choose(noon); await acknowledgeAndSave();
  // The source app's copy gained a rep after the first import.
  await choose(noon.replace(',60,8', ',60,9'));
  expect(container.querySelector('[role="alert"]')?.textContent).toBe('This CSV has a different version of workout "Synthetic upper" ' +
    'dated 2025-01-02, which was imported earlier. Nothing was saved. Use the UTC offset from that import, or delete that workout ' +
    'in History to import this version.');
  // A workout name of up to 80 characters can have no spaces, so the refusal wraps it on a narrow phone.
  expect(container.querySelector('[role="alert"]')?.className).toContain('break-words');
  expect(container.textContent).not.toContain('Import preview');
});

// A screen reader announces a status region when its text changes, not when the region is inserted with its text.
it('says that saved workouts need a reload in a region that was already on the screen', async () => {
  const region = container.querySelector('[role="status"]')!;
  expect(region.hasAttribute('tabindex')).toBe(false);
  expect(region.textContent).toBe('');
  expect(region.className).toBe('sr-only');
  await act(async () => store.setState({ needsReload: true }));
  expect(container.querySelector('[role="status"]')).toBe(region);
  expect(region.textContent).toBe('Reload saved workouts to import.');
  expect(region.className).toBe('');
  await act(async () => store.setState({ needsReload: false }));
  expect(region.textContent).toBe('');
});
// Empty and on screen, the import's own notice still took a gap of the screen's spacing below the last paragraph.
it('keeps its empty notice out of the layout and says the saved message in the same region', async () => {
  const region = container.querySelector('[role="status"][tabindex]')!;
  expect(region.textContent).toBe('');
  expect(region.className).toBe('sr-only');
  await choose();
  await acknowledgeAndSave();
  expect(container.querySelector('[role="status"][tabindex]')).toBe(region);
  expect(region.textContent).toBe('Imported workout additions saved on this device.');
  expect(region.className).toBe('outline-none');
  expect(document.activeElement).toBe(region);
});
