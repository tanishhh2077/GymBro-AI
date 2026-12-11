// The six steps of the main workflow (README.md, "What it does"), in order. The navigation and each page's step footer use them.

import type { User } from '../api/types'

export type Step = { n: number; to: string; label: string }

export const STEPS: readonly Step[] = [
  { n: 1, to: '/goals', label: 'Goals and events' },
  { n: 2, to: '/import', label: 'Connect and import' },
  { n: 3, to: '/activities', label: 'Activities' },
  { n: 4, to: '/log', label: 'Training log' },
  { n: 5, to: '/plan', label: 'Weekly plan' },
  { n: 6, to: '/coach', label: 'Ask your coach' },
]

/** Where a signed-in person lands: the admin on the review queue, an athlete on the log. */
export function homeFor(user: User): string {
  return user.role === 'admin' ? '/admin' : '/log'
}
