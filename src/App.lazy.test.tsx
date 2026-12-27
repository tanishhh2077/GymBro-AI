import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createWorkoutRepository } from '@/store/workoutRepository';
import { createWorkoutStore } from '@/store/useWorkoutStore';
import { prepareNavigation } from './testNavigation';
import { liveRegionContents } from './testStructure';

const analysis = vi.hoisted(() => ({ loads: 0 }));
vi.mock('@/components/AnalysisWorkspace', async importOriginal => {
  analysis.loads++;
  return importOriginal();
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// The analysis screen loads on first use, which can take several seconds on a busy machine; Vitest's 5 s default would cancel the test before the wait below could finish.
vi.setConfig({ testTimeout: 30_000 });
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount()); document.body.replaceChildren();
  for (const path of ['AnalysisWorkspace', 'HelpCenter', 'WorkoutHistory', 'WorkoutRoutines', 'AccountPanel', 'WorkoutProgress', 'WorkoutBackup', 'BodyLog', 'EnduranceScreen', 'CoachCheckIn']) vi.doUnmock(`@/components/${path}`);
  vi.resetModules(); vi.restoreAllMocks(); analysis.loads = 0;
});

async function renderApp() {
  const { default: App } = await import('./App');
  const workouts = createWorkoutStore(createWorkoutRepository(new IDBFactory()));
  await act(async () => root.render(<App workouts={workouts} />));
}
async function nav(name: string) {
  if (name === 'Home') name = 'Workout';
  const target = [...container.querySelectorAll('nav button')].find(el => el.textContent?.trim() === name) as HTMLButtonElement;
  await act(async () => { target.click(); });
}
/** Help is reached from the Settings sheet, which renders outside the container. */
async function openHelp() {
  const name = await prepareNavigation('Help');
  const target = [...document.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.trim() === name)!;
  await act(async () => { target.click(); });
}
async function until(check: () => boolean) {
  for (let i = 0; i < 1000 && !check(); i++) await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  expect(check()).toBe(true);
}

it('starts without the analysis screen, loads it when Analyze opens and focuses its heading', async () => {
  await renderApp();
  expect(container.textContent).toContain('Start workout');
  expect(analysis.loads).toBe(0);
  await nav('Analyze');
  await until(() => container.textContent!.includes('Choose video'));
  expect(analysis.loads).toBe(1);
  expect(container.textContent).not.toContain('Opening video analysis');
  expect(document.activeElement).toBe(container.querySelector('h1'));
});

it('shows reload recovery when analysis cannot load and keeps other screens usable', async () => {
  vi.doMock('@/components/AnalysisWorkspace', () => { throw new Error('chunk unavailable'); });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await renderApp();
  await nav('Analyze');
  await until(() => container.querySelector('[role="alert"]')?.textContent?.includes('Video analysis could not be opened') ?? false);
  expect(container.textContent).toContain('Reload the app to try again.');
  expect([...container.querySelectorAll('button')].some(el => el.textContent?.trim() === 'Reload app')).toBe(true);
  // The alert says the message alone; Reload app sits beside it rather than being read out as part of it.
  expect(container.querySelector('[role="alert"]')?.textContent).toBe('Video analysis could not be opened. Reload the app to try again.');
  expect(liveRegionContents(container)).toEqual([]);
  await nav('Home');
  expect(container.textContent).toContain('Start workout');
});

it('keeps navigation usable while analysis loads and stays on Home after a late import', async () => {
  let finishImport!: () => void;
  let requested = false;
  const gate = new Promise<void>(resolve => { finishImport = resolve; });
  vi.doMock('@/components/AnalysisWorkspace', async importOriginal => {
    requested = true;
    await gate;
    return importOriginal();
  });
  await renderApp(); await nav('Analyze');
  expect(container.textContent).toContain('Opening video analysis');
  await vi.waitFor(() => expect(requested).toBe(true));
  await nav('Home');
  await act(async () => { finishImport(); await import('@/components/AnalysisWorkspace'); });
  expect(container.querySelector('h1')?.textContent).toBe('Workout');
  expect(container.textContent).not.toContain('Opening video analysis');
});

// Help carries about 30 kB of license text, so it stays out of the startup bundle.
it('starts without the help screen and focuses its heading once Help loads', async () => {
  let helpLoads = 0;
  vi.doMock('@/components/HelpCenter', async importOriginal => { helpLoads++; return importOriginal(); });
  await renderApp();
  expect(container.textContent).toContain('Start workout');
  expect(helpLoads).toBe(0);
  await openHelp();
  await until(() => container.querySelector('h1')?.textContent === 'Help');
  expect(helpLoads).toBe(1);
  expect(document.activeElement).toBe(container.querySelector('h1'));
  expect(container.textContent).not.toContain('Opening help');
  await expectFocusOnSecondVisit('Help', 'Help');
});

it('shows reload recovery when help cannot load and keeps other screens usable', async () => {
  vi.doMock('@/components/HelpCenter', () => { throw new Error('chunk unavailable'); });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await renderApp();
  await openHelp();
  await until(() => container.querySelector('[role="alert"]')?.textContent?.includes('Help could not be opened') ?? false);
  await nav('Home');
  expect(container.textContent).toContain('Start workout');
});

/**
 * A loaded screen renders at once on a later visit. One opened from the Settings sheet
 * still has to take focus after the closing sheet releases it, not land on <body>.
 */
async function expectFocusOnSecondVisit(screen: string, heading: string) {
  await nav('Home');
  await openScreen(screen);
  expect(container.querySelector('h1')?.textContent).toBe(heading);
  await until(() => document.activeElement === container.querySelector('h1'));
}

/** Opens a screen through the visible controls, as a person would. */
async function openScreen(name: string) {
  const label = await prepareNavigation(name);
  const target = [...document.querySelectorAll<HTMLButtonElement>('button')].find(el => el.textContent?.trim() === label)!;
  await act(async () => { target.click(); });
}

// These screens are not part of the first screen, so they load on first use.
it.each([
  ['@/components/WorkoutHistory', 'History', 'Workout history', renderApp],
  ['@/components/WorkoutRoutines', 'Routines', 'Routines', renderApp],
  ['@/components/AccountPanel', 'Account and sync', 'Account and sync', renderAccountRoot],
  ['@/components/WorkoutProgress', 'Progress', 'Progress', renderApp],
  ['@/components/WorkoutBackup', 'Backup and restore', 'Backup and restore', renderApp],
  ['@/components/BodyLog', 'Body log', 'Body log', renderApp],
  // Development builds only (Vitest runs as one).
  ['@/components/EnduranceScreen', 'Endurance', 'Endurance', renderApp],
  ['@/components/CoachCheckIn', 'Coach check-in (demo)', 'Coach check-in', renderApp],
])('starts without %s and focuses its heading once it loads', async (path, screen, heading, render) => {
  let loads = 0;
  vi.doMock(path, async importOriginal => { loads++; return importOriginal(); });
  await render();
  expect(container.textContent).toContain('Start workout');
  expect(loads).toBe(0);
  await openScreen(screen);
  await until(() => container.querySelector('h1')?.textContent === heading);
  expect(loads).toBe(1);
  expect(document.activeElement).toBe(container.querySelector('h1'));
  expect(container.textContent).not.toContain('Opening');
  await expectFocusOnSecondVisit(screen, heading);
});

// The Endurance and Coach check-in lines once showed in the page's larger, brighter body text.
it.each([
  ['@/components/AnalysisWorkspace', 'Analyze video', renderApp],
  ['@/components/HelpCenter', 'Help', renderApp],
  ['@/components/WorkoutHistory', 'History', renderApp],
  ['@/components/WorkoutRoutines', 'Routines', renderApp],
  ['@/components/AccountPanel', 'Account and sync', renderAccountRoot],
  ['@/components/WorkoutProgress', 'Progress', renderApp],
  ['@/components/BodyLog', 'Body log', renderApp],
  ['@/components/WorkoutBackup', 'Backup and restore', renderApp],
  ['@/components/EnduranceScreen', 'Endurance', renderApp],
  ['@/components/CoachCheckIn', 'Coach check-in (demo)', renderApp],
])('shows the small muted loading line while %s loads', async (path, screen, render) => {
  let finishImport!: () => void;
  const gate = new Promise<void>(resolve => { finishImport = resolve; });
  vi.doMock(path, async importOriginal => { await gate; return importOriginal(); });
  await render();
  await openScreen(screen);
  const loading = container.querySelector('[data-screen-loading]')!;
  expect(loading.textContent).toMatch(/^Opening .+…$/);
  expect(loading.className.split(' ').sort()).toEqual(['text-slate-400', 'text-sm']);
  await act(async () => { finishImport(); await import(/* @vite-ignore */ path); });
});

it('shows reload recovery when history cannot load and keeps other screens usable', async () => {
  vi.doMock('@/components/WorkoutHistory', () => { throw new Error('chunk unavailable'); });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await renderApp();
  await nav('History');
  await until(() => container.querySelector('[role="alert"]')?.textContent?.includes('History could not be opened') ?? false);
  await nav('Home');
  expect(container.textContent).toContain('Start workout');
});

async function renderAccountRoot() {
  const { AccountRoot } = await import('./AccountRoot');
  // A configured account service is not needed: the panel is offered whenever the root renders it.
  await act(async () => root.render(<AccountRoot loadService={async () => null} factory={new IDBFactory()} />));
  await until(() => container.textContent!.includes('Start workout'));
}

// A screen that crashes takes the focused control with it; Reload app is the one control left that can help.
it('moves focus to Reload app when an opened screen crashes after a press', async () => {
  vi.doMock('@/components/WorkoutHistory', async () => {
    const { useState } = await import('react');
    return { WorkoutHistory: () => {
      const [pressed, setPressed] = useState(false);
      if (pressed) throw new Error('render failure after a press');
      return <><h1>History</h1><button type="button" onClick={() => setPressed(true)}>Synthetic press</button></>;
    } };
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await renderApp();
  await nav('History');
  await until(() => container.textContent!.includes('Synthetic press'));
  const press = [...container.querySelectorAll('button')].find(el => el.textContent === 'Synthetic press')!;
  await act(async () => { press.focus(); press.click(); });
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('History could not be opened');
  expect(document.activeElement?.textContent).toBe('Reload app');
});

it('leaves focus on the screen when a screen cannot be loaded at all', async () => {
  vi.doMock('@/components/WorkoutHistory', () => { throw new Error('chunk unavailable'); });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await renderApp();
  await nav('History');
  await until(() => container.querySelector('[role="alert"]')?.textContent?.includes('History could not be opened') ?? false);
  expect(document.activeElement).toBe(container.querySelector('main'));
});
