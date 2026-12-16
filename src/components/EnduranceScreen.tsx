import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  createVegaInsight, getVegaInsight, getVegaSession, getVegaTrainingLog, importVegaActivity,
  listVegaActivities, signInToVega, signOutOfVega, VegaSessionExpired,
} from '@/core/vegaClient';
import type { VegaActivity, VegaImportResult, VegaInsightResult, VegaSession, VegaWeek } from '@/types/vega';
import { LiveStatus } from './LiveStatus';
import { VegaInsight } from './VegaInsight';
import { VegaTrainingLog } from './VegaTrainingLog';

export function EnduranceScreen() {
  const [athlete, setAthlete] = useState<VegaSession | null>(null);
  const [activities, setActivities] = useState<VegaActivity[] | null>(null);
  const [watchFile, setWatchFile] = useState<File | null>(null);
  const [result, setResult] = useState<VegaImportResult | null>(null);
  const [selectedActivity, setSelectedActivity] = useState<VegaActivity | null>(null);
  const [trainingWeeks, setTrainingWeeks] = useState<VegaWeek[] | null>(null);
  const [insight, setInsight] = useState<VegaInsightResult | null>(null);
  const [pending, setPending] = useState<string | null>('Checking Vega sign-in…');
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const activityHeading = useRef<HTMLHeadingElement | null>(null);
  const busy = pending !== null;

  const clearAthlete = useCallback(() => {
    setAthlete(null);
    setActivities(null);
    setWatchFile(null);
    setResult(null);
    setSelectedActivity(null);
    setTrainingWeeks(null);
    setInsight(null);
  }, []);

  const showFailure = useCallback((failure: unknown) => {
    if (failure instanceof VegaSessionExpired) clearAthlete();
    setError(failure instanceof Error ? failure.message : 'The local Vega request failed.');
  }, [clearAthlete]);

  const loadActivities = useCallback(async (athleteId: number, signal: AbortSignal) => {
    const saved = await listVegaActivities(athleteId, signal);
    if (!signal.aborted) setActivities(saved);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    void getVegaSession(controller.signal).then(async value => {
      if (controller.signal.aborted) return;
      setAthlete(value);
      if (value) await loadActivities(value.id, controller.signal);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted) showFailure(failure);
    }).finally(() => {
      if (!controller.signal.aborted) {
        request.current = null;
        setPending(null);
      }
    });
    return () => request.current?.abort();
  }, [loadActivities, showFailure]);

  useEffect(() => {
    if (selectedActivity) activityHeading.current?.focus();
  }, [selectedActivity]);

  async function runTask(status: string, action: (signal: AbortSignal) => Promise<void>) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(status);
    setError('');
    try {
      await action(controller.signal);
    } catch (failure) {
      if (!controller.signal.aborted) showFailure(failure);
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setPending(null);
      }
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    (event.currentTarget.elements.namedItem('password') as HTMLInputElement).value = '';
    void runTask('Signing in to Vega…', async signal => {
      const session = await signInToVega(email, password, signal);
      if (signal.aborted) return;
      setAthlete(session);
      await loadActivities(session.id, signal);
    });
  }

  function chooseWatchFile(input: HTMLInputElement) {
    const file = input.files?.[0] ?? null;
    input.value = '';
    setResult(null);
    setError('');
    if (file && !/\.(fit|gpx|tcx)$/i.test(file.name)) {
      setWatchFile(null);
      setError('Choose a .fit, .gpx, or .tcx watch file.');
      return;
    }
    setWatchFile(file);
  }

  function confirmImport() {
    if (!athlete || !watchFile) return;
    void runTask('Importing watch file…', async signal => {
      const outcome = await importVegaActivity(athlete.id, watchFile, signal);
      if (signal.aborted) return;
      setWatchFile(null);
      setResult(outcome);
      if (outcome.status !== 'failed') await loadActivities(athlete.id, signal);
    });
  }

  function openActivity(activity: VegaActivity) {
    if (!athlete) return;
    void runTask('Loading training and insight…', async signal => {
      setSelectedActivity(activity);
      setTrainingWeeks(null);
      setInsight(null);
      const handleActivityFailure = (failure: unknown): never => {
        if (failure instanceof VegaSessionExpired && !signal.aborted) {
          // A rejected identity cannot wait for the other service request.
          showFailure(failure);
          request.current?.abort();
          request.current = null;
          setPending(null);
        }
        throw failure;
      };
      const [log, savedInsight] = await Promise.allSettled([
        getVegaTrainingLog(athlete.id, activityUtcDate(activity), signal).catch(handleActivityFailure),
        getVegaInsight(athlete.id, activity.id, signal).catch(handleActivityFailure),
      ]);
      if (signal.aborted) return;
      if (log.status === 'fulfilled') setTrainingWeeks(log.value);
      if (savedInsight.status === 'fulfilled') setInsight(savedInsight.value);
      if (log.status === 'rejected') throw log.reason;
      if (savedInsight.status === 'rejected') throw savedInsight.reason;
    });
  }

  function requestInsight() {
    if (!athlete || !selectedActivity) return;
    void runTask('Getting insight from Vega…', async signal => {
      const nextInsight = await createVegaInsight(athlete.id, selectedActivity.id, signal);
      if (!signal.aborted) setInsight(nextInsight);
    });
  }

  const imported = result?.status === 'imported' ? result.activity : null;
  const visibleActivities = imported && !activities?.some(activity => activity.id === imported.id)
    ? [imported, ...(activities ?? [])]
    : activities;

  return <section aria-labelledby="endurance-title" className="max-w-md space-y-4">
    <h1 id="endurance-title" className="text-3xl font-bold tracking-tight text-white">Endurance</h1>
    {/* Progress and the import result stay in regions already on the screen: a screen reader announces a region's
        changes, not a region inserted with its content. A failed import is an alert instead. */}
    <LiveStatus message={pending ?? ''} className="text-sm text-slate-400" />
    {error && <p role="alert" className="text-sm text-warn">{error}</p>}
    {athlete ? <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="break-all text-slate-300">{athlete.email}</p>
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => {
          void runTask('Signing out of Vega…', async signal => {
            await signOutOfVega(signal);
            if (!signal.aborted) clearAthlete();
          });
        }}>Sign out of Vega</button>
      </div>

      <div className="space-y-2">
        <label className="block" htmlFor="vega-watch-file">Watch activity file</label>
        <p className="text-sm text-slate-400" id="vega-watch-details">Choose a .fit, .gpx, or .tcx file. It goes to local Vega when you select Import to Vega.</p>
        {/* The whole input opens the picker, so it and its button keep 44 px. Same classes as the CSV import picker. */}
        <input id="vega-watch-file" type="file" accept=".fit,.gpx,.tcx" aria-describedby="vega-watch-details"
          disabled={busy} onChange={event => chooseWatchFile(event.currentTarget)}
          className="block min-h-11 w-full min-w-0 max-w-full rounded-lg text-sm text-slate-300 disabled:opacity-40 file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-solid file:border-white/[.16] file:bg-transparent file:px-4 file:py-2.5 file:text-sm file:font-semibold file:text-slate-200 file:enabled:hover:bg-white/5 file:enabled:active:bg-white/5" />
        {watchFile && <p className="break-words text-sm">Selected file: {watchFile.name}</p>}
        <button type="button" className="btn-ghost" disabled={busy || !watchFile} onClick={confirmImport}>Import to Vega</button>
        <div role="status" aria-live="polite" className={result && result.status !== 'failed' ? 'break-words text-sm text-slate-300' : 'sr-only'}>
          {result && result.status !== 'failed' && importDetails(result)}
        </div>
        {result?.status === 'failed' && <div role="alert" className="break-words text-sm text-warn">{importDetails(result)}</div>}
      </div>

      <section aria-labelledby="vega-activities-title" className="space-y-2 border-t border-white/10 pt-4">
        <h2 id="vega-activities-title" className="text-lg font-semibold text-white">Saved endurance activities</h2>
        <p className="text-sm text-slate-400">Shows up to 50 of your latest activities.</p>
        {visibleActivities?.length === 0 && <p className="text-sm text-slate-400">No saved activities yet.</p>}
        {visibleActivities && visibleActivities.length > 0 && <ul role="list" className="divide-y divide-white/10">
          {visibleActivities.map(activity => <li key={activity.id} className="break-words py-2">
            <p className="font-semibold">{activity.name}</p>
            <p className="text-sm text-slate-400">{activity.source_filename}</p>
            <p className="text-sm text-slate-400">
              <time dateTime={activity.started_at}>{activityUtcDate(activity)}</time> · {activity.sport}
            </p>
            <button type="button" className="btn-ghost mt-2" disabled={busy}
              aria-label={'View training and insight for ' + activity.source_filename}
              onClick={() => openActivity(activity)}>View training and insight</button>
          </li>)}
        </ul>}
        <button type="button" className="btn-ghost" disabled={busy}
          onClick={() => { void runTask('Refreshing saved activities…', signal => loadActivities(athlete.id, signal)); }}>Refresh activities</button>
      </section>
      {selectedActivity && <div className="space-y-4 border-t border-white/10 pt-4">
        <h2 ref={activityHeading} tabIndex={-1} className="break-words text-lg font-semibold text-white">{selectedActivity.name}</h2>
        <p className="break-words text-sm text-slate-400">{selectedActivity.source_filename}</p>
        {trainingWeeks && <VegaTrainingLog weeks={trainingWeeks} activityDate={activityUtcDate(selectedActivity)} />}
        {insight && <VegaInsight insight={insight} />}
        <button type="button" className="btn-ghost" disabled={busy} onClick={requestInsight}>
          {insight ? 'Get new insight' : 'Get insight'}
        </button>
      </div>}
    </div> : <form className="space-y-3" onSubmit={submit}>
      <p className="text-sm text-slate-400">Sign in with a local Vega test account.</p>
      <label className="block">Vega email
        <input name="email" type="email" autoComplete="username" required maxLength={320}
          className="mt-1 block w-full rounded-lg border border-white/20 bg-transparent p-2" />
      </label>
      <label className="block">Vega password
        <input name="password" type="password" autoComplete="current-password" required maxLength={256}
          className="mt-1 block w-full rounded-lg border border-white/20 bg-transparent p-2" />
      </label>
      <button type="submit" className="btn-ghost" disabled={busy}>Sign in to Vega</button>
    </form>}
  </section>;
}

function activityUtcDate(activity: VegaActivity): string {
  return new Date(activity.started_at).toISOString().slice(0, 10);
}

function importDetails(result: VegaImportResult) {
  return <>
    {result.status === 'imported' && <p>Imported: {result.file}</p>}
    {result.status === 'duplicate' && <p>Already imported: {result.file}</p>}
    {result.status === 'failed' && <p>Could not import {result.file}. {result.message ?? 'Vega rejected this file.'}</p>}
    {result.warnings.length > 0 && <ul role="list" className="list-disc pl-5">
      {result.warnings.map((warning, index) => <li key={index}>{warning}</li>)}
    </ul>}
  </>;
}
