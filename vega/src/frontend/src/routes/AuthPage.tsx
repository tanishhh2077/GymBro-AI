// Sign in (/login) and Register (/register). Not counted in the workflow.

import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { api, errorText, isApiError } from '../api/client'
import { keys, useMe } from '../api/queries'
import type { User } from '../api/types'
import { homeFor } from '../lib/steps'
import { safeNext } from '../lib/week'

type Mode = 'login' | 'register'

function authErrorText(error: unknown, mode: Mode): string {
  if (mode === 'login' && isApiError(error, 401)) return 'Wrong email or password.'
  if (mode === 'register' && isApiError(error, 409)) return 'That email is already registered. Sign in instead.'
  return errorText(error)
}

export default function AuthPage({ mode }: { mode: Mode }) {
  const me = useMe()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')

  const submit = useMutation({
    mutationFn: () =>
      api<User>(mode === 'login' ? '/auth/login' : '/auth/register', {
        method: 'POST',
        json:
          mode === 'login'
            ? { email, password }
            : { email, password, display_name: displayName.trim() || null },
      }),
    onSuccess: (user) => {
      queryClient.clear() // nothing from an earlier session may show
      queryClient.setQueryData(keys.me, user)
      if (user.role === 'admin') navigate('/admin', { replace: true })
      else if (mode === 'register') navigate('/goals', { replace: true })
      else navigate(safeNext(params.get('next')) ?? homeFor(user), { replace: true })
    },
  })

  // Someone who arrives already signed in goes home. Not after submitting here:
  // onSuccess chooses the next page, and this redirect would race it.
  if (me.data && submit.isIdle) return <Navigate to={homeFor(me.data)} replace />

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    submit.mutate()
  }

  const isLogin = mode === 'login'
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <aside className="hidden flex-col justify-between bg-nav p-10 text-[#d9dde3] lg:flex">
        <div className="flex items-center gap-2.5 text-xl font-bold text-white">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-[#338ced] to-accent">
            V
          </span>
          Vega
        </div>
        <div className="max-w-md">
          <h2 className="text-3xl font-bold leading-tight text-white">
            An AI coach that reads your training data and tells you what to do next.
          </h2>
          <ul className="mt-6 space-y-3 text-[#c4cad2]">
            <li>• Import runs, rides and swims from your watch's .fit, .gpx or .tcx files.</li>
            <li>• Every number is computed in code; the coach explains it and shows the data it used.</li>
            <li>• Next week's plan is checked against safety limits before you see it.</li>
          </ul>
        </div>
        <p className="text-sm text-[#7d8590]">
          A demo project. Use made-up data: the sample athletes are fictional.
        </p>
      </aside>

      <main className="flex items-center justify-center p-6">
        <form onSubmit={onSubmit} className="w-full max-w-sm" noValidate>
          <h1 className="text-2xl font-bold">{isLogin ? 'Sign in to Vega' : 'Create your account'}</h1>
          <p className="mb-6 mt-1 text-ink-2">
            {isLogin ? 'Welcome back.' : 'Set a goal, import a workout and ask the coach.'}
          </p>

          <div className="flex flex-col gap-4">
            {!isLogin && (
              <TextField
                label="Name (optional)"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                slotProps={{ htmlInput: { maxLength: 120 } }}
                autoComplete="nickname"
              />
            )}
            <TextField
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
              autoFocus
            />
            <TextField
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={isLogin ? 'current-password' : 'new-password'}
              helperText={isLogin ? undefined : 'At least 8 characters.'}
              slotProps={{ htmlInput: { maxLength: 256 } }}
              required
            />
            {submit.isError && <Alert severity="error">{authErrorText(submit.error, mode)}</Alert>}
            <Button
              type="submit"
              variant="contained"
              size="large"
              disabled={submit.isPending || !email || !password}
            >
              {submit.isPending ? 'Please wait…' : isLogin ? 'Sign in' : 'Create account'}
            </Button>
          </div>

          <p className="mt-6 text-sm text-ink-2">
            {isLogin ? (
              <>
                New to Vega? <Link to="/register" className="font-semibold text-accent">Create an account</Link>
              </>
            ) : (
              <>
                Already have an account? <Link to="/login" className="font-semibold text-accent">Sign in</Link>
              </>
            )}
          </p>
        </form>
      </main>
    </div>
  )
}
