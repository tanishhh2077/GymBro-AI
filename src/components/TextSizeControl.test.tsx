import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TextSizeControl } from './TextSizeControl';
import { REPEAT_GAP_MS } from './LiveStatus';
import { TEXT_SIZE_NOTICE, writeTextSize } from './textSizePreference';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => {
  await act(async () => root.unmount()); container.remove();
  // A refused text size is kept for the session; a saved one ends that, so the next test starts from storage.
  vi.restoreAllMocks(); writeTextSize('normal'); localStorage.clear();
});

/** The name a screen reader reads for a group or region labelled by other elements. */
const labelOf = (element: Element) => (element.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean)
  .map(id => document.getElementById(id)?.textContent ?? '').join(' ');
const selectNamed = (name: string) => {
  const label = [...container.querySelectorAll('label')].find(element => element.textContent === name)!;
  return document.getElementById(label.htmlFor)!;
};

it('names the text size group by its own label, without a landmark region', async () => {
  await act(async () => root.render(<TextSizeControl />));
  const groups = [...container.querySelectorAll('[role="group"]')];
  expect(groups.map(labelOf)).toEqual(['Text size']);
  expect(groups[0].contains(selectNamed('Text size'))).toBe(true);
  expect(container.querySelectorAll('section, [role="region"]')).toHaveLength(0);
});

// A screen reader announces a status region when its text changes, not when the region is inserted with its text.
const statusIn = (group: number) => [...container.querySelectorAll('[role="group"]')[group].querySelectorAll('[role="status"]')];

it('keeps the text size notice region on the page, empty until a size cannot be saved, and says it again for the next one', async () => {
  vi.useFakeTimers();
  try {
    await act(async () => root.render(<TextSizeControl />));
    const [region] = statusIn(0);
    expect(region.textContent).toBe('');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    await chooseSize('large');
    expect(statusIn(0)[0]).toBe(region);
    expect(region.textContent).toBe(TEXT_SIZE_NOTICE);
    await chooseSize('larger');
    expect(region.textContent).toBe('');
    await act(async () => { vi.advanceTimersByTime(REPEAT_GAP_MS); });
    expect(statusIn(0)[0]).toBe(region);
    expect(region.textContent).toBe(TEXT_SIZE_NOTICE);
  } finally { vi.useRealTimers(); vi.restoreAllMocks(); }
});

async function chooseSize(value: string) {
  const element = selectNamed('Text size') as HTMLSelectElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
