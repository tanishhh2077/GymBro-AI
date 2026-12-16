import { spawnSync } from 'node:child_process';
import { afterEach, expect, it, vi } from 'vitest';
import { restoreTimeZone, setTimeZone } from './testTimeZone';

const NativeDate = Date;
const NativeDateTimeFormat = Intl.DateTimeFormat;
afterEach(() => { restoreTimeZone(); vi.useRealTimers(); });

// Instants next to each zone's 2026 clock changes, and local times that fall in a spring gap,
// an autumn overlap, or outside their month, which the Date constructor must normalise.
const instants = [
  Date.UTC(2026, 0, 15, 12), Date.UTC(2026, 2, 8, 7, 59), Date.UTC(2026, 2, 8, 8), Date.UTC(2026, 2, 29, 1),
  Date.UTC(2026, 3, 4, 13, 59), Date.UTC(2026, 3, 4, 14), Date.UTC(2026, 8, 26, 13, 59), Date.UTC(2026, 8, 26, 14),
  Date.UTC(2026, 9, 25, 0, 59, 59, 999), Date.UTC(2026, 9, 25, 1), Date.UTC(2026, 10, 1, 6, 59), Date.UTC(2026, 10, 1, 7),
  Date.UTC(2026, 10, 28),
];
const localTimes = [
  [2026, 2, 8, 2, 30], [2026, 10, 1, 1, 30], [2026, 9, 25, 1, 30], [2026, 8, 27, 2, 30], [2026, 3, 5, 2, 30],
  [2026, 10, 1 - 7 * 11], [2026, 10, 1, 0, 0, 0, -1], [2026, 12, 0], [2026, 2, 29, 1, 15],
];
const zones = ['America/Chicago', 'Pacific/Auckland', 'Europe/London', 'Asia/Kathmandu', 'Pacific/Kiritimati', 'UTC'];

function observe(instantList: number[], localList: number[][]) {
  return {
    instants: instantList.map(time => {
      const date = new Date(time);
      return [date.getFullYear(), date.getMonth(), date.getDate(), date.getDay(), date.getHours(), date.getMinutes(),
        date.getSeconds(), date.getMilliseconds(), date.getTimezoneOffset(), date.toString(), date.toDateString(),
        date.toTimeString(), date.toLocaleString(undefined, { day: 'numeric', hour: 'numeric' })];
    }),
    // A spread into a constructor keeps the argument count, which chooses the local-time form.
    locals: localList.map(fields => new Date(...(fields as [number, number])).getTime()),
  };
}

/** What the real runtime reports in a fresh Node process whose zone is set before it starts. */
function observeInProcess(zone: string) {
  const script = `const observe = ${observe.toString()};
    process.stdout.write(JSON.stringify(observe(${JSON.stringify(instants)}, ${JSON.stringify(localTimes)})));`;
  const run = spawnSync(process.execPath, ['-e', script], { env: { ...process.env, TZ: zone }, encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`The ${zone} probe failed: ${run.stderr}`);
  return JSON.parse(run.stdout) as ReturnType<typeof observe>;
}

it.each(zones)('matches a real Node process started in %s', zone => {
  const real = observeInProcess(zone);
  setTimeZone(zone);
  expect(observe(instants, localTimes)).toEqual(real);
});

it('formats in the simulated zone unless a caller names one, and restores the real Date and Intl', () => {
  const at = Date.UTC(2026, 11, 8, 23);
  const earlier = new Date(at);
  const nativeGetDate = Date.prototype.getDate;
  setTimeZone('Pacific/Kiritimati');
  // A date made before the change moves with it, as after a real zone change.
  expect([earlier.getDate(), earlier.toLocaleDateString('en-US', { day: 'numeric' })]).toEqual([9, '9']);
  expect(new Intl.DateTimeFormat('en-US', { day: 'numeric' }).format(at)).toBe('9');
  expect(Intl.DateTimeFormat('en-US', { day: 'numeric', timeZone: 'UTC' }).format(at)).toBe('8');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Pacific/Kiritimati');
  expect(new Intl.DateTimeFormat()).toBeInstanceOf(Intl.DateTimeFormat);
  expect(new Date(at).toLocaleDateString('en-US', { day: 'numeric', timeZone: 'UTC' })).toBe('8');
  setTimeZone('Pacific/Honolulu');
  expect(new Date(at).getDate()).toBe(8);
  restoreTimeZone();
  expect(globalThis.Date).toBe(NativeDate);
  expect(Intl.DateTimeFormat).toBe(NativeDateTimeFormat);
  expect(Date.prototype.getDate).toBe(nativeGetDate);
});

it('keeps the time of fake timers installed first and leaves them in place when it restores', () => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 10, 28, 12));
  const FakeDate = globalThis.Date;
  setTimeZone('Pacific/Auckland');
  expect(Date.now()).toBe(Date.UTC(2026, 10, 28, 12));
  expect(new Date().getDate()).toBe(29);
  vi.setSystemTime(Date.UTC(2026, 10, 28, 9));
  expect(new Date().getHours()).toBe(22);
  restoreTimeZone();
  expect(globalThis.Date).toBe(FakeDate);
});

it('fails loudly for a zone it does not know and for local time it does not simulate', () => {
  expect(() => setTimeZone('Mars/Olympus_Mons')).toThrow(RangeError);
  setTimeZone('America/Chicago');
  expect(new Date('2026-11-28').getTime()).toBe(Date.UTC(2026, 10, 28));
  expect(new Date('2026-11-28T00:00:00.000Z').getTime()).toBe(Date.UTC(2026, 10, 28));
  expect(new Date('2026-11-28T00:00:00+13:00').getTime()).toBe(Date.UTC(2026, 10, 27, 11));
  expect(() => new Date('2026-11-28T10:00')).toThrow(/not simulated/);
  expect(() => Date.parse('Nov 28 2026')).toThrow(/not simulated/);
  expect(() => new Date(0).setHours(1)).toThrow(/not simulated/);
});
