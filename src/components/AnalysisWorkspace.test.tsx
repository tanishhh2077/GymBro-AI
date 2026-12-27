import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { createSessionStore } from '@/store/useSessionStore';
import { emptyWorkoutData } from '@/core/workouts';
import type { WorkoutData } from '@/types/workout';
import type { PoseProgress, PoseResult } from '@/types';
import { labelInNameMismatches } from '@/testNames';
import { AnalysisWorkspace } from './AnalysisWorkspace';
import { createUnsavedChanges, UnsavedChangesContext } from './unsavedChanges';
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root; let container: HTMLDivElement;
beforeEach(() => { vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {}); vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {}); container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); });
/** The field inside the label that starts with `text`, as a person finds it. */
const labelled = <T extends Element>(text: string) =>
  [...container.querySelectorAll('label')].find(label => label.textContent?.startsWith(text))?.querySelector<T>('input, select') ?? null;
it('starts without an assumption and offers all groups with matching filming advice', () => {
  const session = createSessionStore();
  act(() => root.render(<AnalysisWorkspace session={session} />));
  const picker = labelled<HTMLSelectElement>('Exercise for this analysis')!;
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
  expect(labelled<HTMLSelectElement>('Exercise for this analysis')!.value).toBe('calf-raise');
});

it('describes a pending one-rep set in the singular', () => {
  const data: WorkoutData = { ...emptyWorkoutData(), active: { id: 'w', name: 'Upper body', unit: 'kg', startedAt: 0, finishedAt: null,
    exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 1, weight: 100 }] }] } };
  act(() => root.render(<AnalysisWorkspace session={createSessionStore()} data={data} available pendingAnalysis={{ link: { workoutId: 'w', exerciseId: 'e', setId: 's' }, exerciseName: 'Bench press' }} />));
  expect(container.querySelector('[role="status"] p')?.textContent).toBe('For your logged set 1 of Bench press: 1 rep × 100 kg (entered by you, not counted from the video), in Upper body.');
});

it.each([
  [0, 'bodyweight'],
  [-20, '−20 lb assist'],
  [10, '+10 lb'],
])('words a bodyweight set with %s lb as "%s"', (weight, load) => {
  const data: WorkoutData = { ...emptyWorkoutData(), active: { id: 'w', name: 'Pull day', unit: 'lb', startedAt: 0, finishedAt: null,
    exercises: [{ id: 'e', name: 'Pull-up', bodyweight: true, sets: [{ id: 's', reps: 8, weight }] }] } };
  act(() => root.render(<AnalysisWorkspace session={createSessionStore()} data={data} available pendingAnalysis={{ link: { workoutId: 'w', exerciseId: 'e', setId: 's' }, exerciseName: 'Pull-up' }} />));
  expect(container.querySelector('[role="status"] p')?.textContent).toBe(`For your logged set 1 of Pull-up: 8 reps × ${load} (entered by you, not counted from the video), in Pull day.`);
});

function search(value: string) {
  const field = labelled<HTMLInputElement>('Search exercises');
  expect(field, 'exercise search').not.toBeNull();
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
    field!.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const options = () => [...labelled<HTMLSelectElement>('Exercise for this analysis')!.querySelectorAll('option')].filter(o => o.value).map(o => o.value);

it('filters names and groups without making a selection and can clear the search', () => {
  const session = createSessionStore();
  act(() => root.render(<AnalysisWorkspace session={session} />));
  search('  CURL ');
  expect(options()).toEqual(['biceps-curl', 'hammer-curl', 'leg-curl']);
  expect(session.getState().analysisExerciseId).toBeNull();
  search('legs squat');
  expect(options()).toEqual(['back-squat']);
  search('no such lift');
  expect(options()).toEqual([]);
  expect(container.querySelector('[role="status"]')?.textContent).toContain('No matching exercises');
  act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Clear exercise search"]')!.click());
  expect(options()).toHaveLength(31);
});

// A screen reader announces a status region when its text changes, not when the region is inserted with its text.
it('says the search count in a region that was already on the screen before the first letter', () => {
  act(() => root.render(<AnalysisWorkspace session={createSessionStore()} />));
  const region = container.querySelector('[role="status"]')!;
  expect(region.textContent).toBe('');
  expect(region.className).toBe('sr-only');
  search('curl');
  expect(container.querySelector('[role="status"]')).toBe(region);
  expect(region.textContent).toBe('3 matching exercises.');
  expect(region.className).toBe('mb-2 text-xs text-slate-400');
  search('legs squat');
  expect(region.textContent).toBe('1 matching exercise.');
  search('');
  expect(container.querySelector('[role="status"]')).toBe(region);
  expect(region.textContent).toBe('');
});

it('says that an open video lost its set link in a region that was already beside the video', () => {
  const session = createSessionStore(); session.getState().setAnalysisExercise('back-squat');
  session.setState({ clips: [{ id: 'synthetic', name: 'synthetic.mp4', url: 'blob:synthetic', source: 'upload', angle: 'side', status: 'processing', link: { workoutId: 'w', exerciseId: 'e', setId: 's' }, linkedExerciseName: 'Back squat' }] });
  act(() => root.render(<AnalysisWorkspace session={session} />));
  const region = container.querySelector('button[aria-label="Cancel processing and remove clip"]')!.parentElement!.nextElementSibling!;
  expect(region.getAttribute('role')).toBe('status');
  expect(region.textContent).toBe('');
  act(() => session.getState().detachLink('synthetic'));
  expect(region.isConnected).toBe(true);
  expect(region.textContent).toBe('The linked set was removed or its exercise name changed, so this video is no longer linked.');
  expect(region.className).toBe('mb-3 text-sm text-warn');
});

it('retains an explicit selection when it is outside the search results', () => {
  const session = createSessionStore(); session.getState().setAnalysisExercise('back-squat');
  act(() => root.render(<AnalysisWorkspace session={session} />));
  search('curl');
  expect(options()).toEqual(['biceps-curl', 'hammer-curl', 'back-squat', 'leg-curl']);
  expect(container.querySelector<HTMLSelectElement>('select')!.value).toBe('back-squat');
  expect(session.getState().analysisExerciseId).toBe('back-squat');
  expect(container.textContent).toContain('Current selection is kept');
});

it('does not let search change or hide a linked exercise', () => {
  const session = createSessionStore(); session.getState().setAnalysisExercise('back-squat');
  session.setState({ clips: [{ id: 'synthetic', name: 'synthetic.mp4', url: 'blob:synthetic', source: 'upload', angle: 'side', status: 'processing', link: { workoutId: 'w', exerciseId: 'e', setId: 's' }, linkedExerciseName: 'Back squat' }] });
  act(() => root.render(<AnalysisWorkspace session={session} />));
  expect(labelled<HTMLInputElement>('Search exercises')?.disabled).toBe(true);
  expect(container.querySelector<HTMLSelectElement>('select')!.value).toBe('back-squat');
});

/** A session whose engine reports progress only when the test says so. */
function controlledSession() {
  let report: ((progress: PoseProgress) => void) | undefined;
  let finish!: (result: PoseResult) => void;
  let fail!: (error: Error) => void;
  const session = createSessionStore({
    createEngine: () => ({
      processVideo: (_video, options) => {
        report = options?.onProgress;
        return new Promise<PoseResult>((yes, no) => { finish = yes; fail = no; });
      },
      close: () => {},
    }),
    createObjectURL: () => 'blob:synthetic',
    revokeObjectURL: () => {},
  });
  return {
    session,
    progress: (fraction: number) => act(() => report?.({ processedFrames: Math.round(fraction * 120), estimatedTotalFrames: 120, fraction, currentTime: fraction * 4, duration: 4 })),
    finish: (framesWithPose: number) => act(async () => finish({
      frames: [], fps: 30, duration: 4, width: 640, height: 360, delegate: 'CPU',
      coverage: { totalFrames: 120, framesWithPose, detectionRate: framesWithPose / 120, meanVisibility: 0 },
    })),
    fail: (error: Error) => act(async () => fail(error)),
  };
}
const syntheticMp4 = () => new File([new Uint8Array(1_000)], 'synthetic.mp4', { type: 'video/mp4' });

/** Everything a screen reader would speak from polite or assertive live regions, in page order. */
function liveText() {
  return [...container.querySelectorAll('[aria-live], [role="status"], [role="alert"]')]
    .filter(region => region.getAttribute('aria-live') !== 'off')
    .map(region => region.textContent ?? '').join(' | ');
}

it.each([[0, 'no-pose'], [90, 'ready']])('announces start, quarter steps and the finish, not every frame (%s frames with a pose)', async (framesWithPose) => {
  const run = controlledSession();
  act(() => root.render(<AnalysisWorkspace session={run.session} />));
  act(() => { run.session.getState().startClip(syntheticMp4()); });
  const spoken = [liveText()];
  const record = () => { const text = liveText(); if (text !== spoken.at(-1)) spoken.push(text); };
  for (let frame = 1; frame <= 120; frame++) { run.progress(frame / 120); record(); }
  await run.finish(framesWithPose);
  record();
  // Start, 25 %, 50 %, 75 % and the finish: the visible ring still moves every frame.
  expect(spoken.length).toBeLessThanOrEqual(6);
  expect(spoken[0]).toContain('Estimating pose.');
  expect(spoken.join('\n')).toContain('Estimating pose: 50% done.');
  // The finish words a no-pose result and a result with poses alike, so blind labeling learns nothing from it.
  expect(container.querySelector('[data-processing-announcement]')?.textContent).toBe('Pose estimation finished.');
});

it('announces a cancelled job and leaves a failure to its alert', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const run = controlledSession();
  act(() => root.render(<AnalysisWorkspace session={run.session} />));
  act(() => { run.session.getState().startClip(syntheticMp4()); });
  act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Cancel processing and remove clip"]')!.click());
  expect(container.querySelector('[data-processing-announcement]')?.textContent).toBe('Processing cancelled. The clip was removed.');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });

  const failing = controlledSession();
  act(() => root.render(<AnalysisWorkspace session={failing.session} />));
  act(() => { failing.session.getState().startClip(syntheticMp4()); });
  await failing.fail(new Error('Synthetic failure.'));
  expect(container.querySelector('[data-processing-announcement]')?.textContent).toBe('');
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('Synthetic failure.');
});

it('stops guarding discarded rep marks as soon as Remove is confirmed, not after the exit animation', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  const landmarks = Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility: .9 }));
  const session = createSessionStore();
  session.getState().setAnalysisExercise('back-squat');
  session.setState({ clips: [{ id: 'synthetic', name: 'synthetic.mp4', url: 'blob:synthetic', source: 'upload', angle: 'side', status: 'ready',
    pose: { frames: [{ index: 0, time: 0, landmarks, worldLandmarks: null }], fps: 30, duration: 5, width: 640, height: 360, delegate: 'CPU',
      coverage: { totalFrames: 1, framesWithPose: 1, detectionRate: 1, meanVisibility: .9 } } }] });
  const registry = createUnsavedChanges();
  act(() => root.render(<UnsavedChangesContext.Provider value={registry}><AnalysisWorkspace session={session} /></UnsavedChangesContext.Provider>));
  act(() => [...container.querySelectorAll('button')].find(b => b.textContent === 'Label reps')!.click());
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 's' })); });
  expect(registry.forms.size).toBe(1);

  act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Remove clip"]')!.click());
  expect(confirm).toHaveBeenCalledOnce();
  // The player is still on screen for its exit animation, but its marks are already discarded,
  // so a tab change straight after must not ask a second time.
  expect(container.querySelector('ol[aria-label="Marks in time order"]')).not.toBeNull();
  expect(registry.forms.size).toBe(0);
});

// DESIGN.md: no tinted badges, no circled step numbers and no card around the filming advice.
it('names the exercise and its unvalidated status in plain text, without badges or boxes', () => {
  const session = createSessionStore();
  session.getState().setAnalysisExercise('bench-press');
  act(() => root.render(<AnalysisWorkspace session={session} />));
  expect(container.querySelector('.chip, .rounded-full, [style*="background"]')).toBeNull();
  expect([...container.querySelectorAll('p')].some(p => p.textContent === 'Bench press · Unvalidated')).toBe(true);
  const advice = [...container.querySelectorAll('h3')].find(h => h.textContent === 'For the clearest overlay');
  expect(advice, 'filming advice heading').toBeDefined();
  expect(advice!.parentElement!.className).not.toMatch(/(^|\s)(rounded-\S+|bg-\S+)/);

  session.setState({ clips: [{ id: 'synthetic', name: 'synthetic.mp4', url: 'blob:synthetic', source: 'upload', angle: 'side', status: 'processing' }] });
  act(() => root.render(<AnalysisWorkspace session={session} />));
  // The player's round Play and Restart buttons are genuinely circular controls.
  expect(container.querySelector('.chip, [style*="background"]')).toBeNull();
  const name = [...container.querySelectorAll('span')].find(span => span.textContent === 'synthetic.mp4')!;
  expect([...name.parentElement!.children].map(child => child.textContent)).toContain('Bench press · Unvalidated');
});

// DESIGN.md: the accent colour is for interactive text and focus rings, and a box is only for a distinct object.
it('shows the pending set between hairlines rather than in an accent-tinted box', () => {
  const data: WorkoutData = { ...emptyWorkoutData(), active: { id: 'w', name: 'Upper body', unit: 'kg', startedAt: 0, finishedAt: null,
    exercises: [{ id: 'e', name: 'Bench press', sets: [{ id: 's', reps: 5, weight: 100 }] }] } };
  act(() => root.render(<AnalysisWorkspace session={createSessionStore()} data={data} available pendingAnalysis={{ link: { workoutId: 'w', exerciseId: 'e', setId: 's' }, exerciseName: 'Bench press' }} />));
  const notice = [...container.querySelectorAll('[role="status"]')].find(region => region.textContent?.startsWith('For your logged set 1'));
  expect(notice, 'pending set notice').toBeDefined();
  // The hairlines belong to the block that holds the notice and its Analyze without linking button.
  const block = notice!.parentElement!;
  expect(block.textContent).toContain('Analyze without linking');
  expect(block.className).not.toMatch(/accent|(^|\s)(rounded-\S+|bg-\S+)/);
  expect(block.className).toMatch(/(^|\s)border-y(\s|$)/);
});

// DESIGN.md: motion answers an action. The screen's shared fade already answers opening Analyze.
it('shows the title in place without an entrance of its own', () => {
  act(() => root.render(<AnalysisWorkspace session={createSessionStore()} />));
  const title = container.querySelector('h1');
  expect(title, 'Analyze title').not.toBeNull();
  for (let element: Element | null = title; element && element !== container; element = element.parentElement) {
    expect(element.getAttribute('style') ?? '').not.toMatch(/opacity|transform/);
  }
});

// Voice control finds a control by the words a person sees, so every name on the Analyze screen holds them.
it('names the exercise search, picker, clip, player and labeling controls with their visible words', () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const landmarks = Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility: .9 }));
  const session = createSessionStore();
  session.getState().setAnalysisExercise('back-squat');
  session.setState({ clips: [{ id: 'synthetic', name: 'synthetic.mp4', url: 'blob:synthetic', source: 'upload', angle: 'side', status: 'ready',
    pose: { frames: [{ index: 0, time: 0, landmarks, worldLandmarks: null }], fps: 30, duration: 5, width: 640, height: 360, delegate: 'CPU',
      coverage: { totalFrames: 1, framesWithPose: 1, detectionRate: 1, meanVisibility: .9 } } }] });
  act(() => root.render(<UnsavedChangesContext.Provider value={createUnsavedChanges()}><AnalysisWorkspace session={session} /></UnsavedChangesContext.Provider>));
  const search = container.querySelector<HTMLInputElement>('input[type="search"]')!;
  act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search, 'squat'); search.dispatchEvent(new Event('input', { bubbles: true })); });
  act(() => [...container.querySelectorAll('button')].find(b => b.textContent === 'Label reps')!.click());
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 's' })); });
  act(() => [...container.querySelectorAll('button')].find(b => b.textContent === 'Edit time')!.click());
  // The labeling steps show signed amounts such as "−1s"; their names spell the step out ("Back 1 second").
  const steps = { visible: /^[−+]\d+(\.\d+)?s$/, name: /^(Back|Forward) [\d.]+ seconds?$/, reason: 'signed step amounts' };
  expect(labelInNameMismatches(container, [steps])).toEqual([]);
});

it('wraps a long clip file name beside the remove button instead of cutting it off', () => {
  // jsdom has no layout. In Chromium at 320 and 360 px with Large or Larger text the name was truncated to
  // "no-perso…" and its row could not shrink, so the hidden end of the name ran under the remove button.
  const session = createSessionStore();
  session.getState().setAnalysisExercise('back-squat');
  session.setState({ clips: [{ id: 'synthetic', name: 'synthetic-long-clip-name-20261224.mp4', url: 'blob:synthetic', source: 'upload', angle: 'side', status: 'processing' }] });
  act(() => root.render(<AnalysisWorkspace session={session} />));
  const name = [...container.querySelectorAll('span')].find(span => span.textContent === 'synthetic-long-clip-name-20261224.mp4')!;
  expect(name.className).not.toMatch(/\btruncate\b/);
  expect(name.className).toContain('[overflow-wrap:anywhere]');
  const group = name.parentElement!;
  expect(group.className).toMatch(/\bmin-w-0\b.*\bflex-wrap\b|\bflex-wrap\b.*\bmin-w-0\b/);
  const remove = group.parentElement!.querySelector('button[aria-label="Cancel processing and remove clip"]')!;
  expect(remove.className).toContain('shrink-0');
});
