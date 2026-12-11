// The query client and the queries several screens share. Screen-specific
// queries live in their route files.

import { MutationCache, QueryCache, QueryClient, useQuery } from '@tanstack/react-query'
import { ApiError, api, isApiError } from './client'
import type { Health, User } from './types'

/** Query keys, so an invalidation after a mutation names exactly what changed. */
export const keys = {
  me: ['me'] as const,
  health: ['health'] as const,
  goals: ['goals'] as const,
  activities: ['activities'] as const,
  activity: (id: number) => ['activity', id] as const,
  stream: (id: number) => ['stream', id] as const,
  insight: (id: number) => ['insight', id] as const,
  trainingLog: ['training-log'] as const,
  plan: ['plan'] as const,
  chat: ['chat'] as const,
  flags: ['flags'] as const,
}

/**
 * Retries a network failure or a 5xx once; never a 4xx, whose answer will not
 * change (a 404 is a real "not found", a 401 means signed out).
 */
function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status < 500) return false
  return failureCount < 1
}

export function createQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    // A 401 from any call means the session ended (expired, signed out in
    // another tab, or the account was deleted): forget the user, and
    // RequireRole sends the browser to Sign in.
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (isApiError(error, 401) && query.queryKey[0] !== 'me') client.setQueryData(keys.me, null)
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => {
        if (isApiError(error, 401)) client.setQueryData(keys.me, null)
      },
    }),
    defaultOptions: {
      queries: { retry: shouldRetry, refetchOnWindowFocus: false, staleTime: 30_000 },
      mutations: { retry: false },
    },
  })
  return client
}

/** The signed-in user, or null when nobody is signed in. */
export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async (): Promise<User | null> => {
      try {
        return await api<User>('/auth/me')
      } catch (error) {
        if (isApiError(error, 401)) return null
        throw error
      }
    },
    staleTime: Infinity,
  })
}

/** Whether the API, the database and the coach are up. The coach is on, mock or off. */
export function useHealth() {
  return useQuery({
    queryKey: keys.health,
    queryFn: () => api<Health>('/health'),
    staleTime: 60_000,
    refetchInterval: 120_000,
  })
}
