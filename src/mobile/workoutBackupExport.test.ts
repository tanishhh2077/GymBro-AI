import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWorkoutBackup } from '@/core/workoutBackup';
import { emptyWorkoutData } from '@/core/workouts';
import { restoreTimeZone, setTimeZone } from '@/testTimeZone';
import { isShareCancel, saveRoutineFile, saveStudyFile, saveStudyFiles, saveWorkoutBackup, saveWorkoutCsv } from './workoutBackupExport';

vi.mock('@capacitor/filesystem', () => ({ Directory: { Cache: 'CACHE' }, Encoding: { UTF8: 'utf8' },
  Filesystem: { writeFile: vi.fn(), deleteFile: vi.fn() } }));
vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }));
const text = () => createWorkoutBackup(emptyWorkoutData(), 1000);
function useZone(zone: string, at: number, offsetMinutes: number) {
  setTimeZone(zone);
  // Fail, rather than pass by accident in the host zone, if local time does not follow the zone.
  expect(new Date(at).getTimezoneOffset()).toBe(offsetMinutes);
}
beforeEach(() => {
  vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
  vi.mocked(Filesystem.writeFile).mockReset().mockResolvedValue({ uri: 'file:///app/cache/gymbro-exports/backup.json' });
  vi.mocked(Filesystem.deleteFile).mockReset().mockResolvedValue();
  vi.mocked(Share.share).mockReset().mockResolvedValue({});
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:backup'), revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => { restoreTimeZone(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.replaceChildren(); });

it('requests a JSON download and releases its URL after admission', async () => {
  vi.useFakeTimers();
  expect(await saveWorkoutBackup(text())).toBe('download');
  const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob;
  expect(blob.size).toBe(new TextEncoder().encode(text()).byteLength);
  expect(blob.type).toContain('application/json');
  expect(HTMLAnchorElement.prototype.click).toHaveBeenCalledOnce();
  expect(document.querySelector('a')).toBeNull();
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:backup');
  expect(vi.getTimerCount()).toBe(0);
});
it('cleans up the anchor and URL if download admission throws', async () => {
  vi.mocked(HTMLAnchorElement.prototype.click).mockImplementationOnce(() => { throw new Error('blocked'); });
  await expect(saveWorkoutBackup(text())).rejects.toThrow('blocked');
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:backup');
  expect(document.querySelector('a')).toBeNull();
});
it('rejects malformed or media-bearing content before allocating export resources', async () => {
  await expect(saveWorkoutBackup('{}')).rejects.toThrow();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(Filesystem.writeFile).not.toHaveBeenCalled();
});
it('shares a native cache file and retains it for asynchronous recipient reads', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  expect(await saveWorkoutBackup(text())).toBe('share');
  expect(Filesystem.writeFile).toHaveBeenCalledWith({ path: expect.stringMatching(/^gymbro-exports\/gymbro-ai-workouts-.*\.json$/),
    data: text(), directory: Directory.Cache, encoding: Encoding.UTF8, recursive: true });
  expect(Share.share).toHaveBeenCalledWith(expect.objectContaining({ files: ['file:///app/cache/gymbro-exports/backup.json'] }));
  expect(Filesystem.deleteFile).not.toHaveBeenCalled();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});
it('exports natively using the same randomness API supported by workout IDs', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => bytes.fill(1) });
  expect(await saveWorkoutBackup(text())).toBe('share');
});
it('attempts cleanup after a native write failure and permits retry', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  vi.mocked(Filesystem.writeFile).mockRejectedValueOnce(new Error('disk full'));
  await expect(saveWorkoutBackup(text())).rejects.toThrow('disk full');
  expect(Filesystem.deleteFile).toHaveBeenCalledOnce();
  expect(Share.share).not.toHaveBeenCalled();
  expect(await saveWorkoutBackup(text())).toBe('share');
});
it('cleans cancelled or failed native sharing and exposes cleanup failures', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  vi.mocked(Share.share).mockRejectedValueOnce(new Error('cancelled'));
  await expect(saveWorkoutBackup(text())).rejects.toThrow('cancelled');
  expect(Filesystem.deleteFile).toHaveBeenCalledOnce();
  vi.mocked(Share.share).mockRejectedValueOnce(new Error('failed'));
  vi.mocked(Filesystem.deleteFile).mockRejectedValueOnce(new Error('cleanup failed'));
  await expect(saveWorkoutBackup(text())).rejects.toThrow(/cache copy/);
});
it('preserves the original native failure when its cache file was never created', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  vi.mocked(Filesystem.writeFile).mockRejectedValueOnce(new Error('disk full'));
  vi.mocked(Filesystem.deleteFile).mockRejectedValueOnce({ code: 'OS-PLUG-FILE-0008' });
  await expect(saveWorkoutBackup(text())).rejects.toThrow('disk full');
});
it('serializes native export while the share sheet is pending', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  let resume!: () => void;
  vi.mocked(Share.share).mockImplementationOnce(() => new Promise(resolve => { resume = () => resolve({}); }));
  const first = saveWorkoutBackup(text()).then(value => ({ value }), error => ({ error }));
  await vi.waitFor(() => expect(Share.share).toHaveBeenCalled());
  await expect(saveWorkoutBackup(text())).rejects.toThrow(/already|finish/i);
  resume();
  expect(await first).toEqual({ value: 'share' });
});
// 01:11 UTC on 13 December is 7:11 PM on 12 December in Chicago (UTC-6), and 18:00 UTC
// on 12 December is 7:00 AM on 13 December in Auckland (UTC+13), so a UTC date fails both.
it.each([
  { zone: 'America/Chicago', at: Date.UTC(2026, 11, 13, 1, 11), offset: 360, day: '2026-12-12' },
  { zone: 'Pacific/Auckland', at: Date.UTC(2026, 11, 12, 18), offset: -780, day: '2026-12-13' },
])('names backup and CSV files by the local calendar date in $zone', async ({ zone, at, offset, day }) => {
  vi.useFakeTimers();
  useZone(zone, at, offset);
  const names: string[] = [];
  vi.mocked(HTMLAnchorElement.prototype.click).mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
  expect(await saveWorkoutBackup(createWorkoutBackup(emptyWorkoutData(), at))).toBe('download');
  expect(await saveWorkoutCsv(emptyWorkoutData(), at)).toBe('download');
  expect(names).toEqual([`gymbro-ai-workouts-${day}.json`, `gymbro-ai-workouts-${day}.csv`]);
});
it('downloads CSV using its own filename and MIME type and releases the URL', async () => {
  vi.useFakeTimers();
  useZone('UTC', 1000, 0);
  const click = vi.mocked(HTMLAnchorElement.prototype.click);
  click.mockImplementationOnce(function (this: HTMLAnchorElement) { expect(this.download).toBe('gymbro-ai-workouts-1970-01-01.csv'); });
  expect(await saveWorkoutCsv(emptyWorkoutData(), 1000)).toBe('download');
  expect((vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob).type).toBe('text/csv;charset=utf-8');
  await vi.advanceTimersByTimeAsync(1000);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:backup');
});
it('shares CSV through native cache and cleans up a failed share', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  expect(await saveWorkoutCsv(emptyWorkoutData(), 1000)).toBe('share');
  expect(Filesystem.writeFile).toHaveBeenCalledWith(expect.objectContaining({ path: expect.stringMatching(/\.csv$/), data: expect.stringContaining('workout_id,') }));
  vi.mocked(Share.share).mockRejectedValueOnce(new Error('cancelled'));
  await expect(saveWorkoutCsv(emptyWorkoutData(), 1000)).rejects.toThrow('cancelled');
  expect(Filesystem.deleteFile).toHaveBeenCalledOnce();
});
it('serializes CSV and JSON together and validates CSV sources before allocating files', async () => {
  await expect(saveWorkoutCsv({ ...emptyWorkoutData(), media: 'private' } as never, 1000)).rejects.toThrow();
  await expect(saveWorkoutCsv(emptyWorkoutData(), NaN)).rejects.toThrow();
  expect(URL.createObjectURL).not.toHaveBeenCalled(); expect(Filesystem.writeFile).not.toHaveBeenCalled();
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  let resume!: () => void;
  vi.mocked(Share.share).mockImplementationOnce(() => new Promise(resolve => { resume = () => resolve({}); }));
  const pending = saveWorkoutCsv(emptyWorkoutData(), 1000);
  await vi.waitFor(() => expect(Share.share).toHaveBeenCalled());
  await expect(saveWorkoutBackup(text())).rejects.toThrow(/already|finish/i);
  resume(); await pending;
});

it('propagates share sheet cancellation or dismissal and cleans up the temporary cache file', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  vi.mocked(Share.share).mockRejectedValueOnce(new Error('User cancelled'));
  await expect(saveWorkoutBackup(text())).rejects.toThrow('User cancelled');
  expect(Filesystem.deleteFile).toHaveBeenCalledWith(expect.objectContaining({ directory: Directory.Cache }));
  expect(await saveWorkoutBackup(text())).toBe('share');
});

it('cleans up temporary CSV file when share sheet is dismissed and allows subsequent export', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  vi.mocked(Share.share).mockRejectedValueOnce(new Error('Share canceled'));
  await expect(saveWorkoutCsv(emptyWorkoutData(), 1000)).rejects.toThrow('Share canceled');
  expect(Filesystem.deleteFile).toHaveBeenCalledWith(expect.objectContaining({
    path: expect.stringMatching(/\.csv$/),
    directory: Directory.Cache,
  }));
  expect(await saveWorkoutCsv(emptyWorkoutData(), 1000)).toBe('share');
});

it('clears export lock even when share cancellation cleanup fails with unexpected error', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  vi.mocked(Share.share).mockRejectedValueOnce(new Error('share failed'));
  vi.mocked(Filesystem.deleteFile).mockRejectedValueOnce(new Error('EPERM: operation not permitted'));
  await expect(saveWorkoutBackup(text())).rejects.toThrow(/File sharing could not be confirmed/);
  expect(await saveWorkoutBackup(text())).toBe('share');
});

it('propagates filesystem write failure for CSV export without calling share and allows retry', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  vi.mocked(Filesystem.writeFile).mockRejectedValueOnce(new Error('ENOSPC: no space left on device'));
  await expect(saveWorkoutCsv(emptyWorkoutData(), 1000)).rejects.toThrow('ENOSPC');
  expect(Share.share).not.toHaveBeenCalled();
  expect(Filesystem.deleteFile).toHaveBeenCalledWith(expect.objectContaining({
    path: expect.stringMatching(/\.csv$/),
    directory: Directory.Cache,
  }));
  expect(await saveWorkoutCsv(emptyWorkoutData(), 1000)).toBe('share');
});

it('exposes storage error when filesystem write fails and deleteFile throws unexpected error', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  vi.mocked(Filesystem.writeFile).mockRejectedValueOnce(new Error('permission denied'));
  vi.mocked(Filesystem.deleteFile).mockRejectedValueOnce(new Error('storage failure'));
  await expect(saveWorkoutBackup(text())).rejects.toThrow(/temporary cache copy could not be removed/);
  expect(await saveWorkoutBackup(text())).toBe('share');
});

it('prevents concurrent double invocation from corrupting export state across overlapping calls', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  let resolveShare!: () => void;
  vi.mocked(Share.share).mockImplementationOnce(() => new Promise(resolve => { resolveShare = () => resolve({}); }));

  const firstExport = saveWorkoutBackup(text());
  await vi.waitFor(() => expect(Filesystem.writeFile).toHaveBeenCalledTimes(1));

  await expect(saveWorkoutBackup(text())).rejects.toThrow(/already open/i);
  await expect(saveWorkoutCsv(emptyWorkoutData(), 1000)).rejects.toThrow(/already open/i);

  resolveShare();
  expect(await firstExport).toBe('share');

  expect(await saveWorkoutBackup(text())).toBe('share');
});

it('releases concurrency lock when in-flight export fails so subsequent export succeeds', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  let rejectShare!: (err: unknown) => void;
  vi.mocked(Share.share).mockImplementationOnce(() => new Promise((_, reject) => { rejectShare = reject; }));

  const firstExport = saveWorkoutBackup(text());
  await vi.waitFor(() => expect(Share.share).toHaveBeenCalledTimes(1));

  await expect(saveWorkoutBackup(text())).rejects.toThrow(/already open/i);

  rejectShare(new Error('share failed'));
  await expect(firstExport).rejects.toThrow('share failed');

  expect(await saveWorkoutBackup(text())).toBe('share');
});

it('cleans up anchor, URL, and lock when web CSV download throws during click', async () => {
  vi.mocked(HTMLAnchorElement.prototype.click).mockImplementationOnce(() => { throw new Error('click blocked'); });
  await expect(saveWorkoutCsv(emptyWorkoutData(), 1000)).rejects.toThrow('click blocked');
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:backup');
  expect(document.querySelector('a')).toBeNull();
  expect(await saveWorkoutCsv(emptyWorkoutData(), 1000)).toBe('download');
});

it('shares a validated routine through native cache without any workout records', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  const routine = JSON.stringify({ format: 'gymbro-ai-routine', version: 1, routine: { name: 'Synthetic upper', unit: 'kg', exercises: [{ name: 'Row' }] } });
  expect(await saveRoutineFile(routine)).toBe('share');
  expect(Filesystem.writeFile).toHaveBeenCalledWith(expect.objectContaining({ path: expect.stringMatching(/^gymbro-exports\/gymbro-routine-synthetic-upper-.*\.json$/), data: routine }));
  expect(Share.share).toHaveBeenCalledWith(expect.objectContaining({ title: 'GymBro AI routine', files: ['file:///app/cache/gymbro-exports/backup.json'] }));
});

it('downloads a study file under its own validated name and type', async () => {
  expect(await saveStudyFile('time_s,event,note\n', 'p01-bench-1.marks.csv', 'csv')).toBe('download');
  expect((vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob).type).toContain('text/csv');
  expect(vi.mocked(HTMLAnchorElement.prototype.click).mock.contexts[0]).toMatchObject({ download: 'p01-bench-1.marks.csv' });
});

it('refuses study file names that could escape or mismatch their type before exporting', async () => {
  for (const name of ['../x.json', 'a/b.json', 'x.csv', 'x.json.exe', '']) {
    await expect(saveStudyFile('{}', name, 'json')).rejects.toThrow('not valid');
  }
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

it('shares a study file natively with the original extension', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  expect(await saveStudyFile('{}', 'p01.pose-trace.json', 'json')).toBe('share');
  const path = vi.mocked(Filesystem.writeFile).mock.calls[0][0].path;
  expect(path).toMatch(/^gymbro-exports\/p01\.pose-trace-[0-9a-f]{32}\.json$/);
});

const routineText = JSON.stringify({ format: 'gymbro-ai-routine', version: 1,
  routine: { name: 'Synthetic upper', unit: 'kg', exercises: [{ name: 'Row' }] } });

it.each([
  ['backup', () => saveWorkoutBackup(text()), 'json'],
  ['workout CSV', () => saveWorkoutCsv(emptyWorkoutData(), 1000), 'csv'],
  ['routine', () => saveRoutineFile(routineText), 'json'],
  ['study JSON', () => saveStudyFile('{}', 'synthetic.pose-trace.json', 'json'), 'json'],
  ['study CSV', () => saveStudyFile('time_s,event,note\n', 'synthetic.marks.csv', 'csv'), 'csv'],
] as const)('writes %s into the allowed cache folder and shares the filesystem URI', async (_name, save, extension) => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  vi.mocked(Filesystem.writeFile).mockImplementationOnce(async options => ({ uri: `file:///app/cache/${options.path}` }));

  expect(await save()).toBe('share');

  const file = vi.mocked(Filesystem.writeFile).mock.calls[0][0];
  expect(file).toMatchObject({ directory: Directory.Cache, encoding: Encoding.UTF8, recursive: true });
  expect(file.path).toMatch(/^gymbro-exports\/[A-Za-z0-9._-]+$/);
  expect(file.path).toMatch(new RegExp(`-[0-9a-f]{32}\\.${extension}$`));
  expect(Share.share).toHaveBeenCalledWith(expect.objectContaining({ files: [`file:///app/cache/${file.path}`] }));
  expect(Filesystem.deleteFile).not.toHaveBeenCalled();
});

it('removes only the failed export while retaining previous successful handoffs', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  await saveWorkoutBackup(text());
  const successful = vi.mocked(Filesystem.writeFile).mock.calls[0][0].path;
  vi.mocked(Share.share).mockRejectedValueOnce(new Error('Share canceled'));

  await expect(saveStudyFile('{}', 'synthetic.pose-trace.json', 'json')).rejects.toThrow('Share canceled');

  const failed = vi.mocked(Filesystem.writeFile).mock.calls[1][0].path;
  expect(failed).toMatch(/^gymbro-exports\/synthetic\.pose-trace-[0-9a-f]{32}\.json$/);
  expect(failed).not.toBe(successful);
  expect(Filesystem.deleteFile).toHaveBeenCalledExactlyOnceWith({ path: failed, directory: Directory.Cache });
  expect(await saveRoutineFile(routineText)).toBe('share');
  expect(Filesystem.deleteFile).toHaveBeenCalledTimes(1);
});

describe('saving several study files at once', () => {
  const files = [
    { text: '{"a":1}\n', filename: 'p01.annotation.json', format: 'json' as const },
    { text: 'time_s,event,note\n', filename: 'p01.marks.csv', format: 'csv' as const },
    { text: '{"t":1}\n', filename: 'p01.pose-trace.json', format: 'json' as const },
  ];
  const native = () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    vi.mocked(Filesystem.writeFile).mockImplementation(async ({ path }) => ({ uri: `file:///cache/${path}` }));
  };

  it('writes every file and hands them to one share sheet in order', async () => {
    native();
    expect(await saveStudyFiles(files)).toBe('share');
    const writes = vi.mocked(Filesystem.writeFile).mock.calls.map(([call]) => call);
    expect(writes.map((w) => w.data)).toEqual(files.map((f) => f.text));
    expect(writes.map((w) => w.path)).toEqual([
      expect.stringMatching(/^gymbro-exports\/p01\.annotation-[0-9a-f]{32}\.json$/),
      expect.stringMatching(/^gymbro-exports\/p01\.marks-[0-9a-f]{32}\.csv$/),
      expect.stringMatching(/^gymbro-exports\/p01\.pose-trace-[0-9a-f]{32}\.json$/),
    ]);
    expect(Share.share).toHaveBeenCalledOnce();
    expect(vi.mocked(Share.share).mock.calls[0][0].files).toEqual(writes.map((w) => `file:///cache/${w.path}`));
    expect(Filesystem.deleteFile).not.toHaveBeenCalled();
  });

  it('removes every written copy when the share sheet is cancelled', async () => {
    native();
    vi.mocked(Share.share).mockRejectedValueOnce(new Error('Share canceled'));
    await expect(saveStudyFiles(files)).rejects.toThrow('Share canceled');
    const written = vi.mocked(Filesystem.writeFile).mock.calls.map(([call]) => call.path);
    expect(vi.mocked(Filesystem.deleteFile).mock.calls.map(([call]) => call.path)).toEqual(written);
    expect(await saveStudyFiles(files)).toBe('share');
  });

  it('removes earlier copies and shares nothing when a later write fails', async () => {
    native();
    vi.mocked(Filesystem.writeFile)
      .mockImplementationOnce(async ({ path }) => ({ uri: `file:///cache/${path}` }))
      .mockRejectedValueOnce(new Error('Disk full'));
    vi.mocked(Filesystem.deleteFile).mockResolvedValueOnce().mockRejectedValueOnce(Object.assign(new Error('missing'), { code: 'OS-PLUG-FILE-0008' }));
    await expect(saveStudyFiles(files)).rejects.toThrow('Disk full');
    expect(Share.share).not.toHaveBeenCalled();
    expect(Filesystem.deleteFile).toHaveBeenCalledTimes(2);
  });

  it('reports a copy that could not be removed after a failure', async () => {
    native();
    vi.mocked(Share.share).mockRejectedValueOnce(new Error('Share canceled'));
    vi.mocked(Filesystem.deleteFile).mockRejectedValueOnce(new Error('locked'));
    await expect(saveStudyFiles(files)).rejects.toThrow('temporary cache copy could not be removed');
  });

  it('refuses bad names, mismatched formats, duplicates or an empty list before writing anything', async () => {
    native();
    await expect(saveStudyFiles([])).rejects.toThrow();
    await expect(saveStudyFiles([{ ...files[0], filename: '../x.json' }])).rejects.toThrow('not valid');
    await expect(saveStudyFiles([{ ...files[1], format: 'json' }])).rejects.toThrow('not valid');
    await expect(saveStudyFiles([files[0], files[0]])).rejects.toThrow();
    expect(Filesystem.writeFile).not.toHaveBeenCalled();
    expect(Share.share).not.toHaveBeenCalled();
  });

  it('falls back to one download per file in the browser and releases every URL', async () => {
    vi.useFakeTimers();
    const downloads: string[] = [];
    vi.mocked(HTMLAnchorElement.prototype.click).mockImplementation(function (this: HTMLAnchorElement) { downloads.push(this.download); });
    expect(await saveStudyFiles(files)).toBe('download');
    expect(downloads).toEqual(files.map((f) => f.filename));
    const blobs = vi.mocked(URL.createObjectURL).mock.calls.map(([b]) => b as Blob);
    expect(await Promise.all(blobs.map((b) => b.text()))).toEqual(files.map((f) => f.text));
    expect(blobs[1].type).toContain('text/csv');
    await vi.advanceTimersByTimeAsync(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(3);
    expect(document.querySelector('a')).toBeNull();
  });
});

it('recognises only the share sheet cancellation as a cancel', () => {
  expect(isShareCancel(new Error('Share canceled'))).toBe(true);
  expect(isShareCancel(new Error('Disk full'))).toBe(false);
  expect(isShareCancel('Share canceled')).toBe(false);
});

it.each(['', undefined])('keeps Android study exports unconfirmed without a share recipient (%s)', async activityType => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
  vi.mocked(Share.share).mockResolvedValueOnce({ activityType });
  const files = [
    { text: '{}', filename: 'synthetic.annotation.json', format: 'json' as const },
    { text: 'time_s,event,note\n', filename: 'synthetic.marks.csv', format: 'csv' as const },
  ];

  const outcome = await saveStudyFiles(files).then(value => ({ value }), error => ({ error }));

  expect(outcome).toHaveProperty('error');
  if (!('error' in outcome)) return;
  // AnnotationPanel's neutral notice and leave guard use this classification.
  expect(isShareCancel(outcome.error)).toBe(true);
  // A lost callback cannot prove that no destination read the files.
  expect(Filesystem.deleteFile).not.toHaveBeenCalled();
  vi.mocked(Share.share).mockResolvedValueOnce({ activityType: 'com.android.bluetooth' });
  expect(await saveStudyFiles(files)).toBe('share');
});

it('preserves iOS share handoffs without an activity identifier', async () => {
  vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
  vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('ios');
  vi.mocked(Share.share).mockResolvedValueOnce({ activityType: '' });
  expect(await saveStudyFile('{}', 'synthetic.annotation.json', 'json')).toBe('share');
  expect(Filesystem.deleteFile).not.toHaveBeenCalled();
});
it('blames this device\'s saved workouts, not a chosen file, when the backup to save does not pass the checks', async () => {
  const workout = { id: 'w', name: '', unit: 'kg', startedAt: 1, finishedAt: 2, exercises: [{ id: 'e', name: 'Row', sets: [{ id: 's', reps: 5, weight: 50 }] }] };
  const bad = JSON.stringify({ format: 'gymbro-ai-workout-backup', version: 1, exportedAt: 1000, data: { ...emptyWorkoutData(), history: [workout] } });
  await expect(saveWorkoutBackup(bad)).rejects.toThrow(
    'The workouts saved on this device did not pass the backup checks, so no backup was made. Nothing on this device was changed.');
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  expect(await saveWorkoutBackup(bad.replace('"name":""', '"name":"Pull"'))).toBe('download');
});
