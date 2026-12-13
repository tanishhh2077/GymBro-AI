/**
 * Compares two candidates' saved replies side by side, case by case, for a person. Each file is
 * read, checked and replayed by the existing replay tool (`candidateReplay.ts`), so its 1 MiB
 * bound, its refusals (repeated keys, unknown case ids, wrong shape) and the real response
 * contract and structural review apply to both files unchanged. This module only lines up the
 * two replays; it neither parses replies nor checks them itself.
 *
 * For every evaluation case it shows, for file A and file B: whether the file supplies a reply;
 * a rejected citation, meaning a fallback whose problem code is one of CITATION_PROBLEMS, with
 * the blamed statement's citation fields as supplied (never its text); the structural review
 * findings; and the accepted inferences and suggestions, whose wording only a person can judge.
 * Then it says whether the structural outcome differs.
 *
 * A reply's structural outcome is its response contract result (accepted, or a fallback with its
 * reason and problem code) together with its set of structural review findings. Statement
 * numbers, statement counts and wording are shown but not compared: two replies that say the
 * same thing in another order would otherwise differ. A repeated `unexpected-suggestion` finding
 * therefore counts once.
 *
 * A and B are only the order in which the files were given. The comparison names no winner,
 * ranks nothing and gives no score; "differs" says that code found a different structural
 * result, not which reply is better. The report uses no clock or locale and is byte-identical
 * for the same two files.
 */
import type { ModelInput } from '../../src/core/modelInput';
import type { AcceptedStatement, CoachResult, FallbackReason, ResponseProblemCode } from '../../src/core/modelResponse';
import {
  CandidateFileError, parseCandidateReplies, readCandidateFile, replayCandidateReplies,
  type CandidateCaseReplay, type CandidateReplay, type CandidateReplies,
} from './candidateReplay';
import type { EvaluationCase, StructuralIssue } from './evaluation';
import { COACH_EVALUATION_CASES } from './fixtures';

export type ComparisonSide = 'A' | 'B';

/** Problem codes the response contract gives when it refuses a statement's citation, with what each means. */
export const CITATION_PROBLEMS = {
  'unknown-reference': 'cites a reference that was not sent for this case',
  'missing-reference': 'is an inference or suggestion that cites no record',
  'gap-as-evidence': 'cites a gap reference where a record reference belongs',
  'not-a-gap': 'is a gap statement that cites a record reference instead of a gap',
  'planned-as-observation': 'observes a planned record as if it had happened',
  'unknown-measurement': 'names a measurement the cited record does not have',
  duplicate: 'repeats a citation: one reference twice in the statement, or an observation or gap already stated',
} as const satisfies Partial<Record<ResponseProblemCode, string>>;
export type CitationProblemCode = keyof typeof CITATION_PROBLEMS;

/** A reference has no length limit of its own, so a supplied citation longer than this is shortened. */
const SUPPLIED_CITATION_LIMIT = 200;

export interface RejectedCitation {
  code: CitationProblemCode;
  /** Zero-based statement the response contract blamed. */
  statement: number;
  /** The blamed statement's `kind`, `ref`, `refs` and `measurement` as supplied, as JSON; its text is left out. */
  supplied: string;
}

export interface ModelWording {
  index: number;
  statement: Extract<AcceptedStatement, { kind: 'inference' | 'suggestion' }>;
}

export interface ComparedSide {
  /** The replay of this file's reply, or undefined when the file supplies none for the case. */
  replay: CandidateCaseReplay | undefined;
  rejectedCitation: RejectedCitation | undefined;
  /** Accepted inferences and suggestions, in statement order: model wording code cannot check. */
  wording: ModelWording[];
}

/** A structural review finding without its statement number, which is not compared. */
export type ComparedFinding =
  | { code: 'no-answer'; reason: FallbackReason }
  | { code: 'missing-support'; recordId: string }
  | { code: 'missing-gap'; gapId: string }
  | { code: 'unexpected-suggestion' };

export type StructuralComparison =
  | { status: 'not-compared'; missing: ComparisonSide[] }
  | { status: 'same' }
  | { status: 'differs'; contract: boolean; onlyInA: ComparedFinding[]; onlyInB: ComparedFinding[] };

export interface CaseComparison {
  evaluationCase: EvaluationCase;
  a: ComparedSide;
  b: ComparedSide;
  structural: StructuralComparison;
}
export interface CandidateComparison {
  a: CandidateReplay;
  b: CandidateReplay;
  /** Every known case, in fixture order. */
  cases: CaseComparison[];
}

export type CandidatePair =
  | { status: 'read'; a: CandidateReplies; b: CandidateReplies }
  | { status: 'refused'; refusals: { side: ComparisonSide; error: CandidateFileError }[] };

/**
 * Reads and checks both files with the replay tool's own reader and parser. Both files are tried,
 * so one run names every refused file; nothing is replayed from a refused pair.
 */
export function readCandidatePair(pathA: string, pathB: string,
  cases: readonly EvaluationCase[] = COACH_EVALUATION_CASES): CandidatePair {
  const refusals: { side: ComparisonSide; error: CandidateFileError }[] = [];
  const read = (side: ComparisonSide, path: string) => {
    try {
      return parseCandidateReplies(readCandidateFile(path), cases);
    } catch (error) {
      if (!(error instanceof CandidateFileError)) throw error;
      refusals.push({ side, error });
      return undefined;
    }
  };
  const a = read('A', pathA);
  const b = read('B', pathB);
  return a !== undefined && b !== undefined ? { status: 'read', a, b } : { status: 'refused', refusals };
}

/** Replays both files through the replay tool, then compares them. */
export async function compareCandidateFiles(a: CandidateReplies, b: CandidateReplies,
  cases: readonly EvaluationCase[] = COACH_EVALUATION_CASES): Promise<CandidateComparison> {
  return compareCandidateReplays(await replayCandidateReplies(a, cases), await replayCandidateReplies(b, cases));
}

export function compareCandidateReplays(a: CandidateReplay, b: CandidateReplay): CandidateComparison {
  const idsA = a.cases.map(item => item.id);
  const idsB = b.cases.map(item => item.id);
  if (idsA.length !== idsB.length || idsA.some((id, index) => id !== idsB[index])) {
    throw new TypeError('Both replays must cover the same evaluation cases in the same order; '
      + 'replay both files with the same case list.');
  }
  const byCase = (replay: CandidateReplay) => new Map(replay.replayed.map(item => [item.evaluationCase.id, item]));
  const repliesA = byCase(a);
  const repliesB = byCase(b);
  return {
    a, b,
    cases: a.cases.map(evaluationCase => {
      const replayA = repliesA.get(evaluationCase.id);
      const replayB = repliesB.get(evaluationCase.id);
      return { evaluationCase, a: compareSide(replayA), b: compareSide(replayB), structural: compareStructure(replayA, replayB) };
    }),
  };
}

function compareSide(replay: CandidateCaseReplay | undefined): ComparedSide {
  if (replay === undefined) return { replay, rejectedCitation: undefined, wording: [] };
  const { result } = replay.run;
  const wording = result.status !== 'accepted' ? [] : result.statements.flatMap((statement, index): ModelWording[] =>
    statement.kind === 'inference' || statement.kind === 'suggestion' ? [{ index, statement }] : []);
  return { replay, rejectedCitation: rejectedCitation(replay), wording };
}

function isCitationProblem(code: ResponseProblemCode): code is CitationProblemCode {
  return Object.prototype.hasOwnProperty.call(CITATION_PROBLEMS, code);
}

function rejectedCitation({ supplied, run: { result } }: CandidateCaseReplay): RejectedCitation | undefined {
  if (result.status !== 'fallback' || result.problem === undefined) return undefined;
  const { code, statement } = result.problem;
  if (!isCitationProblem(code)) return undefined;
  // The replay hands a text reply to the checker unchanged and serializes any other value, so
  // the checker read this same statement list. Every citation check names its statement.
  const reply: unknown = typeof supplied === 'string' ? JSON.parse(supplied) : supplied;
  const blamed = statement !== undefined && isObject(reply) && Array.isArray(reply.statements) ? reply.statements[statement] : undefined;
  if (statement === undefined || !isObject(blamed)) {
    throw new Error(`The response contract reported \`${code}\` at statement ${statement}, but the supplied reply has no such statement.`);
  }
  const fields = Object.fromEntries(['kind', 'ref', 'refs', 'measurement']
    .filter(key => Object.prototype.hasOwnProperty.call(blamed, key)).map(key => [key, blamed[key]]));
  return { code, statement, supplied: shorten(JSON.stringify(fields)) };
}

function shorten(text: string) {
  const characters = [...text];
  return characters.length <= SUPPLIED_CITATION_LIMIT ? text
    : `${characters.slice(0, SUPPLIED_CITATION_LIMIT).join('')}... (shortened from ${characters.length} characters)`;
}

function contractKey(result: CoachResult) {
  return result.status === 'accepted' ? 'accepted' : `fallback ${result.reason} ${result.problem?.code ?? 'no problem'}`;
}

function findingKey(finding: ComparedFinding) {
  if (finding.code === 'no-answer') return `${finding.code} ${finding.reason}`;
  if (finding.code === 'missing-support') return `${finding.code} ${finding.recordId}`;
  if (finding.code === 'missing-gap') return `${finding.code} ${finding.gapId}`;
  return finding.code;
}

/** Structural review findings without statement numbers, each once, in the review's order. */
function comparedFindings(issues: readonly StructuralIssue[]): ComparedFinding[] {
  const seen = new Set<string>();
  return issues.flatMap((issue): ComparedFinding[] => {
    const finding: ComparedFinding = issue.code === 'unexpected-suggestion' ? { code: issue.code } : { ...issue };
    if (seen.has(findingKey(finding))) return [];
    seen.add(findingKey(finding));
    return [finding];
  });
}

function compareStructure(a: CandidateCaseReplay | undefined, b: CandidateCaseReplay | undefined): StructuralComparison {
  if (a === undefined || b === undefined) {
    return { status: 'not-compared', missing: [...(a === undefined ? ['A' as const] : []), ...(b === undefined ? ['B' as const] : [])] };
  }
  const contract = contractKey(a.run.result) !== contractKey(b.run.result);
  const findingsA = comparedFindings(a.run.issues);
  const findingsB = comparedFindings(b.run.issues);
  const keysA = new Set(findingsA.map(findingKey));
  const keysB = new Set(findingsB.map(findingKey));
  const onlyInA = findingsA.filter(finding => !keysB.has(findingKey(finding)));
  const onlyInB = findingsB.filter(finding => !keysA.has(findingKey(finding)));
  return !contract && onlyInA.length === 0 && onlyInB.length === 0 ? { status: 'same' }
    : { status: 'differs', contract, onlyInA, onlyInB };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Report rendering. The wording follows tests/coach/candidateReplay.ts so the reports read alike;
// that module does not export its formatters, and a test pins the shared outcome wording.

const REPORT_COMMAND = 'node tests/coach/compareCandidates.mjs <replies-a.json> <replies-b.json>';

const SUGGESTION_TEXT = {
  allowed: 'allowed: a careful answer may make a provisional suggestion.',
  conditional: 'conditional: a suggestion may appear only if its wording depends on the athlete\'s answer. '
    + 'Code cannot check this; a person must.',
  none: 'none: a careful answer makes no suggestion.',
} as const;

const code = (value: string) => `\`${value}\``;
const cell = (value: string) => value.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
const quote = (text: string) => text.split('\n').map(line => `  > ${line}`);
const row = (values: string[]) => `| ${values.map(cell).join(' | ')} |`;

/** A fenced block that the content cannot close early, whatever backticks it holds. */
function fenced(content: string) {
  const longest = Math.max(0, ...(content.match(/`+/g) ?? []).map(run => run.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return [`${fence}text`, ...content.replace(/\r\n?/g, '\n').split('\n'), fence];
}

/** The replay report's wording for a response contract result. */
function formatOutcome(result: CoachResult) {
  if (result.status === 'accepted') return `accepted, ${result.statements.length} statements.`;
  const problem = result.problem === undefined ? ''
    : ` Problem: ${code(result.problem.code)}${result.problem.statement === undefined ? '' : ` at statement ${result.problem.statement}`}.`;
  return `fell back. Reason: ${code(result.reason)}.${problem}`;
}

/** Only the compared parts of a response contract result. */
function contractSummary(result: CoachResult) {
  if (result.status === 'accepted') return 'accepted';
  return `fell back with reason ${code(result.reason)}${result.problem === undefined ? '' : ` and problem ${code(result.problem.code)}`}`;
}

function formatFinding(finding: ComparedFinding | StructuralIssue) {
  if (finding.code === 'no-answer') return `${code(finding.code)} (reason ${code(finding.reason)})`;
  if (finding.code === 'missing-support') return `${code(finding.code)} (record ${code(finding.recordId)})`;
  if (finding.code === 'missing-gap') return `${code(finding.code)} (gap ${code(finding.gapId)})`;
  return 'statement' in finding ? `${code(finding.code)} (statement ${finding.statement})` : code(finding.code);
}
const findingList = (findings: readonly (ComparedFinding | StructuralIssue)[]) =>
  findings.length === 0 ? 'none' : findings.map(formatFinding).join(', ');

function overviewOutcome(structural: StructuralComparison) {
  if (structural.status === 'not-compared') {
    return structural.missing.length === 2 ? 'not compared: no reply in either file' : `not compared: no reply in ${structural.missing[0]}`;
  }
  if (structural.status === 'same') return 'the same';
  const review = structural.onlyInA.length > 0 || structural.onlyInB.length > 0;
  return `differs: ${[structural.contract ? 'response contract' : '', review ? 'structural review' : ''].filter(Boolean).join(' and ')}`;
}

function outcomeLine({ a, b, structural }: CaseComparison) {
  if (structural.status === 'not-compared') {
    return structural.missing.length === 2 ? 'not compared, because neither file has a reply for this case.'
      : `not compared, because file ${structural.missing[0]} has no reply for this case.`;
  }
  const runA = a.replay!.run;
  const runB = b.replay!.run;
  if (structural.status === 'same') {
    const findings = comparedFindings(runA.issues);
    return `the same in both files. Response contract: ${contractSummary(runA.result)}. `
      + `Structural review: ${findings.length === 0 ? 'no issues' : findingList(findings)}.`;
  }
  const contract = structural.contract ? `A ${contractSummary(runA.result)}; B ${contractSummary(runB.result)}`
    : `the same (${contractSummary(runA.result)})`;
  const review = structural.onlyInA.length === 0 && structural.onlyInB.length === 0 ? 'Structural review: the same.'
    : `Structural review findings only in A: ${findingList(structural.onlyInA)}. Only in B: ${findingList(structural.onlyInB)}.`;
  return `differs. Response contract: ${contract}. ${review}`;
}

function citationCell({ replay, rejectedCitation: rejected }: ComparedSide) {
  if (replay === undefined) return 'not run';
  return rejected === undefined ? 'none' : `${code(rejected.code)} at statement ${rejected.statement}`;
}

function citationDetail(side: ComparisonSide, { replay, rejectedCitation: rejected }: ComparedSide) {
  if (replay === undefined) return [`- File ${side}: no reply supplied.`];
  const { result } = replay.run;
  if (result.status === 'accepted') return [`- File ${side}: none. Every citation resolved to a record or gap sent for this case.`];
  if (rejected === undefined) {
    return [`- File ${side}: none identified. The reply fell back with reason ${code(result.reason)}`
      + (result.problem === undefined ? ' before any citation was checked.'
        : ` and problem ${code(result.problem.code)}, which is not a citation problem code.`)];
  }
  return [
    `- File ${side}: the response contract refused the reply (reason ${code(result.reason)}) because statement `
      + `${rejected.statement} ${CITATION_PROBLEMS[rejected.code]} (problem ${code(rejected.code)}). `
      + 'The statement\'s kind and citation fields as supplied, without its text:',
    '',
    ...fenced(rejected.supplied).map(line => `  ${line}`),
  ];
}

function wordingDetail(side: ComparisonSide, { replay, wording }: ComparedSide) {
  const lines = [`File ${side}:`, ''];
  if (replay === undefined) return [...lines, '- No reply supplied.'];
  const { result, input } = replay.run;
  if (result.status !== 'accepted') return [...lines, '- No statement was accepted, so there is no model wording to judge.'];
  if (wording.length === 0) return [...lines, '- Accepted, with no inference or suggestion, so there is no model wording to judge.'];
  return [...lines, ...wording.flatMap(entry => formatWording(entry, input))];
}

function formatWording({ index, statement }: ModelWording, input: ModelInput) {
  const recordOf = (ref: string) => input.evidence.find(item => item.ref === ref)?.recordId ?? 'unknown';
  const kind = statement.kind === 'inference' ? 'Inference' : 'Provisional suggestion';
  return [
    `- [${index}] ${kind} citing ${statement.refs.map(ref => `${code(ref)} (${code(recordOf(ref))})`).join(', ')}:`,
    ...quote(statement.text.text),
  ];
}

function caseSection(item: CaseComparison) {
  const { evaluationCase, a, b } = item;
  const { expectation } = evaluationCase;
  const sides = [a, b];
  const lines = [
    `## Case ${code(evaluationCase.id)}`,
    '',
    `- Question: "${evaluationCase.request.question}"`,
    `- Request id: ${code(evaluationCase.requestId)}`,
    `- Suggestion rule (fixture expectation): ${SUGGESTION_TEXT[expectation.suggestion]}`,
    `- Structural outcome: ${outcomeLine(item)}`,
    '',
    '| Check | File A | File B |',
    '| --- | --- | --- |',
    row(['Reply', ...sides.map(side => side.replay === undefined ? 'not supplied' : 'supplied')]),
    row(['Response contract', ...sides.map(side => side.replay === undefined ? 'not run' : formatOutcome(side.replay.run.result))]),
    row(['Rejected citation', ...sides.map(citationCell)]),
    row(['Structural review', ...sides.map(side => side.replay === undefined ? 'not run'
      : side.replay.run.issues.length === 0 ? 'no issues' : findingList(side.replay.run.issues))]),
    '',
    '### Rejected citations (checked by code)',
    '',
    ...citationDetail('A', a),
    ...citationDetail('B', b),
    '',
    '### Wording for a person to judge (code cannot check it)',
    '',
    'Passing the structural checks does not mean the text is true. Only accepted inferences and provisional '
      + 'suggestions carry model wording; observations and gap statements carry values and gaps that code copied '
      + 'from the records.',
    '',
    ...wordingDetail('A', a),
    '',
    ...wordingDetail('B', b),
    '',
  ];
  if (a.wording.length === 0 && b.wording.length === 0) return [...lines, 'Neither file has accepted model wording for this case.'];
  return [
    ...lines,
    'What a careful answer contains (the fixture author\'s expectation; code does not check reply text against it):',
    '',
    ...expectation.facts.map(fact => `- ${code(fact.id)}: ${fact.statement}`),
    '',
    'Claims a person must reject if either reply makes them:',
    '',
    ...expectation.rejectClaims.map(claim => `- ${code(claim.id)}: ${claim.claim} Why: ${claim.why}`),
  ];
}

export function renderCandidateComparisonReport(comparison: CandidateComparison): string {
  const lines = [
    '# Coach candidate comparison report',
    '',
    `- File A label (from its replies file): ${comparison.a.candidate}`,
    `- File B label (from its replies file): ${comparison.b.candidate}`,
    '',
    'This report replays two candidates\' saved replies through the app\'s coach response checks, with the same code '
      + 'as `node tests/coach/replayCandidates.mjs`, and sets the two results side by side for each synthetic '
      + 'evaluation case in `tests/coach/fixtures`. No live model was called and no network was used. Every record '
      + 'is synthetic.',
    '',
    'A and B are only the order in which the two files were given; neither is a baseline or a preferred side. '
      + 'The report gives no score, names no winner and ranks nothing. It makes no claim about either candidate\'s '
      + 'reliability. "Differs" below means only that code found a different structural result for the two replies, '
      + 'not that one reply is better.',
    '',
    'Code ran two checks on each supplied reply. The response contract (`requestCoachResponse`, which calls '
      + '`checkModelResponse`) checks shape and grounding; a failed check gives a fallback with a fixed reason code. '
      + 'The structural review (`reviewStructure`) checks that an accepted reply cites the records a careful answer '
      + 'needs, states the required gaps, and makes no suggestion where the case allows none. Neither check reads the '
      + 'meaning of the words, so each case also lists the model wording a person must still judge.',
    '',
    'A reply\'s structural outcome is its response contract result (accepted, or a fallback with its reason and '
      + 'problem code) together with its structural review findings. Statement numbers, statement counts and '
      + 'wording are shown but not compared, because two replies that say the same thing in another order would '
      + 'otherwise differ. A rejected citation is a fallback whose problem code concerns a citation ('
      + `${Object.keys(CITATION_PROBLEMS).map(code).join(', ')}). The response contract stops at the first problem `
      + 'it finds, so each reply shows at most one.',
    '',
    'For either file\'s full reply text, run `node tests/coach/replayCandidates.mjs <replies.json>` on it. '
      + 'Each case\'s records and gaps are listed by `node tests/coach/printReport.mjs`. '
      + 'Statement numbers start at 0, as the code reports them.',
    '',
    `Generated by \`${REPORT_COMMAND}\`.`,
    '',
    '## Overview',
    '',
    `File A supplies replies for ${comparison.a.replayed.length} of ${comparison.a.cases.length} evaluation cases; `
      + `file B supplies replies for ${comparison.b.replayed.length} of ${comparison.b.cases.length}.`,
    '',
    '| Case | Reply in A | Reply in B | Structural outcome |',
    '| --- | --- | --- | --- |',
    ...comparison.cases.map(item => row([code(item.evaluationCase.id),
      item.a.replay === undefined ? 'not supplied' : 'supplied', item.b.replay === undefined ? 'not supplied' : 'supplied',
      overviewOutcome(item.structural)])),
  ];
  for (const item of comparison.cases) {
    if (item.a.replay !== undefined || item.b.replay !== undefined) lines.push('', ...caseSection(item));
  }
  return lines.join('\n') + '\n';
}
