import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { AppearanceControl } from './AppearanceControl';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); localStorage.clear(); });

const settings = { preference: 'system', resolved: 'dark', notice: '', setPreference: () => {} } as const;
/** The name a screen reader reads for a group or region labelled by other elements. */
const labelOf = (element: Element) => (element.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean)
  .map(id => document.getElementById(id)?.textContent ?? '').join(' ');
const selectNamed = (name: string) => {
  const label = [...container.querySelectorAll('label')].find(element => element.textContent === name)!;
  return document.getElementById(label.htmlFor)!;
};

// One "Appearance" region used to wrap the Text size control too, so a screen reader announced
// Text size as part of Appearance. Each setting is now its own group named by its own label.
it('names a separate group for each display setting', async () => {
  await act(async () => root.render(<AppearanceControl settings={settings} />));
  const groups = [...container.querySelectorAll('[role="group"]')];
  expect(groups.map(labelOf)).toEqual(['Appearance', 'Text size']);
  expect(groups[0].contains(selectNamed('Appearance'))).toBe(true);
  expect(groups[0].contains(selectNamed('Text size'))).toBe(false);
  expect(groups[0].querySelector('[role="status"]')?.textContent).toBe('Using the dark appearance.');
  expect(groups[1].contains(selectNamed('Text size'))).toBe(true);
  // No landmark region remains whose name covers both settings.
  expect(container.querySelectorAll('section, [role="region"]')).toHaveLength(0);
});
