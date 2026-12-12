// Step 3, the list (/activities): every imported activity, newest first. Each
// row opens the activity detail with the coach's insight.

import Button from '@mui/material/Button'
import { useInfiniteQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { Activity } from '../api/types'
import { EmptyState, LoadError, Loading, PageHeader, SportDot, StepFooter } from '../components/ui'
import {
  formatBpm,
  formatDateTime,
  formatDistance,
  formatDuration,
  formatNumber,
  formatPaceOrSpeed,
  sportLabel,
} from '../lib/format'

const PAGE = 50

export default function ActivitiesPage() {
  const list = useInfiniteQuery({
    queryKey: [...keys.activities, 'all'],
    queryFn: ({ pageParam }) => api<Activity[]>(`/activities?limit=${PAGE}&offset=${pageParam}`),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === PAGE ? pages.length * PAGE : undefined),
  })
  const activities = list.data?.pages.flat() ?? []

  return (
    <>
      <PageHeader
        eyebrow="Step 3 · Review a workout"
        title="Activities"
        subtitle="Open a workout to see its route, splits, heart-rate zones and the coach's insight."
        actions={
          <Button component={Link} to="/import" variant="outlined">
            Import more
          </Button>
        }
      />
      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} />
      ) : activities.length === 0 ? (
        <EmptyState
          title="No activities yet"
          action={
            <Button component={Link} to="/import" variant="contained">
              Import activities
            </Button>
          }
        >
          Upload files from your watch or load a sample athlete to start.
        </EmptyState>
      ) : (
        <div className="panel overflow-x-auto p-0">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-ink-3">
              <tr className="border-b border-hairline">
                <th className="px-4 py-3 font-semibold">Activity</th>
                <th className="px-3 py-3 font-semibold">Distance</th>
                <th className="px-3 py-3 font-semibold">Time</th>
                <th className="px-3 py-3 font-semibold">Pace / speed</th>
                <th className="px-3 py-3 font-semibold">Avg HR</th>
                <th className="px-4 py-3 text-right font-semibold">Load</th>
              </tr>
            </thead>
            <tbody>
              {activities.map((a) => (
                <tr key={a.id} className="border-b border-hairline last:border-0 hover:bg-plane">
                  <td className="px-4 py-2.5">
                    <Link to={`/activities/${a.id}`} className="flex items-center gap-2.5">
                      <SportDot sport={a.sport} />
                      <span className="min-w-0">
                        <span className="user-text block font-semibold text-ink">{a.name}</span>
                        <span className="text-xs text-ink-3">
                          {sportLabel(a.sport)} · {formatDateTime(a.started_at)}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="px-3 py-2.5">{formatDistance(a.distance_m, a.sport)}</td>
                  <td className="px-3 py-2.5">{formatDuration(a.moving_s ?? a.elapsed_s)}</td>
                  <td className="px-3 py-2.5">{formatPaceOrSpeed(a.sport, a.distance_m, a.moving_s ?? a.elapsed_s)}</td>
                  <td className="px-3 py-2.5">{formatBpm(a.avg_hr)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold">{formatNumber(a.training_load)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button variant="outlined" onClick={() => void list.fetchNextPage()} disabled={list.isFetchingNextPage}>
            {list.isFetchingNextPage ? 'Loading…' : 'Load more'}
          </Button>
        </div>
      )}
      <StepFooter step={3} />
    </>
  )
}
