import { createMitraStore } from '@/store/mitraStore';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { emptyWorkoutData } from '@/core/workouts';
import * as icons from './icons';
import { AppSettings } from './AppSettings';
import { Home } from '@/home/Home';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const noop = () => {};

// An SVG without a title is announced as an unnamed image. Every icon here sits beside a text
// label or inside a control that carries the name, so each must be hidden from screen readers.
const exposedIcons = (scope: ParentNode) => [...scope.querySelectorAll('svg')]
  .filter(svg => !svg.closest('[aria-hidden="true"]'));
/** A button's spoken name: aria-label when present, otherwise its text (including visually hidden text). */
const buttonNames = (scope: ParentNode) => [...scope.querySelectorAll('button')]
  .map(button => button.getAttribute('aria-label') ?? button.textContent);

it('hides every shared icon from screen readers unless the caller says otherwise', async () => {
  const entries = Object.entries(icons);
  expect(entries.length).toBeGreaterThan(0);
  await act(async () => root.render(<>{entries.map(([name, Icon]) => <Icon key={name} />)}</>));
  expect(exposedIcons(host)).toEqual([]);
  await act(async () => root.render(<icons.TrashIcon aria-hidden={false} />));
  expect(host.querySelector('svg')!.getAttribute('aria-hidden')).toBe('false');
});

it('hides Home icons and keeps every Home button named', async () => {
  const workout = { id: 'w', name: 'Synthetic upper day', unit: 'kg' as const, startedAt: 1, finishedAt: Date.UTC(2026, 10, 3),
    exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 8, weight: 60 }] }] };
  await act(async () => root.render(<Home mitra={createMitraStore(null, 'guest')} onMitraChange={async () => null} data={{ ...emptyWorkoutData(), history: [workout] }} available busy={false} newId={() => 'x'} onSore={noop} onDesk={noop} onLift={noop}
    onOpenDraft={noop} onCheckForm={noop} onProgress={noop} onFuture={noop} onBackup={noop} />));
  expect(host.querySelectorAll('svg').length).toBeGreaterThanOrEqual(2);
  expect(exposedIcons(host)).toEqual([]);
  const names = buttonNames(host);
  for (const name of ['Lift', 'Check form', 'Legs']) expect(names).toContain(name);
  expect(names.some(name => name?.includes('Synthetic upper day'))).toBe(true);
});

it('hides Settings icons and keeps the gear, close and destination buttons named', async () => {
  await act(async () => root.render(<AppSettings open onOpenChange={noop} appearance={null} onNavigate={() => false}
    hasAccount={false} introOpen={false} />));
  const dialog = document.querySelector('[role="dialog"]')!;
  expect(dialog.querySelectorAll('svg').length).toBeGreaterThanOrEqual(3);
  expect(exposedIcons(document.body)).toEqual([]);
  // The open sheet hides the page behind it, so check the gear itself as it reads once the sheet closes.
  expect(host.querySelector('button[aria-label="Settings"] svg')!.getAttribute('aria-hidden')).toBe('true');
  expect(buttonNames(document.body)).toEqual(expect.arrayContaining(['Settings', 'Close', 'Body log', 'Backup and restore', 'Help']));
});
