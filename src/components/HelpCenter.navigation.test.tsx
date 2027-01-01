import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { writeRememberedAccount } from '@/store/rememberedAccount';
import { AccountRoot } from '@/AccountRoot';
import { createWorkoutBackup } from '@/core/workoutBackup';
import { emptyWorkoutData } from '@/core/workouts';
import { HelpCenter } from './HelpCenter';
// Backup loads on demand. Import it with the file so the walk waits on rendering, not on loading.
import './WorkoutBackup';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); localStorage.clear(); vi.restoreAllMocks(); });

/** The searchable topic text, without the screen's own Back button. */
function topicText() {
  act(() => root.render(<HelpCenter onClose={() => {}} />));
  const text = [...container.querySelectorAll('article')].map(article => article.textContent).join('\n');
  act(() => root.render(<></>));
  return text;
}
const named = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')]
  .find(button => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === name);
const heading = (level: string, name: string) => [...document.querySelectorAll(level)].some(item => item.textContent?.trim() === name);
const labelled = (name: string) => [...document.querySelectorAll('label')].find(label => label.textContent?.trim() === name)?.control;
async function until(check: () => unknown, what: string) {
  for (let i = 0; i < 500 && !check(); i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  if (!check()) throw new Error(`Never found ${what}`);
}
/** Buttons stay disabled while the library opens or saves; a person waits for them, so the walk does too. */
async function select(name: string) {
  await until(() => named(name) && !named(name)!.disabled, `enabled button ${name}`);
  await act(async () => { named(name)!.click(); });
}

it('names Home, not the tab it replaced, and no screen the app lacks', () => {
  const text = topicText();
  expect(text).toContain('On Home, tap a muscle on the body'); expect(text).not.toContain('Workout tab');
  // Endurance and the coach demo were removed; Mitra will bring coaching back.
  for (const removed of ['Endurance', 'Coach check-in', 'Vega']) expect(text).not.toContain(removed);
});

it('gives routes whose controls exist in the app with the same labels, in the same order', async () => {
  const text = topicText();
  for (const route of [
    'On Home, select Lift. Pick a workout, repeat your last one, or select Start new and tap the muscles you want.',
    'Full form, at the top of the Lift screen, shows a whole workout on one page: choose lb or kg as the weight unit, select Start workout, then add exercises and log each set',
    'Select Finish workout to include it in History and Progress.',
    'open Exercise settings and tick Bodyweight exercise',
    'turn on Start rest automatically after logging a set in Timer options. Each exercise’s Default rest, in Exercise settings',
    'The Analyze tab offers 31 catalog exercises',
    'Open Settings (the gear icon), then Backup and restore, and select Export backup',
    'Choose a backup file, review the Restore preview, then select Restore additions.',
    'Export workout CSV saves every completed set',
    'Import workout CSV adds workouts from a Strong, Hevy or FitNotes CSV',
    'Account in Settings shows when workouts last synced',
  ]) expect(text).toContain(route);

  // The production root with no account service configured and an empty, synthetic library.
  await act(async () => root.render(<AccountRoot loadService={async () => null} factory={new IDBFactory()} />));
  await until(() => named('Lift'), 'Home');
  expect([...document.querySelectorAll('nav[aria-label="Main navigation"] button')].map(tab => tab.textContent?.trim()))
    .toEqual(['Home', 'History', 'Progress', 'Analyze']);

  await until(() => named('Legs'), 'the muscles'); expect(named('Check form')).toBeTruthy();
  expect(document.querySelector('.home-stat')?.textContent).toContain('Trained this week');
  await select('Lift');
  expect([...document.querySelectorAll('button')].some(item => item.textContent?.startsWith('Start new'))).toBe(true);
  await select('Full form');
  await until(() => labelled('Weight unit'), 'the weight unit');
  expect([...(labelled('Weight unit') as HTMLSelectElement).options].map(option => option.value)).toEqual(['lb', 'kg']);
  await select('Start workout');
  await until(() => named('Add exercise'), 'Add exercise');
  const exercise = labelled('Exercise name') as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(exercise, 'Synthetic squat');
    exercise.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await select('Add exercise');
  await until(() => named('Log set'), 'Log set');
  expect(named('Finish workout')).toBeDefined();
  expect(labelled('Bodyweight exercise')).toBeTruthy();
  expect(labelled('Default rest')).toBeTruthy();
  expect(labelled('Start rest automatically after logging a set')).toBeTruthy();

  await select('Settings');
  await select('Backup and restore');
  await until(() => heading('h1', 'Backup and restore'), 'the Backup and restore screen');
  expect(named('Export backup')).toBeDefined();
  expect(named('Export workout CSV')).toBeDefined();
  expect(named('Import workout CSV')).toBeDefined();
  const file = labelled('Choose backup JSON file') as HTMLInputElement;
  const backup = createWorkoutBackup({ ...emptyWorkoutData(), routines: [{ id: 'synthetic-routine', name: 'Synthetic upper', unit: 'lb',
    exercises: [{ id: 'synthetic-row', name: 'Row', targetReps: 8 }] }] }, 1000);
  await act(async () => {
    Object.defineProperty(file, 'files', { configurable: true, value: [new File([backup], 'synthetic-backup.json')] });
    file.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await until(() => heading('h2', 'Restore preview'), 'the Restore preview');
  await select('Restore additions');
  await until(() => document.body.textContent?.includes('Backup additions saved on this device.'), 'the restore confirmation');

  // The account page exists once an account is open; its library is a separate one.
  await act(async () => root.unmount());
  root = createRoot(container);
  writeRememberedAccount({ namespace: 'test', id: '11111111-1111-4111-8111-111111111111', email: 'synthetic@example.invalid', ask: [], left: [] });
  await act(async () => root.render(<AccountRoot loadService={async () => null} factory={new IDBFactory()} />));
  await until(() => named('Lift'), 'the account library');
  await select('Settings');
  await select('Account');
  await until(() => heading('h1', 'Account'), 'the Account screen');
  expect(named('Delete account')).toBeDefined();
}, 30_000);
