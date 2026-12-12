// "Data the coach used": what code actually sent to the model (an insight's
// facts) or what the tools actually returned (a chat answer). Built from the
// server's record, never from the model's own claims.

import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { ToolCall } from '../api/types'
import { plural } from '../lib/format'
import { FACT_GROUP_ORDER, factLabel, toolLabel } from '../lib/labels'

function Disclosure({ title, children, defaultOpen = false }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="rounded-lg border border-hairline">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm font-semibold text-ink-2"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {title}
        <ExpandMoreIcon fontSize="small" sx={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 150ms' }} />
      </button>
      {open && <div className="border-t border-hairline px-3 py-2.5">{children}</div>}
    </div>
  )
}

/** The insight's facts, grouped, with the ones the coach cited highlighted. */
export function InsightFactsPanel({
  facts,
  cited,
  baselineSessions,
}: {
  facts: Record<string, string | number>
  cited: Set<string>
  baselineSessions: number
}) {
  const groups = new Map<string, { key: string; name: string; value: string }[]>()
  for (const [key, value] of Object.entries(facts)) {
    const { group, name } = factLabel(key)
    const rows = groups.get(group) ?? []
    rows.push({ key, name, value: String(value) })
    groups.set(group, rows)
  }
  const ordered = FACT_GROUP_ORDER.filter((g) => groups.has(g))
  return (
    <Disclosure
      title={
        <span>
          Data the coach used <span className="font-normal text-ink-3">· {plural(Object.keys(facts).length, 'value')} computed in code, {plural(baselineSessions, 'earlier session')}</span>
        </span>
      }
    >
      <p className="mb-2 text-xs text-ink-3">
        These are the only numbers the coach received. Every number in the insight was checked
        against them; highlighted rows are the ones it cited.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {ordered.map((group) => (
          <div key={group}>
            <p className="eyebrow mb-1">{group}</p>
            <dl className="text-sm">
              {groups.get(group)!.map((row) => (
                <div
                  key={row.key}
                  className={`flex justify-between gap-3 rounded px-1.5 py-0.5 ${cited.has(row.key) ? 'bg-accent-wash' : ''}`}
                  title={row.key}
                >
                  <dt className="text-ink-2">{row.name}</dt>
                  <dd className="text-right font-medium">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </Disclosure>
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function scalar(value: unknown): string {
  if (value === null || value === undefined) return '–'
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  if (typeof value === 'number' || typeof value === 'string') return String(value)
  return JSON.stringify(value)
}

/** A tool result as small tables: a list of objects becomes rows, an object becomes key/value pairs. */
function ResultView({ value, depth = 0 }: { value: unknown; depth?: number }) {
  if (Array.isArray(value)) {
    if (value.length === 0) return <p className="text-ink-3">Nothing found.</p>
    if (value.every(isRecord)) {
      const columns = Array.from(new Set(value.flatMap((row) => Object.keys(row)))).filter((c) =>
        value.some((row) => !isRecord(row[c]) && !Array.isArray(row[c])),
      )
      return (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-ink-3">
                {columns.map((c) => (
                  <th key={c} className="pr-3 font-semibold">{c.replace(/_/g, ' ')}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {value.map((row, i) => (
                <tr key={i} className="border-t border-hairline">
                  {columns.map((c) => (
                    <td key={c} className="user-text pr-3 align-top">
                      {c === 'id' && typeof row.id === 'number' ? (
                        <Link to={`/activities/${row.id}`} className="text-accent">{row.id}</Link>
                      ) : (
                        scalar(row[c])
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
    return <p className="user-text">{value.map(scalar).join(', ')}</p>
  }
  if (isRecord(value)) {
    if (depth > 2) return <code className="user-text text-xs">{JSON.stringify(value)}</code>
    return (
      <dl className="grid gap-1 text-xs">
        {Object.entries(value).map(([k, v]) => (
          <div key={k} className={isRecord(v) || Array.isArray(v) ? 'mt-1' : 'flex gap-2'}>
            <dt className="font-semibold text-ink-2">{k.replace(/_/g, ' ')}</dt>
            <dd className="user-text min-w-0">
              {isRecord(v) || Array.isArray(v) ? <ResultView value={v} depth={depth + 1} /> : scalar(v)}
            </dd>
          </div>
        ))}
      </dl>
    )
  }
  return <p className="user-text text-xs">{scalar(value)}</p>
}

function describeInput(input: Record<string, unknown> | null): string {
  if (!input) return ''
  const parts = Object.entries(input)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${scalar(v)}`)
  return parts.join(', ')
}

/** The tool calls behind a chat answer: what the coach looked up, and what it got back. */
export function ToolCallsPanel({ tools, whose = 'your' }: { tools: ToolCall[]; whose?: string }) {
  if (tools.length === 0) {
    return <p className="text-xs text-ink-3">The coach answered without looking anything up.</p>
  }
  return (
    <Disclosure
      title={
        <span>
          Data the coach used <span className="font-normal text-ink-3">· {plural(tools.length, 'lookup')} in {whose} data</span>
        </span>
      }
    >
      <ol className="flex flex-col gap-3">
        {tools.map((call, i) => (
          <li key={i} className="text-sm">
            <p className="font-semibold">
              {i + 1}. {toolLabel(call.tool)}{' '}
              <span className="font-normal text-ink-3">
                ({call.tool}
                {describeInput(call.input) ? `; ${describeInput(call.input)}` : ''})
              </span>
            </p>
            <div className={`mt-1 rounded-md p-2 ${call.is_error ? 'bg-critical-wash' : 'bg-plane'}`}>
              <ResultView value={call.result} />
            </div>
          </li>
        ))}
      </ol>
    </Disclosure>
  )
}
