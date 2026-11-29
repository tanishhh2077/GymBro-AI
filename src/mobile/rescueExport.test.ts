import { Capacitor } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { saveRescueFile } from './workoutBackupExport';

vi.mock('@capacitor/filesystem', () => ({ Directory: { Cache: 'CACHE' }, Encoding: { UTF8: 'utf8' },
  Filesystem: { writeFile: vi.fn(), deleteFile: vi.fn() } }));
vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }));
const at = Date.UTC(2026, 10, 28);
beforeEach(() => {
  vi.mocked(Filesystem.writeFile).mockReset().mockResolvedValue({ uri: 'file:///cache/x.json' });
  vi.mocked(Filesystem.deleteFile).mockReset().mockResolvedValue();
  vi.mocked(Share.share).mockReset().mockResolvedValue({});
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:rescue'), revokeObjectURL: vi.fn() });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.replaceChildren(); });

it('downloads the rescue file under its own dated name in a browser', async () => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  let name = '';
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { name = this.download; });
  expect(await saveRescueFile('{"record":1}', at)).toBe('download');
  expect(name).toBe('gymbro-ai-unreadable-library-2026-11-28.json');
});

it('shares the rescue file from the app cache on a phone', async () => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
  expect(await saveRescueFile('{"record":1}', at)).toBe('share');
  const write = vi.mocked(Filesystem.writeFile).mock.calls[0][0];
  expect(write.path).toMatch(/^gymbro-exports\/gymbro-ai-unreadable-library-2026-11-28-[0-9a-f]{32}\.json$/);
  expect(write.data).toBe('{"record":1}');
  expect(vi.mocked(Share.share).mock.calls[0][0]).toMatchObject({ dialogTitle: 'Save your unreadable workout data' });
});
