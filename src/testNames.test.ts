import { afterEach, expect, it } from 'vitest';
import { accessibleName, labelInNameMismatches, nameHoldsLabel } from './testNames';

afterEach(() => document.body.replaceChildren());
const page = (html: string) => { document.body.innerHTML = html; return document.body; };

it('takes a name from aria-labelledby, then aria-label, then a label, then the text a screen reader speaks', () => {
  page(`<span id="t">Title</span><button aria-labelledby="t" aria-label="Ignored">A</button>
    <button aria-label="Labelled">B</button><label for="f">Field label</label><input id="f">
    <button>Start<span class="sr-only"> routine Upper</span><span aria-hidden="true">›</span></button>`);
  expect([...document.querySelectorAll('button, input')].map(accessibleName)).toEqual(['Title', 'Labelled', 'Field label', 'Start  routine Upper']);
});

it('needs the visible words together and in order, ignoring case, spacing and punctuation', () => {
  expect(nameHoldsLabel('Edit time of Rep start at 1.00 s', 'Edit time')).toBe(true);
  expect(nameHoldsLabel('Previous angle sample', 'Previous sample')).toBe(false);
  expect(nameHoldsLabel('Import this routine', 'Importing…')).toBe(false);
  expect(nameHoldsLabel('Next month', '›')).toBe(true);
});

it('reports a control whose name leaves out its visible words unless it is exempt', () => {
  page(`<button aria-label="Reopen entry">Reopen / Reload entry</button><label>Search exercises<input aria-label="Search analysis exercises"></label>
    <button>Plain</button>`);
  expect(labelInNameMismatches(document.body).map(item => [item.visible, item.name])).toEqual([
    ['Reopen / Reload entry', 'Reopen entry'], ['Search exercises', 'Search analysis exercises'],
  ]);
  expect(labelInNameMismatches(document.body, [{ visible: /^Reopen/, name: /^Reopen entry$/, reason: 'test' }])).toHaveLength(1);
});
