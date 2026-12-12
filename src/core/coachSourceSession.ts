/**
 * Remembers, in memory only, which data sources the athlete has confirmed may feed the open
 * GymBro library, and keeps reads from those sources tied to that confirmation.
 *
 * - A source is this device's health store (Apple Health or Health Connect) or one external
 *   account, such as one Vega account. Two accounts at the same provider are two sources and
 *   are never merged.
 * - Signing in confirms nothing: the phone's health data may belong to someone else, so each
 *   source needs a confirmation that names it and the open library.
 * - Each confirmation gets a new generation number. A read records the generation and library
 *   it started under, and its result is delivered only while both are still current.
 * - Sign-out, a library change and disconnect forget the affected confirmations, abort the
 *   signals of their pending reads and make late results come back as typed discards.
 *   Reconnecting needs a fresh confirmation, which starts a new generation.
 *
 * Library keys match the app's library switch: `guest`, or `<service namespace>:<account id>`.
 * Nothing here is persisted; closing the session or reloading the app forgets everything.
 */

export type HealthStore = 'apple-health' | 'health-connect';
export type LibraryIdentity =
  | { readonly kind: 'guest' }
  | { readonly kind: 'account'; readonly namespace: string; readonly accountId: string };
export type CoachSource =
  | { readonly kind: 'device-health'; readonly store: HealthStore }
  | { readonly kind: 'external-account'; readonly provider: string; readonly accountId: string };

export interface SourceConfirmation { source: CoachSource; library: LibraryIdentity }
export interface SourceBinding {
  readonly source: CoachSource;
  readonly library: LibraryIdentity;
  readonly generation: number;
}
/** A handle for one read; pass `signal` to the reader and the result to `deliver`. */
export interface SourceRead extends SourceBinding { readonly signal: AbortSignal }

export type DiscardReason =
  | 'signed-out' | 'library-changed' | 'disconnected' | 'cancelled' | 'session-closed' | 'already-settled';
export type DeliveryOutcome<T> =
  | { status: 'delivered'; library: LibraryIdentity; source: CoachSource; value: T }
  | { status: 'discarded'; reason: DiscardReason };

export type CoachSourceErrorReason =
  | 'invalid-source' | 'invalid-library' | 'library-not-active' | 'already-confirmed'
  | 'not-confirmed' | 'not-signed-in' | 'unknown-read' | 'closed';

const MESSAGES: Record<CoachSourceErrorReason, string> = {
  'invalid-source': 'A coach source must be Apple Health, Health Connect, or one external account named by a lower-case provider and its account id.',
  'invalid-library': 'A GymBro library must be the guest library or a signed-in account named by its service and account id.',
  'library-not-active': 'This confirmation names a GymBro library that is not open. Ask the athlete again for the open library.',
  'already-confirmed': 'This source is already confirmed for the open library. Disconnect it before confirming it again.',
  'not-confirmed': 'Ask the athlete to confirm this source for the open GymBro library before reading from it.',
  'not-signed-in': 'No account is signed in; the guest library is already open.',
  'unknown-read': 'This read was not started by this coach source session.',
  closed: 'This coach source session is closed. Open a new session.',
};

export class CoachSourceError extends Error {
  readonly reason: CoachSourceErrorReason;
  constructor(reason: CoachSourceErrorReason) {
    super(MESSAGES[reason]);
    this.name = 'CoachSourceError';
    this.reason = reason;
  }
}

/** The abort reason of a read's signal. Named AbortError so ordinary abort checks recognize it. */
export class SourceReadAborted extends Error {
  readonly reason: Exclude<DiscardReason, 'already-settled'>;
  constructor(reason: Exclude<DiscardReason, 'already-settled'>) {
    super(`The source read was stopped (${reason}).`);
    this.name = 'AbortError';
    this.reason = reason;
  }
}

export interface CoachSourceSession {
  activeLibrary: () => LibraryIdentity;
  bindings: () => SourceBinding[];
  isConfirmed: (source: CoachSource) => boolean;
  pendingReads: () => number;
  /** Records the athlete's explicit choice; `library` must be the open library. */
  confirm: (confirmation: SourceConfirmation) => SourceBinding;
  startRead: (source: CoachSource) => SourceRead;
  deliver: <T>(read: SourceRead, value: T) => DeliveryOutcome<T>;
  /** Stops waiting for one read, for example after the reader failed; the confirmation stays. */
  cancel: (read: SourceRead) => void;
  /** Starts a read, runs `reader` with its signal and delivers the result; a current failure is rethrown. */
  read: <T>(source: CoachSource, reader: (signal: AbortSignal) => Promise<T>) => Promise<DeliveryOutcome<T>>;
  /** Returns false when `library` is already open, such as on a session token refresh. */
  switchLibrary: (library: LibraryIdentity) => boolean;
  /**
   * For an explicit sign-out only; throws `not-signed-in` while the guest library is open.
   * Auth listeners also report "no account" for a guest at startup, so follow the app's
   * library identity with `switchLibrary` (as AccountRoot.tsx does for its library key).
   */
  signOut: () => void;
  /** Returns false when the source was not confirmed. */
  disconnect: (source: CoachSource) => boolean;
  close: () => void;
}

const GUEST: LibraryIdentity = Object.freeze({ kind: 'guest' });
const PROVIDER = /^[a-z][a-z0-9-]{0,31}$/;
const ID_LENGTH = 256;

export function libraryKey(library: LibraryIdentity): string {
  const checked = checkLibrary(library);
  return checked.kind === 'guest' ? 'guest' : `${checked.namespace}:${checked.accountId}`;
}

export function createCoachSourceSession(initial: LibraryIdentity): CoachSourceSession {
  let active = checkLibrary(initial);
  let closed = false;
  let lastGeneration = 0;
  const bindings = new Map<string, SourceBinding>();
  const pending = new Map<SourceRead, AbortController>();
  const issued = new WeakSet<SourceRead>();
  const discarded = new WeakMap<SourceRead, Exclude<DiscardReason, 'already-settled'>>();

  const open = () => { if (closed) throw new CoachSourceError('closed'); };
  const known = (read: SourceRead) => { if (!issued.has(read)) throw new CoachSourceError('unknown-read'); };

  // State changes before any signal aborts, so an abort listener that calls back in sees it.
  function drop(reads: SourceRead[], reason: Exclude<DiscardReason, 'already-settled'>) {
    const controllers = reads.map(read => {
      const controller = pending.get(read)!;
      pending.delete(read);
      discarded.set(read, reason);
      return controller;
    });
    for (const controller of controllers) controller.abort(new SourceReadAborted(reason));
  }
  function replaceLibrary(next: LibraryIdentity, reason: 'signed-out' | 'library-changed') {
    active = next;
    bindings.clear();
    drop([...pending.keys()], reason);
  }

  function startRead(source: CoachSource): SourceRead {
    open();
    const binding = bindings.get(sourceKey(checkSource(source)));
    if (!binding) throw new CoachSourceError('not-confirmed');
    const controller = new AbortController();
    const read: SourceRead = Object.freeze({ ...binding, signal: controller.signal });
    issued.add(read);
    pending.set(read, controller);
    return read;
  }

  function deliver<T>(read: SourceRead, value: T): DeliveryOutcome<T> {
    known(read);
    const reason = discarded.get(read);
    if (reason) return { status: 'discarded', reason };
    if (!pending.has(read)) return { status: 'discarded', reason: 'already-settled' };
    // Invalidation already removes stale reads from `pending`; this keeps the guarantee if
    // that bookkeeping is ever wrong. A generation is unique, so it also fixes the library.
    const stale: Exclude<DiscardReason, 'already-settled'> | null = libraryKey(read.library) !== libraryKey(active)
      ? 'library-changed' : bindings.get(sourceKey(read.source))?.generation !== read.generation ? 'disconnected' : null;
    if (stale) {
      drop([read], stale);
      return { status: 'discarded', reason: stale };
    }
    pending.delete(read);
    return { status: 'delivered', library: read.library, source: read.source, value };
  }

  return {
    activeLibrary: () => active,
    bindings: () => [...bindings.values()],
    isConfirmed: source => bindings.has(sourceKey(checkSource(source))),
    pendingReads: () => pending.size,
    confirm: ({ source, library }) => {
      open();
      const checkedSource = checkSource(source);
      const checkedLibrary = checkLibrary(library);
      if (libraryKey(checkedLibrary) !== libraryKey(active)) throw new CoachSourceError('library-not-active');
      const key = sourceKey(checkedSource);
      if (bindings.has(key)) throw new CoachSourceError('already-confirmed');
      const binding: SourceBinding = Object.freeze({ source: checkedSource, library: active, generation: ++lastGeneration });
      bindings.set(key, binding);
      return binding;
    },
    startRead,
    deliver,
    cancel: read => {
      known(read);
      if (pending.has(read)) drop([read], 'cancelled');
    },
    read: async (source, reader) => {
      const ticket = startRead(source);
      let value;
      try {
        value = await reader(ticket.signal);
      } catch (error) {
        const reason = discarded.get(ticket);
        if (reason) return { status: 'discarded', reason };
        drop([ticket], 'cancelled');
        throw error;
      }
      return deliver(ticket, value);
    },
    switchLibrary: library => {
      open();
      const next = checkLibrary(library);
      if (libraryKey(next) === libraryKey(active)) return false;
      replaceLibrary(next, 'library-changed');
      return true;
    },
    signOut: () => {
      open();
      if (active.kind === 'guest') throw new CoachSourceError('not-signed-in');
      replaceLibrary(GUEST, 'signed-out');
    },
    disconnect: source => {
      open();
      const key = sourceKey(checkSource(source));
      if (!bindings.delete(key)) return false;
      drop([...pending.keys()].filter(read => sourceKey(read.source) === key), 'disconnected');
      return true;
    },
    close: () => {
      if (closed) return;
      closed = true;
      bindings.clear();
      drop([...pending.keys()], 'session-closed');
    },
  };
}

// Provider names contain no colon, so each key names exactly one source.
function sourceKey(source: CoachSource): string {
  return source.kind === 'device-health' ? `health:${source.store}` : `account:${source.provider}:${source.accountId}`;
}

function checkSource(value: unknown): CoachSource {
  if (isObject(value) && value.kind === 'device-health' && hasOnlyKeys(value, ['kind', 'store'])
    && (value.store === 'apple-health' || value.store === 'health-connect')) {
    return Object.freeze({ kind: 'device-health', store: value.store });
  }
  if (isObject(value) && value.kind === 'external-account' && hasOnlyKeys(value, ['kind', 'provider', 'accountId'])
    && typeof value.provider === 'string' && PROVIDER.test(value.provider) && isId(value.accountId)) {
    return Object.freeze({ kind: 'external-account', provider: value.provider, accountId: value.accountId });
  }
  throw new CoachSourceError('invalid-source');
}

// An account id never contains a colon, so `namespace:accountId` stays unambiguous even when
// the namespace is a host with a port.
function checkLibrary(value: unknown): LibraryIdentity {
  if (isObject(value) && value.kind === 'guest' && hasOnlyKeys(value, ['kind'])) return GUEST;
  if (isObject(value) && value.kind === 'account' && hasOnlyKeys(value, ['kind', 'namespace', 'accountId'])
    && isId(value.namespace) && isId(value.accountId) && !value.accountId.includes(':')) {
    return Object.freeze({ kind: 'account', namespace: value.namespace, accountId: value.accountId });
  }
  throw new CoachSourceError('invalid-library');
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]) {
  return Object.keys(value).every(key => allowed.includes(key));
}

// Identifiers are bounded, non-blank and free of control characters and surrounding spaces.
function isId(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > ID_LENGTH || value.trim() !== value) return false;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}
