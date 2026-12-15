import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emulateChromiumDisabledBlur } from '@/testFocus';
import { useKeepFocusThroughSave } from './useKeepFocusThroughSave';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  emulateChromiumDisabledBlur();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); });

function Form({ busy, show = true, lockedAfter = false }: { busy: boolean; show?: boolean; lockedAfter?: boolean }) {
  useKeepFocusThroughSave(busy);
  return <fieldset disabled={busy}>
    {show && <button type="button" disabled={lockedAfter}>Log set</button>}
    <input aria-label="Reps" />
    <input aria-label="Bodyweight" type="checkbox" />
  </fieldset>;
}
const render = (props: Parameters<typeof Form>[0]) => act(async () => root.render(<Form {...props} />));
const control = (name: string) => container.querySelector<HTMLElement>(`[aria-label="${name}"]`) ?? [...container.querySelectorAll('button')].find(b => b.textContent === name)!;
async function save(focused: string, after: Parameters<typeof Form>[0] = { busy: false }) {
  await render({ busy: false }); control(focused).focus();
  await render({ busy: true });
  expect(document.activeElement).toBe(document.body);
  await render(after);
}

it('returns focus to the pressed button after a save that dropped it to the page', async () => {
  await save('Log set');
  expect(document.activeElement).toBe(control('Log set'));
});

it('returns focus to a checkbox whose change started the save', async () => {
  await save('Bodyweight');
  expect(document.activeElement).toBe(control('Bodyweight'));
});

it('leaves a text field blurred so a phone keyboard that closed stays closed', async () => {
  await save('Reps');
  expect(document.activeElement).toBe(document.body);
});

it('does not take focus back from wherever the person moved it during the save', async () => {
  const outside = document.createElement('button'); document.body.append(outside);
  await render({ busy: false }); control('Log set').focus();
  await render({ busy: true }); outside.focus();
  await render({ busy: false });
  expect(document.activeElement).toBe(outside);
});

it('leaves focus for the screen to place when the pressed button is gone or stays disabled', async () => {
  await save('Log set', { busy: false, show: false });
  expect(document.activeElement).toBe(document.body);
  await save('Log set', { busy: false, lockedAfter: true });
  expect(document.activeElement).toBe(document.body);
});

it('does nothing when no control had focus as the save started', async () => {
  await render({ busy: false });
  await render({ busy: true });
  await render({ busy: false });
  expect(document.activeElement).toBe(document.body);
});
