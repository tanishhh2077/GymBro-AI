import { useEffect, useState } from 'react';
import { COACH_DEMO_SCENARIOS, buildCoachDemoInput, runCoachDemo, type CoachDemoScenario } from '@/core/coachCheckInDemo';
import type { EvidenceDomain, EvidenceItem, EvidenceTime, GapItem, GapReason, ModelInput } from '@/core/modelInput';
import type { AcceptedCoachResponse, CoachFallback, CoachResult, FallbackReason, ResponseProblemCode } from '@/core/modelResponse';
import { LiveStatus } from './LiveStatus';

type DemoRun = (scenario: CoachDemoScenario, signal?: AbortSignal) => Promise<{ input: ModelInput; result: CoachResult }>;

const domainNames: Record<EvidenceDomain, string> = {
  exercise: 'Training', nutrition: 'Nutrition', sleep: 'Sleep', activity: 'Activity',
  heart: 'Heart', body: 'Body', wellbeing: 'Check-in',
};
const gapReasons: Record<GapReason, string> = {
  'not-recorded': 'Nothing was recorded', 'permission-denied': 'Permission was not given',
  'not-connected': 'Not connected', partial: 'Only partly recorded', stale: 'Out of date', unavailable: 'Unavailable',
};
const problemSentences: Record<ResponseProblemCode, string> = {
  'unknown-reference': 'The answer cited a record GymBro never sent.',
  'missing-reference': 'A statement in the answer cited no record.',
  'gap-as-evidence': 'The answer used a missing-data note as if it were a record.',
  'not-a-gap': 'The answer described a sent record as missing data.',
  'planned-as-observation': 'The answer treated a planned session as already done.',
  'unknown-measurement': 'The answer cited a measurement that its record does not have.',
  'wrong-request': 'The answer belonged to a different request.',
  duplicate: 'The answer repeated a statement or a citation.',
  'too-long': 'The answer was longer than GymBro accepts.',
  'too-many': 'The answer had more statements or citations than GymBro accepts.',
  malformed: 'The answer was not in the format GymBro expects.',
};
const fallbackSentences: Record<Exclude<FallbackReason, 'rejected'>, string> = {
  'no-evidence': 'GymBro had no records to send, so it did not ask the model.',
  'model-error': 'The model failed to answer.',
  'timed-out': 'The model took too long to answer.',
  cancelled: 'The request was cancelled.',
  abstained: 'The model declined to interpret these records.',
};

const dayFormat: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' };
const timeFormat: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
/** No-break spaces keep a time such as "6:00 AM" on one line; Larger text otherwise wrapped "AM" away from "6:00". */
const clockTime = (at: Date | number | string, timeZone: string) =>
  new Date(at).toLocaleTimeString(undefined, { ...timeFormat, timeZone }).replace(/ /g, '\u00a0');
/** The zone label stays on the line of the time or date it qualifies, for the same reason. */
const UTC_LABEL = '\u00a0UTC';

/**
 * Times show in the event's own zone when it is known, and in labelled UTC when it is not, so
 * the phone's zone never moves them; a diary day shows its date only.
 */
function formatTime(time: EvidenceTime) {
  if (time.precision === 'day') {
    const [year, month, day] = time.date.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(undefined, { ...dayFormat, timeZone: 'UTC' });
  }
  const timeZone = time.timeZone ?? 'UTC';
  const label = time.timeZone === null ? UTC_LABEL : '';
  const at = new Date(time.precision === 'instant' ? time.at : time.start);
  const start = `${at.toLocaleDateString(undefined, { ...dayFormat, timeZone })}, ${clockTime(at, timeZone)}`;
  if (time.precision === 'instant') return `${start}${label}`;
  return `${start}–${clockTime(time.end, timeZone)}${label}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const utcDay = (at: number) => new Date(at).toLocaleDateString(undefined, { ...dayFormat, timeZone: 'UTC' });
const utcTime = (at: number) => clockTime(at, 'UTC');
const utcMoment = (at: number) => `${utcDay(at)}, ${utcTime(at)}`;
/** Both times, with the end's day only when it differs from the start's. */
const utcClockSpan = (start: number, end: number, joiner: string) =>
  `${utcMoment(start)} ${joiner} ${utcDay(end) === utcDay(start) ? utcTime(end) : utcMoment(end)}${UTC_LABEL}`;

/** Gaps carry no source time zone, so their bounds show in labelled UTC, never the phone's zone. */
function formatSpan(startIso: string, endIso: string) {
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  // A point has no length, so it shows as one time; the whole-day rule below would end it a day before it starts.
  if (start === end) return `${utcMoment(start)}${UTC_LABEL}`;
  if (start % DAY_MS === 0 && end % DAY_MS === 0) {
    // Whole UTC days. Gap ends are exclusive, so a span that ends at midnight belongs to the day before.
    const first = utcDay(start);
    const last = utcDay(end - DAY_MS);
    return `${first === last ? first : `${first} to ${last}`}${UTC_LABEL}`;
  }
  // "Until" keeps the exclusive end readable when times are shown.
  return utcClockSpan(start, end, 'until');
}

/**
 * Left-out records run from the earliest start to the latest end. An instant can sit on either
 * bound, so the end is not exclusive and whole days are never assumed.
 */
function formatOmittedSpan(startIso: string, endIso: string) {
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  return start === end ? `${utcMoment(start)}${UTC_LABEL}` : utcClockSpan(start, end, 'to');
}

const sourceName = (source: { origin: string | null; relay: string | null }) =>
  `${source.origin ?? 'Unknown origin'}${source.relay ? ` via ${source.relay}` : ''}`;
/** The value and its unit ("14 h", "7 of 10") share no-break spaces so a narrow line cannot strand the unit. */
const measurementText = ({ name, value, unit }: { name: string; value: number; unit: string }) =>
  `${name.charAt(0).toUpperCase()}${name.slice(1)} ${`${value} ${unit}`.replace(/ /g, '\u00a0')}`;
/**
 * A record's note is part of the record GymBro sent, not model text. It sits under the values
 * because it often says why one is missing, such as a meal interval that could not be measured.
 */
const RecordNote = ({ item }: { item: EvidenceItem }) => item.note === null ? null
  : <p className="text-slate-300">{item.note}</p>;

/**
 * Every list on this screen names its role: the style reset hides list markers, and WebKit, which
 * runs the iOS app, then announces a marker-less list to VoiceOver as a plain group without a count.
 */
function EvidenceList({ items }: { items: EvidenceItem[] }) {
  return <ul role="list" className="divide-y divide-white/10">
    {items.map(item => <li key={item.ref} className="break-words py-2 text-sm">
      <p className="font-semibold text-white">{item.label}{item.status === 'planned' && <span className="font-normal text-slate-400"> · planned</span>}</p>
      <p className="text-slate-400">{domainNames[item.domain]} · {formatTime(item.time)}</p>
      {item.measurements.length > 0 && <p className="text-slate-300">{item.measurements.map(measurementText).join(' · ')}</p>}
      <RecordNote item={item} />
      <p className="text-slate-400">{sourceName(item.source)}</p>
      {item.partlyOutsideRange && <p className="text-slate-400">Extends past the period checked.</p>}
    </li>)}
  </ul>;
}

function CitedRecords({ refs, evidence }: { refs: string[]; evidence: EvidenceItem[] }) {
  const items = refs.flatMap(ref => evidence.filter(item => item.ref === ref));
  return <details className="mt-1 text-sm">
    <summary className="flex min-h-11 cursor-pointer items-center text-accent">Records cited ({items.length})</summary>
    <EvidenceList items={items} />
  </details>;
}

function Gaps({ gaps, mentioned }: { gaps: GapItem[]; mentioned?: Set<string> }) {
  return <section aria-labelledby="coach-gaps-title" className="home-section">
    <div className="section-title"><h2 id="coach-gaps-title">Missing data</h2></div>
    {gaps.length === 0 ? <p className="text-sm text-slate-400">GymBro reported no gaps for this period.</p>
      : <ul role="list" className="divide-y divide-white/10">
        {gaps.map(gap => <li key={gap.ref} className="break-words py-2 text-sm">
          <p className="font-semibold text-white">{domainNames[gap.domain]}: {gapReasons[gap.reason]}</p>
          <p className="text-slate-400">{formatSpan(gap.start, gap.end)}</p>
          <p className="text-slate-400">{sourceName(gap.source)}</p>
          {gap.detail && <p className="text-slate-300">{gap.detail}</p>}
          {mentioned?.has(gap.ref) && <p className="text-slate-400">Mentioned in the interpretation.</p>}
        </li>)}
      </ul>}
  </section>;
}

const recordCount = (count: number) => `${count} ${count === 1 ? 'record' : 'records'}`;

/**
 * Records that existed in the period but did not fit under the request's evidence cap. They are
 * not missing data: GymBro holds them, the model never saw them, so they stay out of the gap list.
 */
function OmittedRecords({ selection }: { selection: ModelInput['selection'] }) {
  if (!selection.truncated) return null;
  const left = selection.omitted.reduce((total, entry) => total + entry.count, 0);
  return <section aria-labelledby="coach-omitted-title" className="home-section">
    <div className="section-title"><h2 id="coach-omitted-title">Records not sent</h2></div>
    <p className="text-sm text-slate-400">
      GymBro sends at most {selection.maxEvidence} records in one request. This period had {selection.inRange}, so the model did not see these {left}.
    </p>
    <ul role="list" className="divide-y divide-white/10">
      {selection.omitted.map(entry => <li key={entry.domain} className="break-words py-2 text-sm">
        <p className="font-semibold text-white">{domainNames[entry.domain]}: {recordCount(entry.count)}</p>
        <p className="text-slate-400">{formatOmittedSpan(entry.start, entry.end)}</p>
      </li>)}
    </ul>
  </section>;
}

function Interpretation({ result, selection }: { result: AcceptedCoachResponse; selection: ModelInput['selection'] }) {
  const evidence = result.sources.evidence;
  const observations = result.statements.flatMap(statement => statement.kind === 'observation' ? [statement] : []);
  const inferences = result.statements.flatMap(statement => statement.kind === 'inference' ? [statement] : []);
  const suggestions = result.statements.flatMap(statement => statement.kind === 'suggestion' ? [statement] : []);
  const mentioned = new Set(result.statements.flatMap(statement => statement.kind === 'gap' ? [statement.ref] : []));
  return <>
    <section aria-labelledby="coach-answer-title" className="home-section space-y-4">
      <div>
        <h2 id="coach-answer-title" className="text-lg font-semibold text-white">The model's interpretation</h2>
        <p className="text-sm text-slate-400">Written by AI · not checked for accuracy</p>
      </div>
      {observations.length > 0 && <div>
        <h3 className="font-semibold text-white">What the records show</h3>
        <p className="text-sm text-slate-400">The model chose these values; GymBro copied them from the records it sent.</p>
        <ul role="list" className="divide-y divide-white/10">
          {/* One row per record, in the request's time order, with every value the model pointed to. */}
          {evidence.filter(item => observations.some(observation => observation.ref === item.ref)).map(item => {
            const values = observations.filter(observation => observation.ref === item.ref)
              .flatMap(observation => observation.measurement ? [observation.measurement] : []);
            return <li key={item.ref} className="break-words py-2 text-sm">
              <p className="text-slate-300">{item.label} · {formatTime(item.time)}</p>
              {values.map(value => <p key={value.name} className="figure text-base text-white">{measurementText(value)}</p>)}
              <RecordNote item={item} />
              {/* An observed record may be cited by no inference, so its source is shown here too. */}
              <p className="text-slate-400">{sourceName(item.source)}</p>
            </li>;
          })}
        </ul>
      </div>}
      {/* Model text gets its own heading, so a heading jump never files it under the records above. */}
      {inferences.length > 0 && <div>
        <h3 className="font-semibold text-white">What the model infers</h3>
        <div className="space-y-4">
          {inferences.map((inference, index) => <div key={index}>
            <p className="break-words">{inference.text.text}</p>
            <CitedRecords refs={inference.refs} evidence={evidence} />
          </div>)}
        </div>
      </div>}
      {suggestions.map((suggestion, index) => <div key={index} className="border-t border-white/10 pt-3">
        <h3 className="font-semibold text-white">Provisional suggestion</h3>
        <p className="break-words">{suggestion.text.text}</p>
        <p className="mt-1 text-sm text-slate-400">You decide whether to keep your plan. GymBro changes nothing.</p>
        <CitedRecords refs={suggestion.refs} evidence={evidence} />
      </div>)}
    </section>
    <OmittedRecords selection={selection} />
    <Gaps gaps={result.sources.gaps} mentioned={mentioned} />
  </>;
}

function Fallback({ result, selection }: { result: CoachFallback; selection: ModelInput['selection'] }) {
  const explanation = result.reason === 'rejected'
    ? `GymBro did not show the model's answer. ${result.problem ? problemSentences[result.problem.code] : problemSentences.malformed}`
    : fallbackSentences[result.reason];
  return <>
    <section aria-labelledby="coach-fallback-title" className="home-section space-y-3">
      <h2 id="coach-fallback-title" className="text-lg font-semibold text-white">No interpretation shown</h2>
      <p role="alert" className="text-sm text-warn">{explanation}</p>
      <p className="text-sm text-slate-400">These are the records GymBro sent, without any model text.</p>
      {result.evidence.length === 0 ? <p className="text-sm text-slate-400">No records are available.</p>
        : <EvidenceList items={result.evidence} />}
    </section>
    <OmittedRecords selection={selection} />
    <Gaps gaps={result.gaps} />
  </>;
}

/** Development-only demo of the coach contracts: synthetic records and a scripted fake model. */
export function CoachCheckIn({ run = runCoachDemo }: { run?: DemoRun }) {
  const [input] = useState(buildCoachDemoInput);
  const planned = input.evidence.find(item => item.ref === input.question.targetRef);
  // Each selection or retry gets its own request, even when the scenario repeats.
  const [request, setRequest] = useState<{ scenario: CoachDemoScenario }>({ scenario: 'accepted' });
  const { scenario } = request;
  // The settled request keeps the input the run actually sent, so coverage notes describe that request.
  const [settled, setSettled] = useState<{ request: typeof request } & ({ input: ModelInput; result: CoachResult } | { error: string })>();
  const outcome = settled?.request === request ? settled : null;

  useEffect(() => {
    const controller = new AbortController();
    run(request.scenario, controller.signal).then(
      ({ input: sent, result }) => { if (!controller.signal.aborted) setSettled({ request, input: sent, result }); },
      (error: unknown) => {
        if (!controller.signal.aborted) setSettled({ request, error: error instanceof Error ? error.message : 'Unknown error.' });
      },
    );
    return () => controller.abort();
  }, [run, request]);

  return <section aria-labelledby="coach-title" className="mx-auto max-w-xl space-y-5 pb-8">
    <header className="page-heading">
      <h1 id="coach-title" tabIndex={-1}>Coach check-in</h1>
      <p><strong className="font-semibold text-white">Demo.</strong> Synthetic records and a fake model. No live model or health service is used, and nothing is saved.</p>
    </header>

    <section aria-labelledby="coach-plan-title" className="home-section">
      <div className="section-title"><h2 id="coach-plan-title">Planned session</h2></div>
      {planned ? <EvidenceList items={[planned]} /> : <p className="text-sm text-slate-400">No planned session.</p>}
      <p className="mt-3 text-sm text-slate-400">Question</p>
      <p className="break-words text-white">{input.question.text}</p>
    </section>

    <section aria-labelledby="coach-scenario-title" className="home-section">
      <div className="section-title"><h2 id="coach-scenario-title">Fake model answer</h2></div>
      <div role="radiogroup" aria-labelledby="coach-scenario-title" className="divide-y divide-white/10">
        {/* The whole row stays the touch target; the radio's name is the short label and the sentence its description. */}
        {COACH_DEMO_SCENARIOS.map(option => <label key={option.id} className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
          <input type="radio" name="coach-demo-scenario" value={option.id} checked={scenario === option.id}
            aria-labelledby={`coach-scenario-${option.id}`} aria-describedby={`coach-scenario-${option.id}-description`}
            onChange={() => setRequest({ scenario: option.id })} className="mt-0.5 h-5 w-5 shrink-0" />
          <span>
            <span id={`coach-scenario-${option.id}`} className="block text-white">{option.label}</span>
            <span id={`coach-scenario-${option.id}-description`} className="block text-sm text-slate-400">{option.description}</span>
          </span>
        </label>)}
      </div>
    </section>

    {/* Stays on the screen between answers, so each new request is a change a screen reader announces. */}
    <LiveStatus message={outcome === null ? 'Asking the demo model…' : ''} className="text-sm text-slate-400" />
    {/* Only the reason is the alert, so Try again is not read out as part of it. */}
    {outcome && 'error' in outcome && <div className="space-y-2 text-sm text-warn">
      <p role="alert">The demo could not run. {outcome.error}</p>
      <button type="button" className="btn-ghost" onClick={() => setRequest({ scenario })}>Try again</button>
    </div>}
    {outcome && 'result' in outcome && (outcome.result.status === 'accepted'
      ? <Interpretation result={outcome.result} selection={outcome.input.selection} />
      : <Fallback result={outcome.result} selection={outcome.input.selection} />)}
  </section>;
}
