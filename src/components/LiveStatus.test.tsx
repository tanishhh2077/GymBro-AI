import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LiveStatus, REPEAT_GAP_MS } from './LiveStatus';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;

beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.useRealTimers(); });

const render = (props: Parameters<typeof LiveStatus>[0]) => act(async () => root.render(<LiveStatus {...props} />));
const region = () => container.querySelector('[role="status"]') as HTMLElement;

it('is on the page and empty before a message, out of the layout until the message arrives in the same node', async () => {
  await render({ message: '', className: 'text-sm text-warn' });
  const before = region();
  expect(before.textContent).toBe('');
  expect(before.className).toBe('sr-only');
  expect(before.getAttribute('aria-live')).toBe('polite');
  await render({ message: 'Saved for this session.', className: 'text-sm text-warn' });
  expect(region()).toBe(before);
  expect(before.textContent).toBe('Saved for this session.');
  expect(before.className).toBe('text-sm text-warn');
});

it('changes nothing when the parent renders the same message again without a new repeat value', async () => {
  const repeat = {};
  await render({ message: 'Saved.', repeat, className: 'text-sm' });
  const changes: MutationRecord[] = [];
  const observer = new MutationObserver(records => changes.push(...records));
  observer.observe(region(), { childList: true, characterData: true, subtree: true, attributes: true });
  await render({ message: 'Saved.', repeat, className: 'text-sm' });
  await new Promise(resolve => setTimeout(resolve, REPEAT_GAP_MS + 20));
  observer.disconnect();
  expect(changes).toEqual([]);
});

it('empties the region and then puts the same message back when a new repeat value marks it as said again', async () => {
  vi.useFakeTimers();
  await render({ message: 'That set is no longer available.', repeat: {}, className: 'text-sm' });
  const node = region();
  await render({ message: 'That set is no longer available.', repeat: {}, className: 'text-sm' });
  expect(region()).toBe(node);
  expect(node.textContent).toBe('');
  await act(async () => { vi.advanceTimersByTime(REPEAT_GAP_MS); });
  expect(region()).toBe(node);
  expect(node.textContent).toBe('That set is no longer available.');
  expect(node.className).toBe('text-sm');
});

it('shows a different message at once, even while a repeat is waiting to return', async () => {
  vi.useFakeTimers();
  await render({ message: 'First.', repeat: {}, className: 'text-sm' });
  await render({ message: 'First.', repeat: {}, className: 'text-sm' });
  expect(region().textContent).toBe('');
  await render({ message: 'Second.', repeat: {}, className: 'text-sm' });
  expect(region().textContent).toBe('Second.');
  await act(async () => { vi.advanceTimersByTime(REPEAT_GAP_MS); });
  expect(region().textContent).toBe('Second.');
});

it('cancels a waiting repeat when it is removed from the page', async () => {
  vi.useFakeTimers();
  await render({ message: 'Saved.', repeat: {}, className: 'text-sm' });
  await render({ message: 'Saved.', repeat: {}, className: 'text-sm' });
  expect(vi.getTimerCount()).toBe(1);
  await act(async () => root.unmount());
  expect(vi.getTimerCount()).toBe(0);
  root = createRoot(container);
});

it('keeps its text but stops announcing while quiet, and changes no text when it speaks again', async () => {
  await render({ message: '', className: 'text-sm', quiet: true });
  const node = region();
  await render({ message: 'Said elsewhere.', className: 'text-sm', quiet: true });
  expect(node.getAttribute('aria-live')).toBe('off');
  expect(node.getAttribute('role')).toBe('status');
  expect(node.textContent).toBe('Said elsewhere.');
  const changes: MutationRecord[] = [];
  const observer = new MutationObserver(records => changes.push(...records));
  observer.observe(node, { childList: true, characterData: true, subtree: true });
  await render({ message: 'Said elsewhere.', className: 'text-sm' });
  observer.disconnect();
  expect(region()).toBe(node);
  expect(node.getAttribute('aria-live')).toBe('polite');
  expect(changes).toEqual([]);
});
