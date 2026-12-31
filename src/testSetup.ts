import { vi } from 'vitest';

// Most component and App tests are unrelated to the opening and first-time setup, so they start on Home as a page
// reload would. Welcome tests opt back in with vi.unmock('@/welcome/welcomeMemory').
vi.mock('@/welcome/welcomeMemory', async original => ({
  ...await original<typeof import('@/welcome/welcomeMemory')>(),
  hasOpened: () => true, setupDone: () => true,
}));
