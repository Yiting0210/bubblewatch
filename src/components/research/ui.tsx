/** Small presentational building blocks shared by the research dashboard. */

import type { ReactNode } from 'react'

export function Panel({
  title,
  actions,
  children,
  className = '',
  bodyClassName = 'p-3',
  id,
}: {
  title: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
  id?: string
}) {
  return (
    <section id={id} className={`rounded-md border border-border bg-card ${className}`}>
      <header className="flex min-h-9 items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{title}</h2>
        {actions && <div className="flex items-center gap-2 text-xs">{actions}</div>}
      </header>
      <div className={bodyClassName}>{children}</div>
    </section>
  )
}

export type Tone = 'neutral' | 'positive' | 'negative' | 'accent'

const toneClass: Record<Tone, string> = {
  neutral: 'text-foreground',
  positive: 'text-positive',
  negative: 'text-negative',
  accent: 'text-primary',
}

export function Stat({ label, value, sub, tone = 'neutral' }: { label: string; value: string; sub?: ReactNode; tone?: Tone }) {
  return (
    <div className="rounded-md border border-border bg-card px-3 py-2.5">
      <div className="text-[11px] uppercase tracking-[0.06em] text-muted-foreground">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums leading-tight ${toneClass[tone]}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground tabular-nums">{sub}</div>}
    </div>
  )
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: Tone }) {
  const cls =
    tone === 'positive'
      ? 'border-positive/40 text-positive'
      : tone === 'negative'
        ? 'border-negative/40 text-negative'
        : tone === 'accent'
          ? 'border-primary/40 text-primary'
          : 'border-border text-muted-foreground'
  return <span className={`inline-flex items-center rounded border px-1.5 py-px text-[10px] font-medium uppercase tracking-wide ${cls}`}>{children}</span>
}

/** Losses are shown as negative percentages so color and sign agree. */
export const lossPct = (v: number | null | undefined, digits = 1) =>
  v === null || v === undefined ? 'N/A' : `−${(v * 100).toFixed(digits)}%`
export const gainPct = (v: number | null | undefined, digits = 1) =>
  v === null || v === undefined ? 'N/A' : `+${(v * 100).toFixed(digits)}%`

export const selectCls =
  'h-8 rounded border border-input bg-background px-2 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring'
export const buttonCls =
  'inline-flex h-8 items-center gap-1.5 rounded border border-border bg-secondary px-2.5 text-xs font-medium text-foreground hover:bg-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50'
export const primaryButtonCls =
  'inline-flex h-8 items-center gap-1.5 rounded bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:opacity-50'
