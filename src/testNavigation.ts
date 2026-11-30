import { act } from 'react';

const find = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')]
  .find(element => (element.getAttribute('aria-label') ?? element.textContent?.trim()) === name);

/** Follow the visible mobile destinations while old behavior suites keep their intent. */
export async function prepareNavigation(name: string): Promise<string | null> {
  if (name === 'Home') return 'Workout';
  if (name === 'View progress') return 'Progress';
  if (name === 'View workout history') return 'History';
  if (name === 'Analyze video') return 'Analyze';
  if (name === 'Routines') {
    if (!find('Manage routines')) await act(async () => find('Workout')!.click());
    // A rejected discard prompt must keep the draft open, without a second action.
    return find('Manage routines') ? 'Manage routines' : null;
  }
  if (name === 'Workout') {
    if (!find('Resume workout') && !find('Start workout')) {
      await act(async () => find('Workout')!.click());
    }
    return find('Resume workout') ? 'Resume workout' : find('Start workout') ? 'Start workout' : null;
  }
  if (['Backup and restore', 'Body log', 'Account and sync', 'Help', 'Show intro again'].includes(name) && !find(name)) {
    if (find('Skip intro')) await act(async () => find('Skip intro')!.click());
    await act(async () => find('Settings')!.click());
  }
  return name;
}
