import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { VegaInsightResult } from '@/types/vega';
import { VegaInsight } from './VegaInsight';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
beforeEach(() => { container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });

function insight(model?: string | null, dataUsed = true): VegaInsightResult {
  return {
    id: 3, created_at: '2026-09-17T13:00:00+00:00',
    insight: {
      headline: 'Session summary', observations: [{ text: 'Steady pace.', metric_refs: ['activity.distance_km'] }],
      likely_cause: null, suggestion: 'Keep the next run easy.', confidence: 'high', thin_data: false,
    },
    data_used: dataUsed ? [{ facts: { 'activity.distance_km': 5 }, model }] : null,
  };
}

function coachLabel() {
  return container.querySelector('h2')!.parentElement!.textContent!.replace('Coach insight', '');
}

it('labels the mock coach as a demo', () => {
  act(() => root.render(<VegaInsight insight={insight('mock')} />));
  expect(coachLabel()).toBe('Demo coach');
});

it('labels a real model insight as written by AI and names the model', () => {
  act(() => root.render(<VegaInsight insight={insight('gemini-3.8-flash')} />));
  expect(coachLabel()).toBe('Written by AI (gemini-3.8-flash)');
});

it.each([
  ['names no model', insight(null)],
  ['supplies no data', insight(undefined, false)],
])('labels an insight as written by AI when Vega %s', (_case, value) => {
  act(() => root.render(<VegaInsight insight={value} />));
  expect(coachLabel()).toBe('Written by AI');
});

it("never shows the coach's self-rated confidence (D-071)", () => {
  act(() => root.render(<VegaInsight insight={insight('mock')} />));
  expect(container.textContent).toContain('Session summary');
  expect(container.textContent).not.toMatch(/confidence/i);
  expect(container.textContent).not.toContain('high');
});
