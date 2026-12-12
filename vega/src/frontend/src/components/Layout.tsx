// The app's frame: the dark navigation of the mock-ups on wide screens, a top
// bar with a drawer on narrow ones, and the page in the middle.

import LogoutIcon from '@mui/icons-material/Logout'
import MenuIcon from '@mui/icons-material/Menu'
import Drawer from '@mui/material/Drawer'
import IconButton from '@mui/material/IconButton'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Suspense, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router'
import { api } from '../api/client'
import { keys, useHealth, useMe } from '../api/queries'
import type { User } from '../api/types'
import { STEPS } from '../lib/steps'
import { Loading } from './ui'

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-2 text-[19px] font-bold text-white">
      <span className="grid h-[26px] w-[26px] place-items-center rounded-[7px] bg-gradient-to-br from-[#338ced] to-accent text-sm">
        V
      </span>
      Vega
    </div>
  )
}

function navClass({ isActive }: { isActive: boolean }) {
  return `group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm no-underline ${
    isActive ? 'bg-nav-active text-white' : 'text-[#c4cad2] hover:bg-nav-hover'
  }`
}

function Num({ children }: { children: ReactNode }) {
  return (
    <span className="grid h-5 w-5 flex-none place-items-center rounded-full border border-[#3a4452] text-[11px] text-[#9aa3ae] group-aria-[current=page]:border-series-1 group-aria-[current=page]:bg-series-1 group-aria-[current=page]:text-white">
      {children}
    </span>
  )
}

function CoachStatus() {
  const health = useHealth()
  const coach = health.data?.coach
  let label = 'Checking the coach…'
  let dot = '#7d8590'
  if (health.isError) {
    label = "Can't reach Vega"
    dot = '#dc3c3d'
  } else if (coach === 'on') {
    label = 'Coach online'
    dot = '#0aac23'
  } else if (coach === 'mock') {
    label = 'Coach in demo mode'
    dot = '#fbb315'
  } else if (coach === 'off') {
    label = 'Coach offline'
    dot = '#dc3c3d'
  }
  return (
    <p className="flex items-center gap-2 px-2.5 text-xs text-[#9aa3ae]" title="From GET /api/health">
      <span className="h-2 w-2 rounded-full" style={{ background: dot }} />
      {label}
    </p>
  )
}

function initials(user: User): string {
  const source = user.display_name?.trim() || user.email
  const parts = source.split(/[\s@._-]+/).filter(Boolean)
  return (parts[0]?.[0] ?? '?').toUpperCase() + (parts[1]?.[0] ?? '').toUpperCase()
}

function NavContent({ user, onNavigate }: { user: User; onNavigate?: () => void }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const logout = useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSettled: () => {
      // Forget everything this user's session loaded before anyone else signs in.
      queryClient.clear()
      queryClient.setQueryData(keys.me, null)
      navigate('/login', { replace: true })
    },
  })

  return (
    <div className="flex h-full flex-col gap-5 bg-nav px-3.5 py-5 text-[#d9dde3]">
      <Brand />
      {user.role === 'athlete' ? (
        <>
          <nav aria-label="Main workflow">
            <p className="mb-1.5 px-2.5 text-[11px] uppercase tracking-[0.08em] text-[#7d8590]">
              Main workflow
            </p>
            <ol className="flex flex-col gap-0.5">
              {STEPS.map((step) => (
                <li key={step.to}>
                  <NavLink to={step.to} className={navClass} onClick={onNavigate}>
                    <Num>{step.n}</Num>
                    {step.label}
                  </NavLink>
                </li>
              ))}
            </ol>
          </nav>
          <nav aria-label="Account">
            <p className="mb-1.5 px-2.5 text-[11px] uppercase tracking-[0.08em] text-[#7d8590]">
              Account
            </p>
            <NavLink to="/settings" className={navClass} onClick={onNavigate}>
              <Num>⚙</Num>
              Settings and data
            </NavLink>
          </nav>
        </>
      ) : (
        <nav aria-label="Admin">
          <p className="mb-1.5 px-2.5 text-[11px] uppercase tracking-[0.08em] text-[#7d8590]">Admin</p>
          <NavLink to="/admin" className={navClass} onClick={onNavigate}>
            <Num>!</Num>
            Review queue
          </NavLink>
        </nav>
      )}

      <div className="mt-auto flex flex-col gap-3">
        <CoachStatus />
        <div className="flex items-center gap-2.5 border-t border-[#262d36] px-2 pt-3 text-[13px]">
          <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-[#2c3a4d] font-semibold text-[#cfe2fb]">
            {initials(user)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-white">{user.display_name || user.email}</p>
            <p className="truncate text-[#7d8590]">{user.role === 'admin' ? 'Admin' : 'Athlete'}</p>
          </div>
          <IconButton
            size="small"
            aria-label="Sign out"
            title="Sign out"
            onClick={() => logout.mutate()}
            disabled={logout.isPending}
            sx={{ color: '#9aa3ae' }}
          >
            <LogoutIcon fontSize="small" />
          </IconButton>
        </div>
      </div>
    </div>
  )
}

export function Layout() {
  const me = useMe()
  const [open, setOpen] = useState(false)
  const user = me.data
  if (!user) return null // RequireUser renders the layout only for a signed-in user

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="sticky top-0 hidden h-screen lg:block">
        <NavContent user={user} />
      </aside>

      <header className="sticky top-0 z-10 flex items-center gap-2 bg-nav px-3 py-2 lg:hidden">
        <IconButton aria-label="Open the menu" onClick={() => setOpen(true)} sx={{ color: '#fff' }}>
          <MenuIcon />
        </IconButton>
        <Brand />
      </header>
      <Drawer open={open} onClose={() => setOpen(false)} slotProps={{ paper: { sx: { width: 260 } } }}>
        <NavContent user={user} onNavigate={() => setOpen(false)} />
      </Drawer>

      <main className="mx-auto w-full max-w-[1240px] px-4 py-6 sm:px-8 lg:py-7">
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
