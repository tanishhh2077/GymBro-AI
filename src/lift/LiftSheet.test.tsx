import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { LiftSheet } from './LiftSheet';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); document.body.replaceChildren(); });

function Screen({ gone = false, onClosed }: { /** The button goes away while the sheet is open. */ gone?: boolean; onClosed?: () => void }) {
  const [open, setOpen] = useState(false);
  return <><h1 tabIndex={-1}>Workout</h1>{!(gone && open) && <button onClick={() => setOpen(true)}>Details</button>}<button id="other">Other</button>
    {open && <LiftSheet title="Back squat" onClose={() => setOpen(false)} onClosed={onClosed}>Four sets</LiftSheet>}</>;
}
/** Opens the sheet and closes it again. Radix gives the focus back a moment later. */
async function visit(screen: React.ReactNode, tapped = false) {
  await act(async () => root.render(screen));
  const button = host.querySelector('button')!;
  if (!tapped) button.focus();
  await act(async () => button.click());
  expect(document.activeElement!.textContent).toBe('Back squat');
  await act(async () => { document.querySelector<HTMLButtonElement>('[aria-label="Close"]')!.click(); });
  await act(async () => { await new Promise(next => setTimeout(next, 5)); });
  expect(document.querySelector('[role="dialog"]')).toBeNull();
}

it('gives the focus back to the button that opened it', async () => {
  await visit(<Screen />);
  expect(document.activeElement!.textContent).toBe('Details');
});

it('goes to the screen’s heading where no button had the focus, as in Safari, or the button is gone', async () => {
  await visit(<Screen />, true);
  expect(document.activeElement!.textContent).toBe('Workout');
  await act(async () => root.render(null));
  await visit(<Screen gone />);
  expect(document.activeElement!.textContent).toBe('Workout');
});

it('lets a screen choose the place itself', async () => {
  await visit(<Screen onClosed={() => document.getElementById('other')!.focus()} />);
  expect(document.activeElement!.id).toBe('other');
});
