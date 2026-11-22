import { describe, expect, it, vi } from 'vitest';
import { ensureSharedFolderNote, SHARED_FOLDER_NOTE } from './iosSharedFolder';

function fakeFs(existing: boolean) {
  return {
    stat: vi.fn(async () => {
      if (!existing) throw new Error('File does not exist');
      return {};
    }),
    writeFile: vi.fn<(options: { path: string; directory: string; data: string }) => Promise<{ uri: string }>>(
      async () => ({ uri: 'file:///Documents/note' })),
  };
}

describe('ensureSharedFolderNote', () => {
  it('writes the note into Documents on iOS when it is missing', async () => {
    const fs = fakeFs(false);
    await ensureSharedFolderNote({ isNative: true, platform: 'ios', fs });
    expect(fs.writeFile).toHaveBeenCalledTimes(1);
    const call = fs.writeFile.mock.calls[0][0];
    expect(call.path).toBe(SHARED_FOLDER_NOTE);
    expect(call.directory).toBe('DOCUMENTS');
    expect(call.data).toMatch(/Apple Devices/);
    expect(call.data).toMatch(/iCloud Backup/);
    expect(call.data).toMatch(/not uploaded/);
  });

  it('leaves an existing note alone', async () => {
    const fs = fakeFs(true);
    await ensureSharedFolderNote({ isNative: true, platform: 'ios', fs });
    expect(fs.writeFile).not.toHaveBeenCalled();
  });

  it.each([
    [false, 'web'],
    [true, 'android'],
  ])('does nothing when native=%s on %s', async (isNative, platform) => {
    const fs = fakeFs(false);
    await ensureSharedFolderNote({ isNative, platform, fs });
    expect(fs.stat).not.toHaveBeenCalled();
    expect(fs.writeFile).not.toHaveBeenCalled();
  });

  it('reports a failed write instead of throwing', async () => {
    const fs = fakeFs(false);
    fs.writeFile.mockRejectedValueOnce(new Error('disk full'));
    const onError = vi.fn();
    await expect(ensureSharedFolderNote({ isNative: true, platform: 'ios', fs, onError })).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/folder note/));
  });
});
