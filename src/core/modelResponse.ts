/**
 * Checks a coach model's answer against the exact ModelInput it was given. The model is
 * injected as a function, so this module knows no provider, prompt or network.
 *
 * The model supplies the interpretation; code checks only structure and grounding:
 * - The answer must echo the caller's `requestId`, so an answer to another request is refused
 *   even when its references (E1, G1, ...) also exist in this one.
 * - An observation names an evidence reference and optionally one of its measurement names.
 *   Code copies the value and unit from the request; an answer that supplies its own value or
 *   unit, or any other unexpected field (such as a confidence), is refused. A planned record
 *   cannot be observed as done, and a gap cannot be observed at all.
 * - An inference or a provisional suggestion carries model text and must cite at least one
 *   evidence reference from this request. A gap statement must cite a gap reference.
 * - Every count and text length has a fixed limit, checked before any per-item work.
 *
 * Passing these checks does not make the text true, medically safe or complete: a valid
 * citation does not establish a valid inference. Model text is therefore returned only inside
 * `UnverifiedModelText`. Any failure, abstention, timeout or cancellation yields a fallback
 * with a fixed reason code. A cancelled result also drops the request evidence and gaps.
 */
import type { EvidenceItem, GapItem, Measurement, ModelInput } from './modelInput';

export const MODEL_RESPONSE_FORMAT = 'gymbro.model-response';
export const MODEL_RESPONSE_LIMITS = {
  statements: 24, refs: 16, text: 800, measurementName: 64, requestId: 128,
  responseJson: 64_000, timeoutMs: 120_000,
} as const;
const DEFAULT_TIMEOUT_MS = 30_000;
const ABSTAIN_REASONS = ['insufficient-evidence', 'out-of-scope'];

export type ResponseProblemCode =
  | 'malformed' | 'too-long' | 'too-many' | 'duplicate' | 'wrong-request' | 'unknown-reference'
  | 'missing-reference' | 'gap-as-evidence' | 'not-a-gap' | 'planned-as-observation' | 'unknown-measurement';
/** `statement` is the zero-based index of the offending statement, when one is to blame. */
export interface ResponseProblem { code: ResponseProblemCode; statement?: number }

/** Model-generated wording that passed shape checks only; its meaning is not verified. */
export interface UnverifiedModelText { author: 'model'; verified: false; text: string }

export type AcceptedStatement =
  | { kind: 'observation'; ref: string; measurement: Measurement | null }
  | { kind: 'inference'; refs: string[]; text: UnverifiedModelText }
  | { kind: 'suggestion'; provisional: true; refs: string[]; text: UnverifiedModelText }
  | { kind: 'gap'; ref: string };

export interface AcceptedCoachResponse {
  status: 'accepted';
  requestId: string;
  statements: AcceptedStatement[];
  /** Cited evidence and all coverage gaps, in request order. */
  sources: { evidence: EvidenceItem[]; gaps: GapItem[] };
}

export type FallbackReason = 'no-evidence' | 'model-error' | 'timed-out' | 'cancelled' | 'abstained' | 'rejected';
export interface CoachFallback {
  status: 'fallback';
  reason: FallbackReason;
  problem?: ResponseProblem;
  evidence: EvidenceItem[];
  gaps: GapItem[];
}
export type CoachResult = AcceptedCoachResponse | CoachFallback;

export interface CoachModelRequest { requestId: string; input: ModelInput }
/** Returns the parsed answer or its JSON text; must stop work when `signal` aborts. */
export type CoachModel = (request: CoachModelRequest, signal: AbortSignal) => Promise<unknown>;
export interface CoachRequestOptions { requestId: string; signal?: AbortSignal; timeoutMs?: number }

/**
 * Throws the TypeError `requestCoachResponse` throws for options it can never send, so a caller
 * can refuse them before doing earlier work such as reading a source.
 */
export function checkCoachRequestOptions({ requestId, timeoutMs = DEFAULT_TIMEOUT_MS }: CoachRequestOptions): void {
  if (!isText(requestId, MODEL_RESPONSE_LIMITS.requestId)) {
    throw new TypeError(`The request identifier must be text of 1 to ${MODEL_RESPONSE_LIMITS.requestId} characters.`);
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MODEL_RESPONSE_LIMITS.timeoutMs) {
    throw new TypeError(`The model timeout must be a whole number of milliseconds from 1 to ${MODEL_RESPONSE_LIMITS.timeoutMs}.`);
  }
}

export async function requestCoachResponse(
  input: ModelInput, model: CoachModel, { requestId, signal, timeoutMs = DEFAULT_TIMEOUT_MS }: CoachRequestOptions,
): Promise<CoachResult> {
  checkCoachRequestOptions({ requestId, timeoutMs });
  if (signal?.aborted) return fallback(input, 'cancelled');
  if (input.evidence.length === 0) return fallback(input, 'no-evidence');

  // ModelInput is bounded JSON. Separate copies keep adapter and caller changes
  // from altering the evidence used to validate a pending answer.
  const serialized = JSON.stringify(input);
  const snapshot = JSON.parse(serialized) as ModelInput;
  const modelInput = JSON.parse(serialized) as ModelInput;
  const outcome = await callModel(model, { requestId, input: modelInput }, signal, timeoutMs);
  if (signal?.aborted) return fallback(snapshot, 'cancelled');
  if ('failed' in outcome) return fallback(snapshot, outcome.failed);
  const result = checkModelResponse(snapshot, requestId, outcome.value);
  return signal?.aborted ? fallback(snapshot, 'cancelled') : result;
}

function callModel(model: CoachModel, request: CoachModelRequest, signal: AbortSignal | undefined, timeoutMs: number) {
  const own = new AbortController();
  return new Promise<{ value: unknown } | { failed: FallbackReason }>(resolve => {
    let done = false;
    const finish = (outcome: { value: unknown } | { failed: FallbackReason }) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if ('failed' in outcome) own.abort();
      resolve(outcome);
    };
    const onAbort = () => finish({ failed: 'cancelled' });
    const timer = setTimeout(() => finish({ failed: 'timed-out' }), timeoutMs);
    signal?.addEventListener('abort', onAbort, { once: true });
    // Starting inside a promise turns a synchronous throw into a model error too.
    Promise.resolve().then(() => done ? undefined : model(request, own.signal))
      .then(value => finish({ value }), () => finish({ failed: 'model-error' }));
  });
}

class Rejection { constructor(readonly problem: ResponseProblem) {} }
function fail(code: ResponseProblemCode, statement?: number): never {
  throw new Rejection(statement === undefined ? { code } : { code, statement });
}

export function checkModelResponse(input: ModelInput, requestId: string, raw: unknown): CoachResult {
  try {
    return accept(input, requestId, raw);
  } catch (error) {
    const problem = error instanceof Rejection ? error.problem : { code: 'malformed' as const };
    return fallback(input, 'rejected', problem);
  }
}

function accept(input: ModelInput, requestId: string, raw: unknown): CoachResult {
  if (typeof raw === 'string') {
    if (raw.length > MODEL_RESPONSE_LIMITS.responseJson) fail('too-long');
    try { raw = JSON.parse(raw); } catch { fail('malformed'); }
  }
  if (!isObject(raw) || raw.format !== MODEL_RESPONSE_FORMAT || raw.version !== 1) fail('malformed');
  if (raw.status === 'abstain') {
    onlyKeys(raw, ['format', 'version', 'requestId', 'status', 'reason']);
    if (!ABSTAIN_REASONS.includes(raw.reason as string)) fail('malformed');
    if (raw.requestId !== requestId) fail('wrong-request');
    return fallback(input, 'abstained');
  }
  if (raw.status !== 'answer') fail('malformed');
  onlyKeys(raw, ['format', 'version', 'requestId', 'status', 'statements']);
  if (raw.requestId !== requestId) fail('wrong-request');
  const list = raw.statements;
  if (!Array.isArray(list) || list.length === 0) fail('malformed');
  if (list.length > MODEL_RESPONSE_LIMITS.statements) fail('too-many');

  const evidenceByRef = new Map(input.evidence.map(item => [item.ref, item]));
  const gapRefs = new Set(input.gaps.map(gap => gap.ref));
  const cited = new Set<string>();
  const seen = new Set<string>();
  const evidenceRef = (ref: unknown, i: number) => {
    if (typeof ref !== 'string') fail('malformed', i);
    if (gapRefs.has(ref)) fail('gap-as-evidence', i);
    const item = evidenceByRef.get(ref);
    if (!item) fail('unknown-reference', i);
    cited.add(ref);
    return item;
  };
  const once = (key: string, i: number) => {
    if (seen.has(key)) fail('duplicate', i);
    seen.add(key);
  };

  const statements = Array.from({ length: list.length }, (_, i): AcceptedStatement => {
    const statement: unknown = list[i];
    if (!isObject(statement)) fail('malformed', i);
    if (statement.kind === 'observation') {
      onlyKeys(statement, ['kind', 'ref', 'measurement'], i);
      const item = evidenceRef(statement.ref, i);
      if (item.status === 'planned') fail('planned-as-observation', i);
      let measurement: Measurement | null = null;
      if (statement.measurement !== undefined) {
        if (!isText(statement.measurement, MODEL_RESPONSE_LIMITS.measurementName)) fail('malformed', i);
        const found = item.measurements.find(entry => entry.name === statement.measurement);
        if (!found) fail('unknown-measurement', i);
        measurement = { name: found.name, value: found.value, unit: found.unit };
      }
      once(JSON.stringify([item.ref, measurement?.name ?? null]), i);
      return { kind: 'observation', ref: item.ref, measurement };
    }
    if (statement.kind === 'inference' || statement.kind === 'suggestion') {
      onlyKeys(statement, ['kind', 'refs', 'text'], i);
      const { refs, text } = statement;
      if (!Array.isArray(refs)) fail('malformed', i);
      if (refs.length === 0) fail('missing-reference', i);
      if (refs.length > MODEL_RESPONSE_LIMITS.refs) fail('too-many', i);
      const checked = Array.from({ length: refs.length }, (_, index) => evidenceRef(refs[index], i).ref);
      if (new Set(checked).size !== checked.length) fail('duplicate', i);
      if (typeof text === 'string' && text.length > MODEL_RESPONSE_LIMITS.text) fail('too-long', i);
      if (!isText(text, MODEL_RESPONSE_LIMITS.text)) fail('malformed', i);
      const modelText: UnverifiedModelText = { author: 'model', verified: false, text };
      return statement.kind === 'inference' ? { kind: 'inference', refs: checked, text: modelText }
        : { kind: 'suggestion', provisional: true, refs: checked, text: modelText };
    }
    if (statement.kind === 'gap') {
      onlyKeys(statement, ['kind', 'ref'], i);
      const ref = statement.ref;
      if (typeof ref !== 'string') fail('malformed', i);
      if (evidenceByRef.has(ref)) fail('not-a-gap', i);
      if (!gapRefs.has(ref)) fail('unknown-reference', i);
      once(ref, i);
      return { kind: 'gap', ref };
    }
    return fail('malformed', i);
  });

  return {
    status: 'accepted', requestId, statements,
    sources: { evidence: input.evidence.filter(item => cited.has(item.ref)), gaps: input.gaps.slice() },
  };
}

function fallback(input: ModelInput, reason: FallbackReason, problem?: ResponseProblem): CoachFallback {
  const cancelled = reason === 'cancelled';
  return {
    status: 'fallback', reason, ...(problem && { problem }),
    evidence: cancelled ? [] : input.evidence.slice(),
    gaps: cancelled ? [] : input.gaps.slice(),
  };
}

function onlyKeys(value: Record<string, unknown>, allowed: readonly string[], statement?: number) {
  if (Object.keys(value).some(key => !allowed.includes(key))) fail('malformed', statement);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max && !hasUnsafeText(value);
}

// Same rule as modelInput: control characters other than tab and newline, and unpaired
// surrogates, are refused so displayed and serialized text stays well formed and bounded.
function hasUnsafeText(value: string) {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if ((code < 0x20 && code !== 0x09 && code !== 0x0a) || code === 0x7f) return true;
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) return true;
  }
  return false;
}
