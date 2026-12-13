import { useId } from 'react';
import type { VegaInsightResult } from '@/types/vega';

const evidenceContext = new Map([
  ['activity', 'This activity'],
  ['baseline', 'Previous 4 weeks'],
  ['delta', 'Change from baseline'],
  ['week', 'This week'],
  ['flag', 'Training flag'],
]);

const evidenceNames = new Map([
  ['distance_km', 'Distance'], ['distance_m', 'Distance'], ['moving_min', 'Moving time'],
  ['pace_100m', 'Pace per 100 m'], ['avg_hr', 'Average heart rate'], ['max_hr', 'Maximum heart rate'],
  ['load', 'Training load'], ['hr_drift_pct', 'Heart rate drift'], ['hr_drift', 'Heart rate drift check'],
  ['first_third_pace', 'Pace in the first third'], ['last_third_pace', 'Pace in the last third'],
  ['cap', 'Weekly load cap'],
]);

function evidenceLabel(key: string): string {
  const separator = key.indexOf('.');
  const context = separator < 0 ? undefined : evidenceContext.get(key.slice(0, separator));
  const field = key.slice(separator + 1);
  const zone = /^zone(\d+)_pct$/.exec(field);
  const name = evidenceNames.get(field) ?? (zone ? `Time in zone ${zone[1]}`
    : field.replace(/_/g, ' ').replace(/^./, letter => letter.toUpperCase()));
  return context ? `${context} · ${name}` : name;
}

export function VegaInsight({ insight }: { insight: VegaInsightResult }) {
  const titleId = useId();
  const report = insight.insight;
  const evidence = insight.data_used?.flatMap(source => Object.entries(source.facts)) ?? [];
  const cited = new Set(report.observations.flatMap(observation => observation.metric_refs));
  // D-071: every insight carries a label. Only the mock coach counts as a demo;
  // anything else, including an unnamed model, is labelled as written by AI.
  const models = insight.data_used?.flatMap(source => source.model ? [source.model] : []) ?? [];
  const realModel = models.find(model => model !== 'mock');
  const coachLabel = models.length > 0 && !realModel ? 'Demo coach'
    : realModel ? `Written by AI (${realModel})` : 'Written by AI';

  return <section aria-labelledby={titleId} className="space-y-3 rounded-xl border border-white/10 p-4">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <h2 id={titleId} className="text-lg font-semibold text-white">Coach insight</h2>
      <span className="text-sm text-slate-300">{coachLabel}</span>
    </div>
    <h3 className="break-words font-semibold">{report.headline}</h3>
    {report.thin_data && <p className="text-sm text-slate-300">Not enough earlier activities to compare this session with your usual training.</p>}
    <ul role="list" className="list-disc space-y-1 break-words pl-5 text-sm">
      {report.observations.map((observation, index) => <li key={index}>{observation.text}</li>)}
    </ul>
    {report.likely_cause && <p className="break-words text-sm"><strong>Possible cause: </strong>{report.likely_cause}</p>}
    <p className="break-words text-sm"><strong>Next session: </strong>{report.suggestion}</p>
    <details className="rounded-lg border border-white/10 px-3 py-2 text-sm">
      <summary className="cursor-pointer font-semibold">Data the coach used</summary>
      {evidence.some(([key]) => key.startsWith('week.')) && <p className="mt-2 text-slate-300">
        The coach's weekly measurements can include activities later in this week.
      </p>}
      {evidence.length === 0 ? <p className="mt-2 text-slate-300">Vega supplied no supporting measurements for this insight.</p>
        : <dl className="mt-2 space-y-2">
          {evidence.map(([key, value], index) => <div key={index}
            className="flex flex-wrap justify-between gap-x-3 break-words border-t border-white/10 pt-2">
            <dt className="text-slate-300">{evidenceLabel(key)}</dt>
            <dd><span>{value}</span>{cited.has(key) && <span className="ml-2 text-xs text-accent">Cited in insight</span>}</dd>
          </div>)}
        </dl>}
    </details>
  </section>;
}
