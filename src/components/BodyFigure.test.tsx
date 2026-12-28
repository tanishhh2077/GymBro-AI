import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BodyFigure } from './BodyFigure';

// jsdom has no WebGL, so the drawing itself is covered by tests/browser/body-figure.spec.ts.
const opened = vi.hoisted(() => ({ calls: [] as Array<{ figure: string; wake: boolean; onLost: () => void }>, fail: null as Error | null, views: [] as Array<{ show: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn>; muscleAt: ReturnType<typeof vi.fn>; drag: ReturnType<typeof vi.fn>; release: ReturnType<typeof vi.fn>; turnBy: ReturnType<typeof vi.fn> }> }));
vi.mock('@/body3d/bodyView', () => ({
  BodyView: {
    open: async (_canvas: unknown, _bones: unknown, figure: string, options: { wake: boolean; onLost: () => void }) => {
      opened.calls.push({ figure, wake: options.wake, onLost: options.onLost });
      if (opened.fail) throw opened.fail;
      const view = { show: vi.fn(), dispose: vi.fn(), muscleAt: vi.fn(() => 'chest'), drag: vi.fn(), release: vi.fn(), turnBy: vi.fn() };
      opened.views.push(view);
      return view;
    },
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, container: HTMLDivElement;
beforeEach(() => {
  opened.calls = []; opened.views = []; opened.fail = null;
  vi.stubGlobal('WebGL2RenderingContext', function () {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const render = async () => { await act(async () => root.render(<BodyFigure onHome={() => {}} />)); await settle(); };
const settle = () => act(async () => { await vi.waitFor(() => { if (/Loading/.test(container.textContent!)) throw new Error('still loading'); }); });
const button = (name: string) => [...container.querySelectorAll('button')].find(el => el.textContent === name)!;
const press = async (name: string) => { await act(async () => button(name).click()); await settle(); };
const pressed = () => [...container.querySelectorAll('[aria-pressed="true"]')].map(el => el.textContent);
const stage = () => container.querySelector<HTMLElement>('.body-stage')!;
async function pointer(type: string, x: number, y: number) {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
  Object.assign(event, { pointerId: 1 }); Object.defineProperty(event, 'isPrimary', { value: true });
  await act(async () => { stage().dispatchEvent(event); });
}

it('opens the man, wakes him once, and closes him on leaving', async () => {
  await render();
  expect(document.activeElement).toBe(container.querySelector('h1'));
  expect(opened.calls.map(c => [c.figure, c.wake])).toEqual([['male', true]]);
  await press('Woman');
  expect(opened.calls.map(c => [c.figure, c.wake])).toEqual([['male', true], ['female', false]]);
  expect(opened.views[0].dispose).toHaveBeenCalledOnce();
  await act(async () => root.render(null));
  expect(opened.views[1].dispose).toHaveBeenCalledOnce();
});

it('lights one muscle group at a time and leaves the squat to do so', async () => {
  await render();
  await press('Squat');
  expect(opened.views[0].show).toHaveBeenLastCalledWith('squat', null);
  expect(container.textContent).toContain('front of the thighs and glutes');
  await press('Back');
  expect(opened.views[0].show).toHaveBeenLastCalledWith('standing', 'back');
  expect(pressed()).toEqual(['Man', 'Standing', 'Back']);
  await press('Back');
  expect(opened.views[0].show).toHaveBeenLastCalledWith('standing', null);
});

it('keeps the chosen muscle when the figure changes', async () => {
  await render(); await press('Legs'); await press('Woman');
  expect(opened.views[1].show).toHaveBeenCalledWith('standing', 'legs');
});

it('tells a tap from a drag', async () => {
  await render();
  const view = opened.views[0];
  stage().setPointerCapture = vi.fn();
  await pointer('pointerdown', 50, 50);
  // Held from the press, so letting go outside the figure still reaches it.
  expect(stage().setPointerCapture).toHaveBeenCalledWith(1);
  await pointer('pointermove', 90, 52); await pointer('pointerup', 90, 52);
  expect(view.drag).toHaveBeenCalledWith(40, expect.any(Number));
  expect(view.release).toHaveBeenCalledOnce();
  expect(view.muscleAt).not.toHaveBeenCalled();
  await pointer('pointerdown', 50, 50); await pointer('pointerup', 52, 51);
  expect(pressed()).toEqual(['Man', 'Standing', 'Chest']);
});

it('turns with the arrow keys', async () => {
  await render();
  await act(async () => { stage().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); });
  expect(opened.views[0].turnBy).toHaveBeenCalledWith(.35);
});

it('says when the figure did not load or was closed by the device, and opens it again', async () => {
  opened.fail = new Error('offline');
  await render();
  expect(container.querySelector('[role="status"]')!.textContent).toContain('didn’t load');
  opened.fail = null;
  await press('Show the 3D body again');
  expect(button('Show the 3D body again')).toBeUndefined();
  await act(async () => opened.calls.at(-1)!.onLost());
  expect(container.textContent).toContain('closed the 3D body to free up memory');
  await press('Show the 3D body again');
  expect(opened.calls).toHaveLength(3);
});

it('offers no useless retry when the device will not start drawing, but does once it has worked', async () => {
  const refused = Object.assign(new Error('no'), { name: 'CannotDraw' });
  opened.fail = refused;
  await render();
  expect(container.textContent).toContain('can’t draw the 3D body');
  expect(button('Show the 3D body again')).toBeUndefined();
  await act(async () => root.render(null));
  opened.fail = null; await render(); opened.fail = refused; await press('Woman');
  expect(container.textContent).toContain('didn’t load');
  expect(button('Show the 3D body again')).toBeDefined();
});

it('explains a device without WebGL 2 and offers no dead controls', async () => {
  vi.stubGlobal('WebGL2RenderingContext', undefined);
  await render();
  expect(container.textContent).toContain('can’t draw the 3D body');
  expect(container.querySelector('canvas')).toBeNull();
  expect([...container.querySelectorAll('button')].map(el => el.textContent)).toEqual(['Back to Workout']);
  expect(opened.calls).toEqual([]);
});
