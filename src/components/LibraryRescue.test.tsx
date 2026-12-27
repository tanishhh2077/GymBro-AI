import { act } from 'react';
import { Capacitor } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkoutError } from '@/core/workouts';
import { emulateChromiumDisabledBlur, emulateWebKitDisabledBlur, nextFocusFixup } from '@/testFocus';
import { LibraryRescue } from './LibraryRescue';
vi.mock('@capacitor/filesystem', () => ({ Directory: { Cache: 'CACHE' }, Encoding: { UTF8: 'utf8' },
  Filesystem: { writeFile: vi.fn(), deleteFile: vi.fn() } }));
vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });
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
    expect(host.textContent).toMatch(/The file may not have been saved. Your data is still stored/);
    await act(async () => root.render(<LibraryRescue read={async () => { throw new Error('io'); }} />));
    await click();
    expect(host.textContent).toMatch(/could not be saved. Your data is still stored/);
    await act(async () => root.render(<LibraryRescue read={async () => { throw new WorkoutError('storage', 'The saved data could not be read. It has not been changed.'); }} />));
    await click();
    expect(host.textContent).toMatch(/could not be read. It has not been changed/);
  });

  it('reports uncertainty when Android returns without confirming a share recipient', async () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    vi.mocked(Filesystem.writeFile).mockResolvedValue({ uri: 'file:///cache/rescue.json' });
    vi.mocked(Share.share).mockResolvedValue({ activityType: '' });
    await act(async () => root.render(<LibraryRescue read={async () => ({ revision: 'bad' })} />));
    await click();
    expect(Share.share).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('The file may not have been saved. Your data is still stored on this device.');
    expect(host.textContent).not.toContain('Keep the saved file');
    expect(host.querySelector('button')!.disabled).toBe(false);
  });

  // A screen reader announces a status region when its text changes, not when the region is inserted with its text.
  it('says each outcome in a region already on the page, emptied while the next save runs', async () => {
    let finish!: () => void;
    const save = vi.fn(() => new Promise<'download'>(resolve => { finish = () => resolve('download'); }));
    await act(async () => root.render(<LibraryRescue read={async () => ({ revision: 'bad' })} save={save} />));
    const region = host.querySelector('[role="status"]')!;
    expect(region.textContent).toBe('');
    await click();
    expect(region.textContent).toBe('');
    await act(async () => finish());
    expect(host.querySelector('[role="status"]')).toBe(region);
    expect(region.textContent).toContain('Download requested.');
    await click();
    expect(region.textContent).toBe('');
    await act(async () => finish());
    expect(host.querySelector('[role="status"]')).toBe(region);
    expect(region.textContent).toContain('Download requested.');
  });

  // Saving disables the button, and Chromium then drops keyboard focus to the page body (measured on port 4184).
  it.each(['chromium', 'webkit'] as const)('gives focus back to the button once a save it started ends (%s)', async engine => {
    (engine === 'chromium' ? emulateChromiumDisabledBlur : emulateWebKitDisabledBlur)();
    let finish!: () => void;
    const save = vi.fn(() => new Promise<'download'>(resolve => { finish = () => resolve('download'); }));
    await act(async () => root.render(<LibraryRescue read={async () => ({ revision: 'bad' })} save={save} />));
    const button = host.querySelector('button')!;
    button.focus();
    await click();
    await act(async () => { await nextFocusFixup(); });
    expect(document.activeElement).toBe(document.body);
    await act(async () => finish());
    expect(document.activeElement).toBe(button);
  });

  it('leaves focus where the person moved it while the file was being saved', async () => {
    emulateChromiumDisabledBlur();
    let finish!: () => void;
    const save = vi.fn(() => new Promise<'download'>(resolve => { finish = () => resolve('download'); }));
    const other = document.createElement('button'); document.body.append(other);
    try {
      await act(async () => root.render(<LibraryRescue read={async () => ({ revision: 'bad' })} save={save} />));
      host.querySelector('button')!.focus();
      await click();
      other.focus();
      await act(async () => finish());
      expect(document.activeElement).toBe(other);
    } finally { other.remove(); }
  });
});
