import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { ANALYSIS_EXERCISES } from '@/core/analysisExercises';
import { M1_LIMITS } from '@/core/processingLimits';
import { HelpCenter } from './HelpCenter';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

it('explains logging, privacy and honest video limits and returns Home', () => {
  const close = vi.fn();
  act(() => root.render(<HelpCenter onClose={close} />));
  // Matches the Analyze screen's filming guide, which covers all 31 exercises, not only the bench press.
  expect(container.textContent).toContain('including hands and feet');
  expect(container.textContent).toContain('not validated technique');
  expect(container.textContent).toContain('Regular');
  expect(container.textContent).toContain('device');
  act(() => container.querySelector('button')!.click());
  expect(close).toHaveBeenCalledOnce();
});

it('searches case-insensitive words, shows an empty result and clears search', () => {
  act(() => root.render(<HelpCenter onClose={() => {}} />));
  const input = container.querySelector('input')!;
  function search(value: string) {
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  search('BACKUP restore');
  expect(container.querySelectorAll('article')).toHaveLength(1);
  expect(container.textContent).toContain('Backup and restore');
  // The status is announced to screen readers after each search.
  expect(container.querySelector('[role=status]')!.textContent).toBe('1 help topic');
  search('unmatched-xyz');
  expect(container.querySelectorAll('article')).toHaveLength(0);
  expect(container.textContent).toContain('No help topics match');
  act(() => [...container.querySelectorAll('button')].find(button => button.textContent === 'Clear search')!.click());
  expect(container.querySelectorAll('article').length).toBeGreaterThan(3);
});

/** Renders Help, searches it like a person would, and returns the matching topics' text. */
function searchHelp(value: string) {
  act(() => root.render(<HelpCenter onClose={() => {}} />));
  const input = container.querySelector('input')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return [...container.querySelectorAll('article')].map(article => article.textContent).join('\n');
}

// An iPhone keyboard types a curly apostrophe and most Android keyboards a straight one; Help's text has both.
it('finds a word with an apostrophe whichever apostrophe the keyboard types', () => {
  expect(searchHelp("exercise's default rest")).toContain('Default rest, in Exercise settings');
  expect(searchHelp('exercise’s recommended camera view')).toContain('Filming an exercise video');
  expect(searchHelp("timer's custom minutes")).toContain('take whole numbers');
});

it('explains bodyweight loads, finished-workout corrections and the rest timer options', () => {
  // Words of the Workout editor's Exercise settings and the timer's options, so a reader can find each control.
  const text = searchHelp('bodyweight');
  expect(text).toContain('tick Bodyweight exercise');
  expect(text).toContain('a negative number for assistance');
  expect(searchHelp('correct')).toContain('open it in History and select Edit completed workout or Delete workout');
  const rest = searchHelp('rest timer');
  expect(rest).toContain('Start rest automatically after logging a set');
  expect(rest).toContain('Default rest');
  expect(rest).toContain('remembered on this device for that exact exercise name');
  expect(rest).toContain('reset on reload or a new workout');
  expect(rest).not.toContain('without a background notification');
});

it('answers why a typed or pasted number was refused', () => {
  // A keypad comma dropped by a number field (22,5 saved as 225) is refused; the advice matches the field's own alert.
  const text = searchHelp('comma');
  expect(text).toContain('Why a number was refused');
  expect(text).toContain('refuses the save and keeps what you typed');
  expect(text).toContain('Select the value and retype it with a point for decimals, or delete it.');
  expect(searchHelp('paste')).toContain('22.5 kg');
  expect(searchHelp('refused weight')).toContain('Why a number was refused');
});

it('covers CSV import from other apps and the restore refusals the screen shows', () => {
  const csv = searchHelp('hevy');
  expect(csv).toContain('Backup and restore');
  expect(csv).toContain('Import workout CSV adds workouts from a Strong, Hevy or FitNotes CSV');
  expect(csv).toContain('a bodyweight, assisted, timed or distance set stops the whole import');
  expect(csv).toContain('Export workout CSV');
  const restore = searchHelp('restore conflict');
  expect(restore).toContain('yours is kept and the preview names that record');
  expect(restore).toContain('finish or discard the workout open here first');
  // The words of stalePreviewMessage('backup'): the screen asks for the file again, not for "a fresh preview".
  expect(restore).toContain('choose the backup file again');
  expect(restore).not.toContain('make a fresh preview');
});

it('says what syncs, what stays on the device and what deleting an account removes', () => {
  const text = searchHelp('sync');
  expect(text).toContain('Privacy, storage and your account');
  expect(text).toContain('Body weight, measurements and personal details are not uploaded');
  expect(text).toContain('Delete account removes your workouts');
});

it('says it is not medical advice, and that the phone’s own backup can hold the data', () => {
  expect(searchHelp('chest pain')).toContain('Your health and safety');
  expect(searchHelp('diagnose, treat')).toContain('replaces a doctor or physio');
  expect(searchHelp('icloud')).toContain('that backup can include');
});

it('shows the licences of the packages the app ships with', () => {
  act(() => root.render(<HelpCenter onClose={() => {}} />));
  expect(container.textContent).toContain('@mediapipe/tasks-vision 0.10.35');
});

it('states the clip limits and catalog size the code enforces', () => {
  // Read from the code, so a changed limit or catalog fails here instead of leaving Help out of date.
  const filming = searchHelp('input limits');
  expect(filming).toContain(`${M1_LIMITS.maxFileBytes / 2 ** 20} MiB, ${M1_LIMITS.maxDurationSeconds} seconds`);
  expect(filming).toContain(`long edge of ${M1_LIMITS.maxLongEdge} pixels`);
  expect(filming).toContain(`at most ${M1_LIMITS.maxPixels.toLocaleString('en-US')} pixels per frame`);
  expect(filming).toContain('MP4 or MOV');
  expect(searchHelp('catalog')).toContain(`offers ${ANALYSIS_EXERCISES.length} catalog exercises`);
});
