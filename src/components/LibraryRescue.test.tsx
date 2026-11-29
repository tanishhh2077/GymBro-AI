import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkoutError } from '@/core/workouts';
import { LibraryRescue } from './LibraryRescue';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const click = async () => { await act(async () => host.querySelector('button')!.click()); };

describe('LibraryRescue', () => {
  it('saves the stored record as a rescue file', async () => {
    const save = vi.fn(async () => 'share' as const);
    await act(async () => root.render(<LibraryRescue read={async () => ({ revision: 'bad' })} save={save} now={() => 5} />));
    await click();
    expect(save).toHaveBeenCalledTimes(1);
    const [text, at] = save.mock.calls[0] as unknown as [string, number];
    expect(JSON.parse(text)).toMatchObject({ format: 'gymbro-ai-unreadable-library', record: { revision: 'bad' } });
    expect(at).toBe(5);
    expect(host.textContent).toMatch(/Keep the saved file/);
  });

  it('says when nothing is stored instead of saving an empty file', async () => {
    const save = vi.fn(async () => 'download' as const);
    await act(async () => root.render(<LibraryRescue read={async () => undefined} save={save} />));
    await click();
    expect(save).not.toHaveBeenCalled();
    expect(host.textContent).toMatch(/No saved workout data was found/);
  });

  it('reports a canceled share or a read failure and keeps the data in place', async () => {
    await act(async () => root.render(<LibraryRescue read={async () => ({})} save={async () => { throw new Error('Share canceled'); }} />));
    await click();
    expect(host.textContent).toMatch(/Saving was canceled. Your data is still stored/);
    await act(async () => root.render(<LibraryRescue read={async () => { throw new Error('io'); }} />));
    await click();
    expect(host.textContent).toMatch(/could not be saved. Your data is still stored/);
    await act(async () => root.render(<LibraryRescue read={async () => { throw new WorkoutError('storage', 'The saved data could not be read. It has not been changed.'); }} />));
    await click();
    expect(host.textContent).toMatch(/could not be read. It has not been changed/);
  });
});
