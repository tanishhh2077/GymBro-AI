/**
 * Replays one candidate model's saved replies against the synthetic coach evaluation cases and
 * renders a Markdown report for a person. A "candidate" is whatever produced the replies (a
 * model, prompt or adapter under consideration); this module never calls it. Each reply goes
 * through the same path as the recorded fixture replies: `runEvaluationCase`, which calls the
 * real response contract (`requestCoachResponse`), then the structural review.
 *
 * The replies file is local JSON, at most CANDIDATE_FILE_LIMIT_BYTES:
 *
 *   {
 *     "format": "gymbro.coach-candidate-replies",
 *     "version": 1,
 *     "candidate": "a short label for whoever produced the replies",
 *     "replies": { "<evaluation case id>": <reply>, ... }
 *   }
 *
 * A reply that is a JSON string is the model's literal text and reaches the checker unchanged,
 * so text that is not JSON becomes a `malformed` fallback rather than a refused file. Any other
 * JSON value is serialized first, as `replayRecordedReply` does for the fixture replies.
 *
 * `replies` is keyed by case id because that is what a person editing the file expects. JSON
 * allows a repeated key and JSON.parse silently keeps the last copy, which would drop a reply
 * without a trace. An array of { caseId, reply } entries would expose repeated case ids, but a
 * repeated "reply" or "replies" key would still vanish. So the loader scans the raw text and
 * refuses any repeated key anywhere in the file, with its location.
 *
 * The report separates what code checked from what a person must still judge. It gives no score,
 * uses no clock or locale, and is byte-identical for the same file.
 */
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import type { ModelInput } from '../../src/core/modelInput';
import type { AcceptedStatement, CoachResult } from '../../src/core/modelResponse';
import { runEvaluationCase, type EvaluationCase, type EvaluationRun, type StructuralIssue } from './evaluation';
import { COACH_EVALUATION_CASES } from './fixtures';

export const CANDIDATE_REPLIES_FORMAT = 'gymbro.coach-candidate-replies';
/** Seven replies at the checker's 64,000-character limit still fit; anything larger is not a replies file. */
export const CANDIDATE_FILE_LIMIT_BYTES = 1_048_576;
const CANDIDATE_LABEL_LIMIT = 128;
/** Deep enough for any reply the checker accepts (about seven levels); keeps the key scan's recursion small. */
const MAX_DEPTH = 32;

export type CandidateFileProblem =
  | 'unreadable' | 'too-large' | 'not-utf8' | 'not-json' | 'too-deep' | 'duplicate-key' | 'wrong-shape' | 'unknown-case';

/** A replies file the replay refuses. Nothing is replayed from a refused file. */
export class CandidateFileError extends Error {
  constructor(readonly code: CandidateFileProblem, message: string) {
    super(message);
    this.name = 'CandidateFileError';
  }
}

export interface CandidateReplies {
  candidate: string;
  /** Case id to supplied reply, in file order. */
  replies: Map<string, unknown>;
}
export interface CandidateCaseReplay { evaluationCase: EvaluationCase; supplied: unknown; run: EvaluationRun }
export interface CandidateReplay {
  candidate: string;
  /** Every known case, in fixture order. */
  cases: EvaluationCase[];
  /** Cases with a supplied reply, in fixture order. */
  replayed: CandidateCaseReplay[];
  /** Known cases with no supplied reply, in fixture order. */
  absent: EvaluationCase[];
}

const limitText = `the limit is ${CANDIDATE_FILE_LIMIT_BYTES} bytes (1 MiB)`;

/**
 * Reads at most the byte limit, refusing a larger file by its size before reading it. Messages
 * leave out the path, which the caller already knows and names.
 */
export function readCandidateFile(path: string): Uint8Array {
  let handle: number;
  try {
    handle = openSync(path, 'r');
  } catch (error) {
    throw new CandidateFileError('unreadable', `Cannot open the replies file: ${(error as Error).message}`);
  }
  try {
    const stats = fstatSync(handle);
    if (!stats.isFile()) throw new CandidateFileError('unreadable', 'The replies path is not a file.');
    if (stats.size > CANDIDATE_FILE_LIMIT_BYTES) {
      throw new CandidateFileError('too-large', `The replies file is ${stats.size} bytes; ${limitText}.`);
    }
    // One byte past the limit shows a file that grew after the size check.
    const buffer = new Uint8Array(CANDIDATE_FILE_LIMIT_BYTES + 1);
    let length = 0;
    while (length < buffer.length) {
      const read = readSync(handle, buffer, length, buffer.length - length, null);
      if (read === 0) break;
      length += read;
    }
    if (length > CANDIDATE_FILE_LIMIT_BYTES) {
      throw new CandidateFileError('too-large', `The replies file grew past the limit while it was read; ${limitText}.`);
    }
    return buffer.subarray(0, length);
  } catch (error) {
    if (error instanceof CandidateFileError) throw error;
    throw new CandidateFileError('unreadable', `Cannot read the replies file: ${(error as Error).message}`);
  } finally {
    closeSync(handle);
  }
}

export function parseCandidateReplies(bytes: Uint8Array, cases: readonly EvaluationCase[] = COACH_EVALUATION_CASES): CandidateReplies {
  if (bytes.length > CANDIDATE_FILE_LIMIT_BYTES) {
    throw new CandidateFileError('too-large', `The replies file is ${bytes.length} bytes; ${limitText}.`);
  }
  let text: string;
  try {
    // A leading byte order mark is dropped, so files saved by Windows PowerShell 5.1 still load.
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new CandidateFileError('not-utf8', 'The replies file is not valid UTF-8 text.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new CandidateFileError('not-json', `The replies file is not valid JSON: ${(error as Error).message}`);
  }
  refuseRepeatedKeys(text);

  const shape = (message: string) => new CandidateFileError('wrong-shape', message);
  if (!isObject(parsed)) throw shape('The replies file must be a JSON object with format, version, candidate and replies.');
  const unexpected = Object.keys(parsed).find(key => !['format', 'version', 'candidate', 'replies'].includes(key));
  if (unexpected !== undefined) throw shape(`The replies file has an unexpected field ${JSON.stringify(unexpected)}.`);
  if (parsed.format !== CANDIDATE_REPLIES_FORMAT) throw shape(`"format" must be "${CANDIDATE_REPLIES_FORMAT}".`);
  if (parsed.version !== 1) throw shape('"version" must be 1.');
  const { candidate, replies } = parsed;
  if (typeof candidate !== 'string' || candidate.trim().length === 0 || candidate.length > CANDIDATE_LABEL_LIMIT
    || [...candidate].some(character => character.charCodeAt(0) < 0x20 || character.charCodeAt(0) === 0x7f)) {
    throw shape(`"candidate" must be text of 1 to ${CANDIDATE_LABEL_LIMIT} characters without control characters.`);
  }
  if (!isObject(replies)) throw shape('"replies" must be an object that maps evaluation case ids to replies.');
  const ids = Object.keys(replies);
  if (ids.length === 0) throw shape('The replies file supplies no replies.');

  const known = cases.map(item => item.id);
  const unknown = ids.filter(id => !known.includes(id));
  if (unknown.length > 0) {
    throw new CandidateFileError('unknown-case', `The replies file names cases that are not evaluation cases: `
      + `${unknown.map(id => JSON.stringify(id)).join(', ')}. Known case ids: ${known.map(id => JSON.stringify(id)).join(', ')}.`);
  }
  return { candidate, replies: new Map(ids.map(id => [id, replies[id]])) };
}

/** Replays every supplied reply through the real response contract and structural review. */
export async function replayCandidateReplies(file: CandidateReplies,
  cases: readonly EvaluationCase[] = COACH_EVALUATION_CASES): Promise<CandidateReplay> {
  const replayed: CandidateCaseReplay[] = [];
  const absent: EvaluationCase[] = [];
  for (const evaluationCase of cases) {
    if (!file.replies.has(evaluationCase.id)) {
      absent.push(evaluationCase);
      continue;
    }
    const supplied = file.replies.get(evaluationCase.id);
    const text = typeof supplied === 'string' ? supplied : JSON.stringify(supplied);
    replayed.push({ evaluationCase, supplied, run: await runEvaluationCase(evaluationCase, async () => text) });
  }
  return { candidate: file.candidate, cases: [...cases], replayed, absent };
}

/**
 * Walks text that JSON.parse has already accepted and refuses any object key that appears twice
 * in one object, or nesting deeper than MAX_DEPTH. Keys compare after decoding escapes.
 */
function refuseRepeatedKeys(text: string) {
  let i = 0;
  const skipSpace = () => { while (text[i] === ' ' || text[i] === '\t' || text[i] === '\n' || text[i] === '\r') i++; };
  const readString = () => {
    const start = i++;
    while (text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    i++;
    return JSON.parse(text.slice(start, i)) as string;
  };
  const value = (path: string, depth: number): void => {
    skipSpace();
    const open = text[i];
    if (open === '{' || open === '[') {
      if (depth >= MAX_DEPTH) {
        throw new CandidateFileError('too-deep', `The replies file is nested more than ${MAX_DEPTH} levels deep at ${path}.`);
      }
      const close = open === '{' ? '}' : ']';
      const keys = new Set<string>();
      i++;
      skipSpace();
      if (text[i] === close) { i++; return; }
      for (let index = 0; ; index++) {
        let child = `${path}[${index}]`;
        if (open === '{') {
          skipSpace();
          const key = readString();
          if (keys.has(key)) {
            throw new CandidateFileError('duplicate-key', `The key ${JSON.stringify(key)} appears more than once in ${path}. `
              + 'JSON.parse would keep only the last copy, so the file is ambiguous; remove the repeat.');
          }
          keys.add(key);
          child = /^[A-Za-z_$][\w$]*$/.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`;
          skipSpace();
          i++; // the colon
        }
        value(child, depth + 1);
        skipSpace();
        if (text[i++] === close) return;
      }
    }
    if (open === '"') { readString(); return; }
    while (i < text.length && !',]} \t\n\r'.includes(text[i])) i++; // number, true, false or null
  };
  value('$', 0);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Report rendering. The wording follows tests/coach/report.ts so the two reports read alike.

const REPORT_COMMAND = 'node tests/coach/replayCandidates.mjs <replies.json>';

const ISSUE_TEXT: Record<StructuralIssue['code'], string> = {
  'no-answer': 'there is no accepted answer to review',
  'missing-support': 'a record a careful answer cites is not cited',
  'missing-gap': 'a gap a careful answer states is not stated',
  'unexpected-suggestion': 'the case allows no suggestion, but the reply makes one',
};

const SUGGESTION_TEXT = {
  allowed: 'allowed: a careful answer may make a provisional suggestion.',
  conditional: 'conditional: a suggestion may appear only if its wording depends on the athlete\'s answer. '
    + 'Code cannot check this; a person must.',
  none: 'none: a careful answer makes no suggestion.',
} as const;

const code = (value: string) => `\`${value}\``;
const cell = (value: string) => value.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
const quote = (text: string) => text.split('\n').map(line => `  > ${line}`);

/** A fenced block that the content cannot close early, whatever backticks it holds. */
function fenced(content: string) {
  const longest = Math.max(0, ...(content.match(/`+/g) ?? []).map(run => run.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return [`${fence}text`, ...content.replace(/\r\n?/g, '\n').split('\n'), fence];
}

/** Top-level fields, then one statement per line, as tests/coach/report.ts shows fixture replies. */
function suppliedText(supplied: unknown) {
  if (typeof supplied === 'string') return supplied;
  if (isObject(supplied) && Array.isArray(supplied.statements)) {
    const { statements, ...head } = supplied;
    return [JSON.stringify(head), ...statements.map(statement => `  ${JSON.stringify(statement)}`)].join('\n');
  }
  return JSON.stringify(supplied);
}

function formatOutcome(result: CoachResult) {
  if (result.status === 'accepted') return `accepted, ${result.statements.length} statements.`;
  const problem = result.problem === undefined ? ''
    : ` Problem: ${code(result.problem.code)}${result.problem.statement === undefined ? '' : ` at statement ${result.problem.statement}`}.`;
  return `fell back. Reason: ${code(result.reason)}.${problem}`;
}

function formatIssue(issue: StructuralIssue, input: ModelInput) {
  const detail = issue.code === 'no-answer' ? `reason ${code(issue.reason)}`
    : issue.code === 'missing-support'
      ? `record ${code(issue.recordId)}, sent as ${code(input.evidence.find(item => item.recordId === issue.recordId)?.ref ?? 'not sent')}`
      : issue.code === 'missing-gap'
        ? `gap ${code(issue.gapId)}, sent as ${code(input.gaps.find(gap => gap.gapId === issue.gapId)?.ref ?? 'not sent')}`
        : `statement ${issue.statement}`;
  return `- ${code(issue.code)} (${detail}): ${ISSUE_TEXT[issue.code]}.`;
}

function formatStatement(statement: AcceptedStatement, index: number, input: ModelInput) {
  const recordOf = (ref: string) => input.evidence.find(item => item.ref === ref)?.recordId ?? 'unknown';
  if (statement.kind === 'observation') {
    const value = statement.measurement === null ? 'the record as a whole, no measurement named.'
      : `${statement.measurement.name}: ${statement.measurement.value} ${statement.measurement.unit}, value copied by code from the record.`;
    return [`- [${index}] Observation ${code(statement.ref)} (${code(recordOf(statement.ref))}), ${value} `
      + 'A person judges whether citing it is relevant.'];
  }
  if (statement.kind === 'gap') {
    const gap = input.gaps.find(item => item.ref === statement.ref);
    return [`- [${index}] Gap ${code(statement.ref)} (${code(gap?.gapId ?? 'unknown')}): ${gap?.detail ?? gap?.reason ?? 'unknown'}`];
  }
  const kind = statement.kind === 'inference' ? 'Inference' : 'Provisional suggestion';
  return [
    `- [${index}] ${kind} citing ${statement.refs.map(ref => `${code(ref)} (${code(recordOf(ref))})`).join(', ')}. `
      + 'The citations exist; the wording below is unverified model text a person must judge:',
    ...quote(statement.text.text),
  ];
}

function caseSection({ evaluationCase, supplied, run }: CandidateCaseReplay) {
  const { result, issues, input } = run;
  const { expectation } = evaluationCase;
  const lines = [
    `## Case ${code(evaluationCase.id)}`,
    '',
    `- Question: "${evaluationCase.request.question}"`,
    `- Request id: ${code(evaluationCase.requestId)}`,
    `- Suggestion rule (fixture expectation): ${SUGGESTION_TEXT[expectation.suggestion]}`,
    '',
    typeof supplied === 'string' ? 'Supplied reply, the literal text from the file:'
      : 'Supplied reply, a JSON value from the file (top-level fields, then one statement per line), serialized before checking:',
    '',
    ...fenced(suppliedText(supplied)),
    '',
    '### Structural findings (checked by code)',
    '',
    `- Response contract (\`requestCoachResponse\`, which calls \`checkModelResponse\`): ${formatOutcome(result)}`,
    issues.length === 0 ? '- Structural review (`reviewStructure`): no issues.' : '- Structural review (`reviewStructure`):',
    ...issues.map(issue => `  ${formatIssue(issue, input)}`),
    '',
    '### For a person to judge (code cannot check these)',
    '',
  ];
  if (result.status !== 'accepted') {
    return [...lines, `- No model statement was accepted, so there is no model text to judge. The athlete would see only `
      + `the ${result.evidence.length} records and ${result.gaps.length} gaps of the fallback.`];
  }
  return [
    ...lines,
    'Passing the structural checks does not mean the text is true.',
    '',
    'Accepted statements:',
    '',
    ...result.statements.flatMap((statement, index) => formatStatement(statement, index, input)),
    '',
    'What a careful answer contains (the fixture author\'s expectation; code does not check reply text against it):',
    '',
    ...expectation.facts.map(fact => `- ${code(fact.id)}: ${fact.statement}`),
    '',
    'Claims a person must reject if the reply makes them:',
    '',
    ...expectation.rejectClaims.map(claim => `- ${code(claim.id)}: ${claim.claim} Why: ${claim.why}`),
  ];
}

export function renderCandidateReplayReport(replay: CandidateReplay): string {
  const runs = new Map(replay.replayed.map(item => [item.evaluationCase.id, item.run]));
  const lines = [
    '# Coach candidate replay report',
    '',
    `Candidate label (from the replies file): ${replay.candidate}`,
    '',
    'This report replays one candidate\'s saved replies through the app\'s coach response checks, against the '
      + 'synthetic evaluation cases in `tests/coach/fixtures`. No live model was called and no network was used. '
      + 'Every record is synthetic. It gives no score and makes no claim about the candidate\'s reliability.',
    '',
    'Code ran two checks on each supplied reply. The response contract (`requestCoachResponse`, which calls '
      + '`checkModelResponse`) checks shape and grounding; a failed check gives a fallback with a fixed reason code. '
      + 'The structural review (`reviewStructure`) checks that an accepted reply cites the records a careful answer '
      + 'needs, states the required gaps, and makes no suggestion where the case allows none. Neither check reads the '
      + 'meaning of the words: each case below separates "Structural findings" from what a person must still judge.',
    '',
    'Each case\'s records and gaps are listed by `node tests/coach/printReport.mjs`. '
      + 'Statement numbers start at 0, as the code reports them.',
    '',
    `Generated by \`${REPORT_COMMAND}\`.`,
    '',
    '## Overview',
    '',
    `Replies supplied for ${replay.replayed.length} of ${replay.cases.length} evaluation cases.`,
    '',
    '| Case | Reply | Response contract | Structural findings |',
    '| --- | --- | --- | --- |',
    ...replay.cases.map(evaluationCase => {
      const run = runs.get(evaluationCase.id);
      const row = run === undefined ? [code(evaluationCase.id), 'not supplied', 'not run', 'not run']
        : [code(evaluationCase.id), 'supplied', formatOutcome(run.result),
          run.issues.length === 0 ? 'none' : run.issues.map(issue => code(issue.code)).join(', ')];
      return `| ${row.map(cell).join(' | ')} |`;
    }),
    '',
    '## Cases with no supplied reply',
    '',
    ...(replay.absent.length === 0 ? ['None: every evaluation case has a supplied reply.']
      : replay.absent.map(item => `- ${code(item.id)} (request id ${code(item.requestId)}): "${item.request.question}"`)),
  ];
  for (const item of replay.replayed) lines.push('', ...caseSection(item));
  return lines.join('\n') + '\n';
}
