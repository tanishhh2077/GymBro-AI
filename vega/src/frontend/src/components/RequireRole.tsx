// Route guards. They only decide what to show: the backend checks the session
// and the role on every request (401, 403, 404), so these are not a security
// boundary, just a way to land each person on a page they can use.

import Button from '@mui/material/Button'
import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useMe } from '../api/queries'
import type { Role } from '../api/types'
import { homeFor } from '../lib/steps'
import { LoadError, Loading } from './ui'

/** Renders its children for a signed-in user; anyone else goes to Sign in, then back here. */
export function RequireUser({ children }: { children: ReactNode }) {
  const me = useMe()
  const location = useLocation()
  if (me.isPending) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loading />
      </div>
    )
  }
  if (me.isError) {
    return (
      <div className="mx-auto max-w-md p-8">
        <LoadError error={me.error} onRetry={() => void me.refetch()} />
      </div>
    )
  }
  if (!me.data) {
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?next=${next}`} replace />
  }
  return children
}

/** The child routes for one role; the other role is sent to its own home page. */
export function RoleGate({ role }: { role: Role }) {
  const me = useMe()
  const user = me.data
  if (!user) return null
  if (user.role !== role) return <Navigate to={homeFor(user)} replace />
  return <Outlet />
}

export function HomeRedirect() {
  const me = useMe()
  return me.data ? <Navigate to={homeFor(me.data)} replace /> : null
}

export function NotFoundPage() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="mt-2 text-ink-2">That address is not part of Vega.</p>
      <Button href="/" variant="contained" sx={{ mt: 3 }}>
        Go home
      </Button>
    </div>
  )
}
