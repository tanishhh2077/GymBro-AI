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
  if (name === 'Workout' || (name === 'Start workout' && !find(name)) || (name === 'Resume workout' && find('Workout'))) {
    // The lifting screens come first now; the older full form is one step behind them.
    if (!find('Full form') && !find('Back to all exercises')) {
      if (!find('Resume workout') && !find('Lift')) await act(async () => find('Workout')!.click());
      const open = find('Resume workout') ?? find('Lift');
      if (!open) return null;
      await act(async () => open.click());
    }
    if (find('Back to all exercises')) await act(async () => find('Back to all exercises')!.click());
    return 'Full form';
  }
  if (['Backup and restore', 'Body log', 'Account', 'Help', 'Show intro again'].includes(name) && !find(name)) {
    if (find('Skip intro')) await act(async () => find('Skip intro')!.click());
    await act(async () => find('Settings')!.click());
  }
  return name;
}

/** After a routine or a repeated workout has started on the lifting screens, open it in the full form. */
export async function showFullForm() {
  const name = await prepareNavigation('Workout');
  if (name) await act(async () => find(name)!.click());
}

/**
 * Every screen except Home, the active workout and the summary loads on first
 * use and shows an "Opening…" message until then, so assertions wait for the
 * real screen instead.
 */
export async function settleLoadingScreen() {
  for (let i = 0; i < 400 && document.querySelector('[data-screen-loading]'); i++) {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  }
  if (document.querySelector('[data-screen-loading]')) throw new Error('A screen is still loading after 4 seconds');
}
