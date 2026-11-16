import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { createSessionStore } from '@/store/useSessionStore';
import { AnalysisWorkspace } from './AnalysisWorkspace';
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root; let container: HTMLDivElement;
beforeEach(() => { vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {}); vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {}); container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); });
it('starts without an assumption and offers all groups with matching filming advice', () => {
  const session = createSessionStore();
  act(() => root.render(<AnalysisWorkspace session={session} />));
  const picker = container.querySelector<HTMLSelectElement>('select[aria-label="Analysis exercise"]')!;
  expect(picker.value).toBe('');
  expect([...picker.querySelectorAll('optgroup')].map(g => g.label)).toEqual(['Chest','Back','Shoulders','Arms','Legs','Core']);
  expect(picker.options).toHaveLength(32);
  act(() => { picker.value = 'chest-fly'; picker.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(session.getState().analysisExerciseId).toBe('chest-fly');
  expect(container.textContent).toContain('Recommended camera: front view');
  expect(container.textContent).toContain('arms move toward the camera');
  expect(container.textContent).toContain('Unvalidated');
});

it('does not relabel an open clip when a different set is pending for the next clip', () => {
  const session = createSessionStore();
  session.getState().setAnalysisExercise('calf-raise');
  session.setState({ clips: [{ id: 'synthetic', name: 'synthetic.mp4', url: 'blob:synthetic', source: 'upload', angle: 'side', status: 'processing' }] });
  act(() => root.render(<AnalysisWorkspace session={session} pendingAnalysis={{ link: { workoutId: 'w', exerciseId: 'e', setId: 's' }, exerciseName: 'Bench press' }} />));
  expect(container.querySelector<HTMLSelectElement>('select[aria-label="Analysis exercise"]')!.value).toBe('calf-raise');
});
