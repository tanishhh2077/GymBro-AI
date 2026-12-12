// Step 2, Connect and import (/import): upload .fit, .gpx and .tcx files, or
// load one of the three fictional sample athletes. Every file gets its own
// result: imported, duplicate, or failed with the reason.

import CloudUploadIcon from '@mui/icons-material/CloudUpload'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import LinearProgress from '@mui/material/LinearProgress'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type DragEvent } from 'react'
import { Link } from 'react-router'
import { api, errorText } from '../api/client'
import { keys } from '../api/queries'
import type { Activity, ImportResponse, ImportResult, SampleImportResponse } from '../api/types'
import { LoadError, Loading, PageHeader, Panel, Pill, SportDot, StepFooter } from '../components/ui'
import { formatDate, formatDistance, formatDuration, sportLabel } from '../lib/format'
import { planUpload } from '../lib/upload'

const SAMPLES = [
  {
    id: 'a',
    name: 'Sam Rivera',
    who: 'Runner, training for a 10K in March',
    pattern: 'Heart rate drifts on long runs, then the long runs start too fast.',
  },
  {
    id: 'b',
    name: 'Priya Nair',
    who: 'Triathlete, sprint triathlon in June',
    pattern: 'A load spike in week 10, and the second half of long swims slows down.',
  },
  {
    id: 'c',
    name: 'Jordan Kim',
    who: 'Cyclist and strength, a 100 km ride',
    pattern: 'Aerobic efficiency stops improving, and recovery gets worse at the end.',
  },
] as const

function invalidateAfterImport(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: keys.activities })
  void queryClient.invalidateQueries({ queryKey: keys.trainingLog })
  void queryClient.invalidateQueries({ queryKey: keys.plan })
  void queryClient.invalidateQueries({ queryKey: keys.me }) // a sample fills empty profile fields
}

function summary(results: ImportResult[]): string {
  const count = (s: ImportResult['status']) => results.filter((r) => r.status === s).length
  const parts = [`${count('imported')} imported`]
  if (count('duplicate')) parts.push(`${count('duplicate')} already imported`)
  if (count('failed')) parts.push(`${count('failed')} failed`)
  return parts.join(' · ')
}

const STATUS_PILL = {
  imported: <Pill tone="good">Imported</Pill>,
  duplicate: <Pill>Duplicate</Pill>,
  failed: <Pill tone="critical">Failed</Pill>,
}

function ResultsTable({ results }: { results: ImportResult[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-ink-3">
          <tr className="border-b border-hairline">
            <th className="py-2 pr-3 font-semibold">File</th>
            <th className="py-2 pr-3 font-semibold">Result</th>
            <th className="py-2 font-semibold">Details</th>
          </tr>
        </thead>
        <tbody>
          {results.map((r, i) => (
            <tr key={`${r.file}-${i}`} className="border-b border-hairline last:border-0 align-top">
              <td className="user-text max-w-[240px] py-2 pr-3 font-medium">{r.file}</td>
              <td className="py-2 pr-3">{STATUS_PILL[r.status]}</td>
              <td className="py-2 text-ink-2">
                {r.activity && (
                  <Link to={`/activities/${r.activity.id}`} className="font-semibold text-accent">
                    <span className="user-text">{r.activity.name}</span> ·{' '}
                    {formatDistance(r.activity.distance_m, r.activity.sport)}
                  </Link>
                )}
                {r.message && <p className="user-text">{r.message}</p>}
                {r.warnings.map((w) => (
                  <p key={w} className="text-warning-text">
                    {w}
                  </p>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function UploadPanel() {
  const queryClient = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [results, setResults] = useState<ImportResult[]>([])
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const plan = planUpload(files)
      const collected: ImportResult[] = plan.rejected.map(({ file, reason }) => ({
        file: file.name,
        status: 'failed',
        message: reason,
        warnings: [],
        activity: null,
      }))
      setResults(collected)
      setProgress({ done: 0, total: plan.batches.length })
      // One request after another, so the backend's per-request limits always hold.
      for (const [i, batch] of plan.batches.entries()) {
        const form = new FormData()
        for (const file of batch) form.append('files', file, file.name)
        const answer = await api<ImportResponse>('/activities/import', { form })
        collected.push(...answer.results)
        setResults([...collected])
        setProgress({ done: i + 1, total: plan.batches.length })
      }
      return collected
    },
    onSettled: () => {
      setProgress(null)
      invalidateAfterImport(queryClient)
    },
  })

  const start = (list: FileList | null) => {
    if (!list || list.length === 0 || upload.isPending) return
    upload.mutate(Array.from(list))
  }
  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setDragging(false)
    start(event.dataTransfer.files)
  }

  return (
    <Panel title="Upload activity files" aside=".fit · .gpx · .tcx, up to 50 MB each">
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex flex-col items-center justify-center gap-3 rounded-[10px] border-2 border-dashed px-6 py-10 text-center transition-colors ${
          dragging ? 'border-accent bg-accent-wash' : 'border-hairline bg-plane'
        }`}
      >
        <CloudUploadIcon sx={{ fontSize: 40, color: '#1b64be' }} />
        <p className="font-semibold">Drop files exported from your watch or band here</p>
        <p className="text-sm text-ink-2">
          Garmin, Coros, Polar, Wahoo, Apple Watch exports and more. Names and notes inside files are
          shortened and never followed as instructions.
        </p>
        <Button variant="contained" onClick={() => input.current?.click()} disabled={upload.isPending}>
          Choose files
        </Button>
        <input
          ref={input}
          type="file"
          multiple
          accept=".fit,.gpx,.tcx"
          className="hidden"
          aria-label="Activity files"
          onChange={(e) => {
            start(e.target.files)
            e.target.value = '' // the same file can be chosen again
          }}
        />
      </div>
      {progress && (
        <div className="mt-4">
          <LinearProgress
            variant={progress.total > 1 ? 'determinate' : 'indeterminate'}
            value={(progress.done / Math.max(progress.total, 1)) * 100}
          />
          <p className="mt-1 text-sm text-ink-2">Importing and computing metrics…</p>
        </div>
      )}
      {upload.isError && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {errorText(upload.error)} Files listed below were already handled.
        </Alert>
      )}
      {results.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 font-semibold">{summary(results)}</p>
          <ResultsTable results={results} />
        </div>
      )}
    </Panel>
  )
}

function SamplePanel() {
  const queryClient = useQueryClient()
  const load = useMutation({
    mutationFn: (athlete: string) =>
      api<SampleImportResponse>('/activities/import-sample', { json: { athlete } }),
    onSettled: () => invalidateAfterImport(queryClient),
  })

  return (
    <Panel title="Or load a sample athlete" aside="Fictional, generated data">
      <p className="mb-4 text-sm text-ink-2">
        Twelve weeks of runs, rides, swims and strength sessions, with sleep, resting heart rate
        and HRV. Each athlete has patterns the coach should find. Loading one adds their
        activities to your account; your own data is never overwritten.
      </p>
      <div className="grid gap-3">
        {SAMPLES.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-hairline p-3">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-accent-wash font-bold text-accent">
              {s.id.toUpperCase()}
            </span>
            <div className="min-w-[180px] flex-1">
              <p className="font-semibold">
                {s.name} <span className="font-normal text-ink-2">· {s.who}</span>
              </p>
              <p className="text-sm text-ink-3">{s.pattern}</p>
            </div>
            <Button
              variant="outlined"
              onClick={() => load.mutate(s.id)}
              disabled={load.isPending}
            >
              {load.isPending && load.variables === s.id ? 'Loading…' : 'Load'}
            </Button>
          </div>
        ))}
      </div>
      {load.isPending && <LinearProgress sx={{ mt: 2 }} />}
      {load.isError && <Alert severity="error" sx={{ mt: 2 }}>{errorText(load.error)}</Alert>}
      {load.isSuccess && (
        <Alert severity="success" sx={{ mt: 2 }}>
          Sample athlete {load.data.athlete.toUpperCase()}: {summary(load.data.results)}, and{' '}
          {load.data.recovery_days} days of recovery data. <Link to="/log" className="font-semibold underline">Open the training log →</Link>
        </Alert>
      )}
    </Panel>
  )
}

function RecentActivities() {
  const recent = useQuery({
    queryKey: [...keys.activities, 'recent', 8],
    queryFn: () => api<Activity[]>('/activities?limit=8'),
  })
  return (
    <Panel title="Your latest activities" aside={<Link to="/activities" className="text-accent">See all</Link>}>
      {recent.isPending ? (
        <Loading />
      ) : recent.isError ? (
        <LoadError error={recent.error} onRetry={() => void recent.refetch()} />
      ) : recent.data.length === 0 ? (
        <p className="text-ink-2">Nothing imported yet.</p>
      ) : (
        <ul className="divide-y divide-hairline">
          {recent.data.map((a) => (
            <li key={a.id}>
              <Link to={`/activities/${a.id}`} className="flex items-center gap-3 py-2.5 hover:bg-plane">
                <SportDot sport={a.sport} />
                <span className="min-w-0 flex-1">
                  <span className="user-text block truncate font-medium">{a.name}</span>
                  <span className="text-sm text-ink-3">
                    {formatDate(a.started_at)} · {sportLabel(a.sport)}
                  </span>
                </span>
                <span className="text-right text-sm text-ink-2">
                  {formatDistance(a.distance_m, a.sport)}
                  <br />
                  {formatDuration(a.moving_s ?? a.elapsed_s)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

export default function ImportPage() {
  return (
    <>
      <PageHeader
        eyebrow="Step 2 · Import activities"
        title="Connect and import"
        subtitle="The server reads each file and computes its splits, heart-rate zones and training load in code."
      />
      <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
        <div className="flex flex-col gap-5">
          <UploadPanel />
          <RecentActivities />
        </div>
        <SamplePanel />
      </div>
      <StepFooter step={2} />
    </>
  )
}
