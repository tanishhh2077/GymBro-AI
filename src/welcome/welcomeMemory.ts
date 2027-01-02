// Device-local flags kept apart from workout records and backups. Storage that cannot be read counts as "not yet":
// seeing the opening or a skippable question again is better than never being asked.
const OPENED = 'gymbro-opened', GREETED = 'gymbro-greeting';
export const setupKey = (scope: string) => `gymbro-setup-v1:${scope}`;

/** The opening plays when the app starts, not when its page reloads. Session storage ends with the app. */
export function hasOpened(): boolean {
  try { return window.sessionStorage.getItem(OPENED) !== null; } catch { return false; }
}
export function rememberOpened() { try { window.sessionStorage.setItem(OPENED, 'yes'); } catch { /* It plays again. */ } }

/** Whether this library's owner has been through setup here, even if they skipped every question. */
export function setupDone(scope: string): boolean {
  try { return window.localStorage.getItem(setupKey(scope)) !== null; } catch { return false; }
}
export function rememberSetup(scope: string) { try { window.localStorage.setItem(setupKey(scope), 'done'); } catch { /* It is offered again. */ } }

export function lastGreeting(): string { try { return window.localStorage.getItem(GREETED) ?? ''; } catch { return ''; } }
/** The last greeting can hold a first name, so it goes with a deleted account. */
export function forgetGreeting() { try { window.localStorage.removeItem(GREETED); } catch { /* Nothing was stored. */ } }
export function rememberGreeting(text: string) { try { window.localStorage.setItem(GREETED, text); } catch { /* It may repeat. */ } }
