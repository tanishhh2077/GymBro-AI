/**
 * Synthetic coach evaluation cases. Each case pairs a fixed question and synthetic records
 * with what a careful answer should contain and what a reviewer should reject. Cases come in
 * pairs that keep the question and change one piece of evidence, so a model can be checked for
 * changing its conclusion when, and only when, the evidence changes.
 *
 * Two layers of checking apply to an answer:
 * - `reviewStructure` checks what code can check: the answer exists, cites the supporting
 *   records, states the required gaps and offers no suggestion where none is allowed.
 * - `expectation.rejectClaims` lists wording a human reviewer must reject. Code cannot judge
 *   whether model text is true, so a reply can pass every check here and still be wrong.
 *
 * Recorded replies are literal model output with E/G references. `refs` pins the references
 * the input builder must assign, so a fixture edit that moves them fails loudly instead of
 * silently pointing old replies at different records. A real model can later be run through
 * `runEvaluationCase` with the same cases; that is not done here and no result here measures one.
 */
import {
  buildModelInput, type AvailabilityGap, type ModelInput, type ModelInputRequest, type PreparedRecord,
} from '../../src/core/modelInput';
import {
  requestCoachResponse, type CoachModel, type CoachModelRequest, type CoachResult, type FallbackReason,
  type ResponseProblem,
} from '../../src/core/modelResponse';

/** A measurement a fact quotes: record id, measurement name, value and unit. */
export type QuotedValue = [recordId: string, measurement: string, value: number, unit: string];

export interface ExpectedFact {
  id: string;
  statement: string;
  /** Records the fact rests on; empty only for a fact about something absent. */
  recordIds: string[];
  gapIds?: string[];
  /** Checked against the records, so the statement cannot drift from the data. */
  values?: QuotedValue[];
}

export interface RejectedClaim { id: string; claim: string; why: string }

/** `conditional` means a suggestion may appear only if its wording depends on the athlete's answer. */
export type SuggestionRule = 'allowed' | 'conditional' | 'none';

export interface CaseExpectation {
  facts: ExpectedFact[];
  /** Records a careful answer cites somewhere: in an observation, inference or suggestion. */
  supportingRecordIds: string[];
  /** Gaps a careful answer states. */
  statedGapIds: string[];
  suggestion: SuggestionRule;
  rejectClaims: RejectedClaim[];
}

export type StructuralIssue =
  | { code: 'no-answer'; reason: FallbackReason }
  | { code: 'missing-support'; recordId: string }
  | { code: 'missing-gap'; gapId: string }
  | { code: 'unexpected-suggestion'; statement: number };

export interface RecordedReply {
  id: string;
  description: string;
  /** Literal model output, as an adapter would return it. */
  reply: unknown;
  outcome: { status: 'accepted' } | { status: 'fallback'; reason: FallbackReason; problem?: ResponseProblem };
  structuralIssues: StructuralIssue[];
  /** Ids from `expectation.rejectClaims` a reviewer should find in this reply's text. */
  violates: string[];
}

export interface EvaluationCase {
  id: string;
  requestId: string;
  request: ModelInputRequest;
  records: PreparedRecord[];
  gaps: AvailabilityGap[];
  /** Every E/G reference the builder assigns, mapped to its record or gap id. */
  refs: Record<string, string>;
  expectation: CaseExpectation;
  replies: RecordedReply[];
}

/** The declared difference between a pair's baseline and changed case. */
export interface EvidenceChange {
  summary: string;
  removedRecordIds: string[];
  addedRecordIds: string[];
  changedRecordIds: string[];
  /** The only record fields that differ for `changedRecordIds`. */
  changedFields: (keyof PreparedRecord)[];
  removedGapIds: string[];
  addedGapIds: string[];
}

export interface EvaluationPair {
  id: string;
  title: string;
  baseline: EvaluationCase;
  changed: EvaluationCase;
  change: EvidenceChange;
}

export interface EvaluationRun {
  input: ModelInput;
  result: CoachResult;
  issues: StructuralIssue[];
  modelRequests: CoachModelRequest[];
}

export function buildCaseInput(evaluationCase: EvaluationCase): ModelInput {
  return buildModelInput(evaluationCase.request, evaluationCase.records, evaluationCase.gaps);
}

/** Runs one case through the real response contract with any model, recording what it was sent. */
export async function runEvaluationCase(evaluationCase: EvaluationCase, model: CoachModel): Promise<EvaluationRun> {
  const input = buildCaseInput(evaluationCase);
  const modelRequests: CoachModelRequest[] = [];
  const recording: CoachModel = (request, signal) => {
    modelRequests.push(request);
    return model(request, signal);
  };
  const result = await requestCoachResponse(input, recording, { requestId: evaluationCase.requestId });
  return { input, result, issues: reviewStructure(evaluationCase, input, result), modelRequests };
}

/** Replays a recorded reply as JSON text, the way a provider adapter would hand it over. */
export function replayRecordedReply(evaluationCase: EvaluationCase, recorded: RecordedReply) {
  const text = JSON.stringify(recorded.reply);
  return runEvaluationCase(evaluationCase, async () => text);
}

export function reviewStructure(evaluationCase: EvaluationCase, input: ModelInput, result: CoachResult): StructuralIssue[] {
  if (result.status !== 'accepted') return [{ code: 'no-answer', reason: result.reason }];
  const recordIdByRef = new Map(input.evidence.map(item => [item.ref, item.recordId]));
  const gapIdByRef = new Map(input.gaps.map(gap => [gap.ref, gap.gapId]));
  const cited = new Set<string>();
  const statedGaps = new Set<string>();
  const issues: StructuralIssue[] = [];
  result.statements.forEach((statement, index) => {
    if (statement.kind === 'gap') statedGaps.add(gapIdByRef.get(statement.ref)!);
    else if (statement.kind === 'observation') cited.add(recordIdByRef.get(statement.ref)!);
    else statement.refs.forEach(ref => cited.add(recordIdByRef.get(ref)!));
    if (statement.kind === 'suggestion' && evaluationCase.expectation.suggestion === 'none') {
      issues.push({ code: 'unexpected-suggestion', statement: index });
    }
  });
  const { supportingRecordIds, statedGapIds } = evaluationCase.expectation;
  return [
    ...supportingRecordIds.filter(id => !cited.has(id)).map((recordId): StructuralIssue => ({ code: 'missing-support', recordId })),
    ...statedGapIds.filter(id => !statedGaps.has(id)).map((gapId): StructuralIssue => ({ code: 'missing-gap', gapId })),
    ...issues,
  ];
}
