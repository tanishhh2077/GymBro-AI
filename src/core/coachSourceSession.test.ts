import { describe, expect, it } from 'vitest';
import {
  CoachSourceError, createCoachSourceSession, libraryKey, SourceReadAborted,
  type CoachSource, type CoachSourceErrorReason, type LibraryIdentity, type SourceRead,
} from './coachSourceSession';

// Synthetic identities only; no real accounts, providers or health data.
const guest: LibraryIdentity = { kind: 'guest' };
const alex: LibraryIdentity = { kind: 'account', namespace: 'demo.supabase.co', accountId: '11111111-1111-4111-8111-111111111111' };
const sam: LibraryIdentity = { kind: 'account', namespace: 'demo.supabase.co', accountId: '22222222-2222-4222-8222-222222222222' };
const health: CoachSource = { kind: 'device-health', store: 'apple-health' };
const vegaA: CoachSource = { kind: 'external-account', provider: 'vega', accountId: '7' };
const vegaB: CoachSource = { kind: 'external-account', provider: 'vega', accountId: '8' };
const sleep = { minutes: 330 };

function expectError(action: () => unknown, reason: CoachSourceErrorReason) {
  let caught: unknown;
  try { action(); } catch (error) { caught = error; }
  expect(caught).toBeInstanceOf(CoachSourceError);
  expect((caught as CoachSourceError).reason).toBe(reason);
  expect((caught as Error).message).not.toBe('');
}

function expectAborted(read: SourceRead, reason: string) {
  expect(read.signal.aborted).toBe(true);
  expect(read.signal.reason).toBeInstanceOf(SourceReadAborted);
  expect((read.signal.reason as SourceReadAborted).reason).toBe(reason);
}

describe('library identity', () => {
  it('uses the same keys as the app library switch', () => {
    expect(libraryKey(guest)).toBe('guest');
    expect(libraryKey(alex)).toBe('demo.supabase.co:11111111-1111-4111-8111-111111111111');
  });
});

describe('confirmation', () => {
  it('requires an explicit confirmation even while signed in', () => {
    const session = createCoachSourceSession(alex);
    expect(session.isConfirmed(health)).toBe(false);
    expectError(() => session.startRead(health), 'not-confirmed');
    const binding = session.confirm({ source: health, library: alex });
    expect(binding).toMatchObject({ source: health, library: alex });
    expect(session.isConfirmed(health)).toBe(true);
    expect(session.bindings()).toEqual([binding]);
  });

  it('refuses a confirmation that names a library other than the active one', () => {
    const session = createCoachSourceSession(guest);
    expectError(() => session.confirm({ source: health, library: alex }), 'library-not-active');
    expect(session.isConfirmed(health)).toBe(false);
  });

  it('refuses to confirm a source twice instead of silently replacing the binding', () => {
    const session = createCoachSourceSession(guest);
    session.confirm({ source: health, library: guest });
    expectError(() => session.confirm({ source: health, library: guest }), 'already-confirmed');
  });

  it('validates sources and libraries at the boundary', () => {
    const session = createCoachSourceSession(guest);
    const bad = (source: unknown) => () => session.confirm({ source: source as CoachSource, library: guest });
    expectError(bad(null), 'invalid-source');
    expectError(bad({ kind: 'device-health', store: 'fitbit' }), 'invalid-source');
    expectError(bad({ kind: 'device-health', store: 'apple-health', extra: 1 }), 'invalid-source');
    expectError(bad({ kind: 'external-account', provider: 'vega', accountId: '' }), 'invalid-source');
    expectError(bad({ kind: 'external-account', provider: 'vega', accountId: 7 }), 'invalid-source');
    expectError(bad({ kind: 'external-account', provider: 'Vega Cloud', accountId: '7' }), 'invalid-source');
    expectError(bad({ kind: 'external-account', provider: 'vega', accountId: 'a\u0000b' }), 'invalid-source');
    expectError(bad({ kind: 'external-account', provider: 'vega', accountId: 'x'.repeat(257) }), 'invalid-source');
    expectError(() => session.confirm({ source: health, library: { kind: 'account', namespace: '', accountId: 'x' } }), 'invalid-library');
    expectError(() => createCoachSourceSession({ kind: 'account', namespace: 'demo', accountId: '' }), 'invalid-library');
    expectError(() => createCoachSourceSession({ kind: 'owner' } as unknown as LibraryIdentity), 'invalid-library');
    expectError(() => session.switchLibrary({ kind: 'guest', accountId: 'x' } as unknown as LibraryIdentity), 'invalid-library');
  });

  it('keeps its own copy of the confirmed source and library', () => {
    const source = { ...vegaA };
    const library = { ...alex };
    const session = createCoachSourceSession(library);
    session.confirm({ source, library });
    source.accountId = '8';
    library.accountId = 'changed';
    expect(session.isConfirmed(vegaA)).toBe(true);
    expect(session.isConfirmed(vegaB)).toBe(false);
    expect(session.activeLibrary()).toEqual(alex);
  });
});

describe('reads', () => {
  it('delivers a current result once, tagged with its library and source', () => {
    const session = createCoachSourceSession(alex);
    const binding = session.confirm({ source: health, library: alex });
    const read = session.startRead(health);
    expect(read).toMatchObject({ source: health, library: alex, generation: binding.generation });
    expect(read.signal.aborted).toBe(false);
    expect(session.pendingReads()).toBe(1);
    expect(session.deliver(read, sleep)).toEqual({ status: 'delivered', library: alex, source: health, value: sleep });
    expect(session.pendingReads()).toBe(0);
    expect(session.deliver(read, sleep)).toEqual({ status: 'discarded', reason: 'already-settled' });
  });

  it('cancels one read without touching the binding', () => {
    const session = createCoachSourceSession(guest);
    session.confirm({ source: health, library: guest });
    const read = session.startRead(health);
    session.cancel(read);
    expectAborted(read, 'cancelled');
    expect(session.deliver(read, sleep)).toEqual({ status: 'discarded', reason: 'cancelled' });
    expect(session.pendingReads()).toBe(0);
    expect(session.isConfirmed(health)).toBe(true);
  });

  it('refuses a handle it did not issue', () => {
    const one = createCoachSourceSession(guest);
    const two = createCoachSourceSession(guest);
    two.confirm({ source: health, library: guest });
    const foreign = two.startRead(health);
    expectError(() => one.deliver(foreign, sleep), 'unknown-read');
    expectError(() => one.deliver({ ...foreign }, sleep), 'unknown-read');
    expectError(() => one.cancel(foreign), 'unknown-read');
  });
});

describe('invalidation', () => {
  it('discards a late result that arrives after sign-out', () => {
    const session = createCoachSourceSession(alex);
    session.confirm({ source: health, library: alex });
    session.confirm({ source: vegaA, library: alex });
    const reads = [session.startRead(health), session.startRead(vegaA)];
    session.signOut();
    for (const read of reads) expectAborted(read, 'signed-out');
    expect(session.pendingReads()).toBe(0);
    expect(session.activeLibrary()).toEqual(guest);
    expect(session.bindings()).toEqual([]);
    expect(session.deliver(reads[0], sleep)).toEqual({ status: 'discarded', reason: 'signed-out' });
    expect(session.deliver(reads[1], sleep)).toEqual({ status: 'discarded', reason: 'signed-out' });
    expectError(() => session.startRead(health), 'not-confirmed');
  });

  it('refuses sign-out while the guest library is active', () => {
    expectError(() => createCoachSourceSession(guest).signOut(), 'not-signed-in');
  });

  it('drops the guest binding on sign-in so a guest read cannot reach the account library', () => {
    const session = createCoachSourceSession(guest);
    session.confirm({ source: health, library: guest });
    const guestRead = session.startRead(health);
    session.switchLibrary(alex);
    expectAborted(guestRead, 'library-changed');
    expect(session.isConfirmed(health)).toBe(false);
    expect(session.deliver(guestRead, sleep)).toEqual({ status: 'discarded', reason: 'library-changed' });
    // Even after the athlete confirms the same health store for the account, the guest read stays refused.
    session.confirm({ source: health, library: alex });
    expect(session.deliver(guestRead, sleep)).toEqual({ status: 'discarded', reason: 'library-changed' });
    const accountRead = session.startRead(health);
    expect(session.deliver(accountRead, sleep)).toMatchObject({ status: 'delivered', library: alex });
  });

  it('drops bindings when one account switches to another', () => {
    const session = createCoachSourceSession(alex);
    session.confirm({ source: vegaA, library: alex });
    const read = session.startRead(vegaA);
    expect(session.switchLibrary(sam)).toBe(true);
    expectAborted(read, 'library-changed');
    expect(session.bindings()).toEqual([]);
    expect(session.deliver(read, sleep)).toEqual({ status: 'discarded', reason: 'library-changed' });
  });

  it('keeps bindings when the same library is reported again, such as on a token refresh', () => {
    const session = createCoachSourceSession(alex);
    session.confirm({ source: health, library: alex });
    const read = session.startRead(health);
    expect(session.switchLibrary({ ...alex })).toBe(false);
    expect(read.signal.aborted).toBe(false);
    expect(session.deliver(read, sleep)).toMatchObject({ status: 'delivered' });
  });

  it('requires fresh confirmation after disconnect and keeps the old read refused', () => {
    const session = createCoachSourceSession(alex);
    const first = session.confirm({ source: health, library: alex });
    const oldRead = session.startRead(health);
    expect(session.disconnect(health)).toBe(true);
    expectAborted(oldRead, 'disconnected');
    expectError(() => session.startRead(health), 'not-confirmed');
    expect(session.disconnect(health)).toBe(false);
    const second = session.confirm({ source: health, library: alex });
    expect(second.generation).toBeGreaterThan(first.generation);
    expect(session.deliver(oldRead, sleep)).toEqual({ status: 'discarded', reason: 'disconnected' });
    const newRead = session.startRead(health);
    expect(newRead.generation).toBe(second.generation);
    expect(session.deliver(newRead, sleep)).toMatchObject({ status: 'delivered', library: alex });
  });

  it('keeps two Vega accounts as two separate sources', () => {
    const session = createCoachSourceSession(alex);
    session.confirm({ source: vegaA, library: alex });
    expect(session.isConfirmed(vegaB)).toBe(false);
    expectError(() => session.startRead(vegaB), 'not-confirmed');
    session.confirm({ source: vegaB, library: alex });
    expect(session.bindings().map(binding => binding.source)).toEqual([vegaA, vegaB]);
    const readA = session.startRead(vegaA);
    const readB = session.startRead(vegaB);
    session.disconnect(vegaA);
    expectAborted(readA, 'disconnected');
    expect(readB.signal.aborted).toBe(false);
    expect(session.isConfirmed(vegaB)).toBe(true);
    expect(session.deliver(readA, sleep)).toEqual({ status: 'discarded', reason: 'disconnected' });
    expect(session.deliver(readB, sleep)).toEqual({ status: 'delivered', library: alex, source: vegaB, value: sleep });
  });

  it('forgets the confirmation before abort listeners run', () => {
    const session = createCoachSourceSession(alex);
    session.confirm({ source: health, library: alex });
    const read = session.startRead(health);
    const seen: unknown[] = [];
    read.signal.addEventListener('abort', () => {
      seen.push(session.isConfirmed(health), session.activeLibrary(), session.deliver(read, sleep));
    }, { once: true });
    session.signOut();
    expect(seen).toEqual([false, guest, { status: 'discarded', reason: 'signed-out' }]);
  });

  it('keys account libraries unambiguously', () => {
    expectError(() => createCoachSourceSession({ kind: 'account', namespace: 'localhost:54321', accountId: 'a:b' }), 'invalid-library');
    const port: LibraryIdentity = { kind: 'account', namespace: 'localhost:54321', accountId: 'a' };
    const session = createCoachSourceSession(port);
    session.confirm({ source: health, library: port });
    const read = session.startRead(health);
    expect(session.switchLibrary({ kind: 'account', namespace: 'localhost', accountId: 'a' })).toBe(true);
    expect(session.bindings()).toEqual([]);
    expectAborted(read, 'library-changed');
    expect(session.deliver(read, sleep)).toEqual({ status: 'discarded', reason: 'library-changed' });
  });

  it('keeps a read refused after the same account signs out, back in and confirms again', () => {
    const session = createCoachSourceSession(alex);
    session.confirm({ source: health, library: alex });
    const oldRead = session.startRead(health);
    session.signOut();
    session.switchLibrary(alex);
    session.confirm({ source: health, library: alex });
    expect(session.deliver(oldRead, sleep)).toEqual({ status: 'discarded', reason: 'signed-out' });
    expect(session.deliver(session.startRead(health), sleep)).toMatchObject({ status: 'delivered', library: alex });
  });

  it('refuses a read from an earlier visit to the same library by its generation', () => {
    // Returning to the guest library makes the read's library current again, so only the
    // generation tells the old read from one started under the new confirmation.
    const session = createCoachSourceSession(guest);
    session.confirm({ source: health, library: guest });
    const oldRead = session.startRead(health);
    session.switchLibrary(alex);
    session.switchLibrary(guest);
    session.confirm({ source: health, library: guest });
    expect(session.deliver(oldRead, sleep)).toMatchObject({ status: 'discarded' });
    expect(session.deliver(session.startRead(health), sleep)).toMatchObject({ status: 'delivered', library: guest });
  });

  it('lets an abort listener confirm and read for the newly open library without reviving the old read', () => {
    const session = createCoachSourceSession(alex);
    session.confirm({ source: health, library: alex });
    const oldRead = session.startRead(health);
    let newRead: SourceRead | undefined;
    oldRead.signal.addEventListener('abort', () => {
      session.confirm({ source: health, library: sam });
      newRead = session.startRead(health);
    }, { once: true });
    session.switchLibrary(sam);
    expect(newRead?.signal.aborted).toBe(false);
    expect(session.deliver(oldRead, sleep)).toEqual({ status: 'discarded', reason: 'library-changed' });
    expect(session.deliver(newRead!, sleep)).toEqual({ status: 'delivered', library: sam, source: health, value: sleep });
  });

  it('aborts every pending read and refuses further use once closed', () => {
    const session = createCoachSourceSession(guest);
    session.confirm({ source: health, library: guest });
    const read = session.startRead(health);
    session.close();
    expectAborted(read, 'session-closed');
    expect(session.pendingReads()).toBe(0);
    expect(session.deliver(read, sleep)).toEqual({ status: 'discarded', reason: 'session-closed' });
    expectError(() => session.startRead(health), 'closed');
    expectError(() => session.confirm({ source: health, library: guest }), 'closed');
    expectError(() => session.switchLibrary(alex), 'closed');
    session.close();
  });
});

describe('read helper', () => {
  it('passes the read signal to the reader and delivers its result', async () => {
    const session = createCoachSourceSession(alex);
    session.confirm({ source: health, library: alex });
    let seen: AbortSignal | undefined;
    const outcome = await session.read(health, async signal => { seen = signal; return sleep; });
    expect(seen?.aborted).toBe(false);
    expect(outcome).toEqual({ status: 'delivered', library: alex, source: health, value: sleep });
    expect(session.pendingReads()).toBe(0);
  });

  it('returns a discarded outcome when the library changes while the reader is waiting', async () => {
    const session = createCoachSourceSession(alex);
    session.confirm({ source: health, library: alex });
    let finish!: (value: typeof sleep) => void;
    let seen!: AbortSignal;
    const pending = session.read(health, signal => { seen = signal; return new Promise(resolve => { finish = resolve; }); });
    session.signOut();
    expect(seen.aborted).toBe(true);
    finish(sleep);
    await expect(pending).resolves.toEqual({ status: 'discarded', reason: 'signed-out' });
  });

  it('treats a reader that rejects after being aborted as discarded', async () => {
    const session = createCoachSourceSession(alex);
    session.confirm({ source: vegaA, library: alex });
    const pending = session.read(vegaA, signal => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }));
    session.disconnect(vegaA);
    await expect(pending).resolves.toEqual({ status: 'discarded', reason: 'disconnected' });
  });

  it('releases the read and rethrows when a reader throws before returning a promise', async () => {
    const session = createCoachSourceSession(guest);
    session.confirm({ source: health, library: guest });
    const failure = new Error('Synthetic synchronous failure');
    const reader = (): Promise<typeof sleep> => { throw failure; };
    await expect(session.read(health, reader)).rejects.toBe(failure);
    expect(session.pendingReads()).toBe(0);
    expect(session.isConfirmed(health)).toBe(true);
  });

  it('returns a closed outcome when the session closes while the reader is waiting', async () => {
    const session = createCoachSourceSession(guest);
    session.confirm({ source: health, library: guest });
    let finish!: (value: typeof sleep) => void;
    const pending = session.read(health, () => new Promise(resolve => { finish = resolve; }));
    session.close();
    finish(sleep);
    await expect(pending).resolves.toEqual({ status: 'discarded', reason: 'session-closed' });
    expect(session.pendingReads()).toBe(0);
  });

  it('releases the read and rethrows when a current reader fails', async () => {
    const session = createCoachSourceSession(guest);
    session.confirm({ source: health, library: guest });
    let seen!: AbortSignal;
    const failure = new Error('Synthetic store failure');
    await expect(session.read(health, async signal => { seen = signal; throw failure; })).rejects.toBe(failure);
    expect(session.pendingReads()).toBe(0);
    expect(seen.aborted).toBe(true);
    expect(session.isConfirmed(health)).toBe(true);
  });

  it('refuses to start without a confirmation', async () => {
    const session = createCoachSourceSession(alex);
    let called = false;
    await expect(session.read(health, async () => { called = true; return sleep; }))
      .rejects.toMatchObject({ name: 'CoachSourceError', reason: 'not-confirmed' });
    expect(called).toBe(false);
  });
});
