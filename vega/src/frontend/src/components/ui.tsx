// Small building blocks shared by every screen.

import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { errorText } from '../api/client'
import { STEPS } from '../lib/steps'

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className="mb-5 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
        <h1 className="text-2xl font-bold text-ink sm:text-[1.7rem]">{title}</h1>
        {subtitle && <p className="mt-1 text-ink-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function Panel({
  title,
  aside,
  children,
  className = '',
}: {
  title?: ReactNode
  aside?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`panel ${className}`}>
      {(title || aside) && (
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          {title && <h2 className="panel-title">{title}</h2>}
          {aside && <div className="text-sm text-ink-3">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

export function StatTile({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0 px-1">
      <p className="text-sm text-ink-2">{label}</p>
      <p className="mt-1 truncate text-2xl font-bold text-ink">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-ink-3">{hint}</p>}
    </div>
  )
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 py-8 text-ink-2" role="status">
      <CircularProgress size={20} />
      <span>{label}</span>
    </div>
  )
}

/** A failed query, with a Retry button when one is given. */
export function LoadError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <Alert
      severity="error"
      action={
        onRetry && (
          <Button color="inherit" size="small" onClick={onRetry}>
            Retry
          </Button>
        )
      }
    >
      {errorText(error)}
    </Alert>
  )
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="rounded-[10px] border border-dashed border-hairline bg-white px-6 py-10 text-center">
      <p className="text-lg font-semibold text-ink">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-lg text-ink-2">{children}</div>}
      {action && <div className="mt-5 flex justify-center gap-2">{action}</div>}
    </div>
  )
}

/** "Step 3 of 6", with the previous and the next step, as at the bottom of each mock-up. */
export function StepFooter({ step }: { step: number }) {
  const prev = STEPS.find((s) => s.n === step - 1)
  const next = STEPS.find((s) => s.n === step + 1)
  return (
    <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-5">
      <div>
        {prev && (
          <Button component={Link} to={prev.to} variant="outlined" color="inherit">
            ← {prev.label}
          </Button>
        )}
      </div>
      <span className="text-sm text-ink-3">Step {step} of {STEPS.length} in the main workflow</span>
      <div>
        {next && (
          <Button component={Link} to={next.to} variant="contained">
            Next: {next.label} →
          </Button>
        )}
      </div>
    </footer>
  )
}

/** A small rounded label, in one of the mock-up's washes. */
export function Pill({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'accent' | 'good' | 'warning' | 'critical'
  children: ReactNode
}) {
  const tones = {
    neutral: 'bg-[#f0f2f5] text-ink-2',
    accent: 'bg-accent-wash text-accent',
    good: 'bg-good-wash text-good-text',
    warning: 'bg-warning-wash text-warning-text',
    critical: 'bg-critical-wash text-critical-text',
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  )
}

const SPORT_DOTS: Record<string, string> = {
  run: '#257de0',
  ride: '#f47230',
  swim: '#12a594',
  strength: '#7c4ddb',
  triathlon: '#1b64be',
  general: '#868b94',
  other: '#868b94',
}

export function SportDot({ sport }: { sport: string | null }) {
  return (
    <span
      aria-hidden
      className="inline-block h-2 w-2 shrink-0 rounded-full"
      style={{ background: sport ? (SPORT_DOTS[sport] ?? '#868b94') : '#c2c2c2' }}
    />
  )
}
