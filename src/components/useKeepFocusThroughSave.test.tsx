import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emulateChromiumDisabledBlur, emulateWebKitDisabledBlur, nextFocusFixup, runFocusFixup } from '@/testFocus';
import { useKeepFocusThroughSave } from './useKeepFocusThroughSave';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  emulateChromiumDisabledBlur();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); vi.restoreAllMocks(); });

function Form({ busy, show = true, lockedAfter = false, reload = false, own = false }: {
  busy: boolean; show?: boolean; lockedAfter?: boolean; reload?: boolean;
  /** Disables Log set itself, outside the fieldset, as standalone buttons such as Delete are. */
  own?: boolean;
}) {
  const reloadButton = useRef<HTMLButtonElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  useKeepFocusThroughSave(busy, { reload: reloadButton, screen });
  return <div ref={screen}>
    <h1>Workout</h1>
    {reload && <button ref={reloadButton} type="button" disabled={busy}>Reload saved workouts</button>}
    {own && <button type="button" disabled={busy || lockedAfter}>Delete</button>}
    <fieldset disabled={busy || lockedAfter}>
      {show && <button type="button">Log set</button>}
      <input aria-label="Reps" />
      <input aria-label="Bodyweight" type="checkbox" />
    </fieldset>
  </div>;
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

// A save the store could not confirm keeps every form disabled until saved workouts are reloaded.
const refused = { busy: false, lockedAfter: true, reload: true };
// App's page alert, and Reload with it, goes while the reload runs, and comes back if the reload fails.
async function reloadAfter(after: Parameters<typeof Form>[0]) {
  await act(async () => control('Reload saved workouts').focus());
  await render({ busy: true });
  expect(document.activeElement).toBe(document.body);
  await render(after);
}

it('offers Reload when a save leaves the pressed control disabled until saved workouts reload', async () => {
  await save('Log set', refused);
  expect(document.activeElement).toBe(control('Reload saved workouts'));
});

it('offers Reload after a save submitted from a text field too, which also closes the phone keyboard', async () => {
  await save('Reps', refused);
  expect(document.activeElement).toBe(control('Reload saved workouts'));
});

it('returns to the pressed control once the reload enables it again', async () => {
  await save('Log set', refused);
  await reloadAfter({ busy: false });
  expect(document.activeElement).toBe(control('Log set'));
});

it('stays on Reload when reloading fails too', async () => {
  await save('Log set', refused);
  await reloadAfter(refused);
  expect(document.activeElement).toBe(control('Reload saved workouts'));
  await reloadAfter({ busy: false });
  expect(document.activeElement).toBe(control('Log set'));
});

it("focuses the screen's heading after a reload when no control waits for it", async () => {
  await render(refused);
  await reloadAfter({ busy: false });
  expect(document.activeElement).toBe(container.querySelector('h1'));
});

it('keeps focus on Reload when a reload with no control waiting fails again', async () => {
  // As after a failed first open: Reload is offered before any save was pressed.
  await render(refused);
  await reloadAfter(refused);
  expect(document.activeElement).toBe(control('Reload saved workouts'));
  await reloadAfter({ busy: false });
  expect(document.activeElement).toBe(container.querySelector('h1'));
});

it("does not refocus a text field that submitted the refused save; the screen's heading takes focus after Reload", async () => {
  await save('Reps', refused);
  expect(document.activeElement).toBe(control('Reload saved workouts'));
  await reloadAfter({ busy: false });
  expect(document.activeElement).toBe(container.querySelector('h1'));
});

it('leaves focus where the person moved it instead of Reload', async () => {
  await save('Log set', refused);
  const outside = document.createElement('button'); document.body.append(outside);
  await act(async () => outside.focus());
  await render({ ...refused, busy: true });
  await render({ busy: false });
  expect(document.activeElement).toBe(outside);
});

// Chromium blurs a control in a disabled fieldset at once, but one disabled itself only after its next frame, which
// may come during the save or after it. Run that step during the save, or let it come after.
async function ownSave(after: Parameters<typeof Form>[0], fixupDuringSave: boolean) {
  await render({ busy: false, own: true }); control('Delete').focus();
  await render({ busy: true, own: true });
  expect(document.activeElement).toBe(control('Delete'));
  if (fixupDuringSave) await act(async () => runFocusFixup());
  await render({ ...after, own: true });
  await act(() => nextFocusFixup());
}

it.each([[true], [false]])('offers Reload for a button disabled itself (focus dropped during the save: %s)', async during => {
  await ownSave(refused, during);
  expect(document.activeElement).toBe(control('Reload saved workouts'));
});

it('returns focus to a button disabled itself that lost it during a save that worked', async () => {
  await ownSave({ busy: false }, true);
  expect(document.activeElement).toBe(control('Delete'));
});

// iOS's WebKit blurs a control in a disabled fieldset only after the next frame too, during or after the save.
describe.each([['during', true], ['after', false]])('in WebKit, with focus dropped %s the save', (_, during) => {
  beforeEach(() => { vi.restoreAllMocks(); emulateWebKitDisabledBlur(); });
  async function webKitSave(focused: string, after: Parameters<typeof Form>[0] = { busy: false }) {
    await render({ busy: false }); control(focused).focus();
    await render({ busy: true });
    expect(document.activeElement).toBe(control(focused));
    if (during) await act(async () => runFocusFixup());
    await render(after);
    await act(() => nextFocusFixup());
  }

  it('ends a save that worked on the pressed button', async () => {
    await webKitSave('Log set');
    expect(document.activeElement).toBe(control('Log set'));
  });

  it('leaves a text field blurred only if the save blurred it', async () => {
    await webKitSave('Reps');
    expect(document.activeElement).toBe(during ? document.body : control('Reps'));
  });

  it('offers Reload when a save leaves the pressed control disabled, and returns once the reload enables it', async () => {
    await webKitSave('Log set', refused);
    expect(document.activeElement).toBe(control('Reload saved workouts'));
    await act(async () => control('Reload saved workouts').focus());
    await render({ busy: true });
    if (during) await act(async () => runFocusFixup());
    await render({ busy: false });
    await act(() => nextFocusFixup());
    expect(document.activeElement).toBe(control('Log set'));
  });

  it('offers Reload after a refused save submitted from a text field', async () => {
    await webKitSave('Reps', refused);
    expect(document.activeElement).toBe(control('Reload saved workouts'));
  });
});
