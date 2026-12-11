// Settings (/settings): the profile the metrics use (max heart rate, birth
// year), and the athlete's control over their data: export all of it, or delete
// the account and everything it owns.

import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { api, errorText, isApiError } from '../api/client'
import { keys, useMe } from '../api/queries'
import type { User } from '../api/types'
import { PageHeader, Panel } from '../components/ui'

// The youngest allowed birth year (the backend allows 1900 to this year - 13).
const LATEST_BIRTH_YEAR = new Date().getFullYear() - 13

type ProfileForm = { display_name: string; sex: '' | 'female' | 'male'; birth_year: string; max_hr: string }

function toForm(user: User): ProfileForm {
  return {
    display_name: user.display_name ?? '',
    sex: user.sex ?? '',
    birth_year: user.birth_year ? String(user.birth_year) : '',
    max_hr: user.max_hr ? String(user.max_hr) : '',
  }
}

function ProfilePanel({ user }: { user: User }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState<ProfileForm>(() => toForm(user))
  const save = useMutation({
    mutationFn: () =>
      api<User>('/me', {
        method: 'PATCH',
        json: {
          display_name: form.display_name.trim() || null,
          sex: form.sex || null,
          birth_year: form.birth_year ? Number(form.birth_year) : null,
          max_hr: form.max_hr ? Number(form.max_hr) : null,
        },
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(keys.me, updated)
      setForm(toForm(updated))
    },
  })
  const set = (field: keyof ProfileForm) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [field]: e.target.value }))
  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }
  return (
    <Panel title="Profile">
      <p className="mb-4 text-sm text-ink-2">
        Heart-rate zones and training load use your max heart rate; without it, 220 − your age
        (from your birth year). Sex and age are never sent to the coach.
      </p>
      <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <TextField label="Name" value={form.display_name} onChange={set('display_name')} slotProps={{ htmlInput: { maxLength: 120 } }} />
        <TextField label="Email" value={user.email} disabled helperText="Email can't be changed." />
        <TextField select label="Sex" value={form.sex} onChange={set('sex')}>
          <MenuItem value="">Not set</MenuItem>
          <MenuItem value="female">Female</MenuItem>
          <MenuItem value="male">Male</MenuItem>
        </TextField>
        <TextField
          label="Birth year"
          type="number"
          value={form.birth_year}
          onChange={set('birth_year')}
          slotProps={{ htmlInput: { min: 1900, max: LATEST_BIRTH_YEAR } }}
        />
        <TextField
          label="Max heart rate (bpm)"
          type="number"
          value={form.max_hr}
          onChange={set('max_hr')}
          helperText="100 to 230. Leave empty to estimate it from your age."
          slotProps={{ htmlInput: { min: 100, max: 230 } }}
        />
        <div className="flex items-start gap-3 sm:col-span-2">
          <Button type="submit" variant="contained" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save profile'}
          </Button>
          {save.isSuccess && <Alert severity="success" sx={{ py: 0 }}>Saved.</Alert>}
          {save.isError && <Alert severity="error" sx={{ py: 0 }}>{errorText(save.error)}</Alert>}
        </div>
      </form>
    </Panel>
  )
}

function DeleteAccount() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const remove = useMutation({
    mutationFn: () => api<void>('/me', { method: 'DELETE', json: { password } }),
    onSuccess: () => {
      queryClient.clear()
      queryClient.setQueryData(keys.me, null)
      navigate('/login', { replace: true })
    },
  })
  const close = () => {
    setOpen(false)
    setPassword('')
    remove.reset()
  }
  const message = isApiError(remove.error, 403) ? 'Wrong password. Nothing was deleted.' : errorText(remove.error)

  return (
    <>
      <Button color="error" variant="outlined" onClick={() => setOpen(true)}>
        Delete my account
      </Button>
      <Dialog open={open} onClose={close} maxWidth="xs" fullWidth>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            remove.mutate()
          }}
        >
          <DialogTitle>Delete your account?</DialogTitle>
          <DialogContent>
            <p className="mb-4 text-ink-2">
              This deletes your goals, activities, plans, coach answers and everything else Vega
              keeps about you. It can't be undone. Enter your password to confirm.
            </p>
            <TextField
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              fullWidth
              autoFocus
            />
            {remove.isError && <Alert severity="error" sx={{ mt: 2 }}>{message}</Alert>}
          </DialogContent>
          <DialogActions>
            <Button onClick={close}>Cancel</Button>
            <Button type="submit" color="error" variant="contained" disabled={!password || remove.isPending}>
              {remove.isPending ? 'Deleting…' : 'Delete everything'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  )
}

export default function SettingsPage() {
  const me = useMe()
  const user = me.data
  if (!user) return null
  return (
    <>
      <PageHeader eyebrow="Account" title="Settings and data" subtitle="Your profile, and full control over your data." />
      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <ProfilePanel user={user} />
        <div className="flex flex-col gap-5">
          <Panel title="Download your data">
            <p className="mb-4 text-sm text-ink-2">
              One JSON file with your profile, goals, activities and their samples, daily metrics,
              plans, coach answers and feedback. Never your password.
            </p>
            {/* A plain link: the browser sends the session cookie and saves the file it gets. */}
            <Button variant="outlined" href="/api/me/export" download>
              Download my data
            </Button>
          </Panel>
          <Panel title="Delete your account">
            <p className="mb-4 text-sm text-ink-2">Removes your account and every row it owns, right away.</p>
            <DeleteAccount />
          </Panel>
        </div>
      </div>
    </>
  )
}
