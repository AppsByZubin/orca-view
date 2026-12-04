// Small building blocks shared by every page.
import { AlertTriangle, Inbox, Loader2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { inr, pnlClass } from '@/lib/format'

/** Bordered surface with an optional header row (title on the left, actions on the right). */
export function Panel({
  title,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <section className={cn('min-w-0 rounded-lg border bg-card text-card-foreground', className)}>
      {(title || actions) && (
        <header className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
          <div className="text-sm font-semibold">{title}</div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn('p-4', bodyClassName)}>{children}</div>
    </section>
  )
}

/** A rupee amount. Blurs in privacy mode; `pnl` colours it green/red. */
export function Money({
  value,
  pnl = false,
  compact = false,
  decimals = 0,
  className,
}: {
  value: number | null | undefined
  pnl?: boolean
  compact?: boolean
  decimals?: number
  className?: string
}) {
  return (
    <span className={cn('money num', pnl && pnlClass(value), className)}>
      {inr(value, { compact, sign: pnl, decimals })}
    </span>
  )
}

/** Label over a value - the KPI cell used in stat rows. */
export function Stat({
  label,
  value,
  sub,
  className,
}: {
  label: ReactNode
  value: ReactNode
  sub?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="truncate text-xs text-muted-foreground">{label}</div>
      <div className="num mt-0.5 truncate text-base font-semibold">{value}</div>
      {sub && <div className="truncate text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  )
}

/** Compact two-to-four way toggle, e.g. Open | Closed | All. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode }[]
  className?: string
}) {
  return (
    <div
      role="radiogroup"
      className={cn('inline-flex rounded-md border bg-panel p-0.5 text-xs', className)}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded px-2.5 py-1 font-medium transition-colors',
            value === o.value
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Row of rounded filter pills (expiries, leg status...). */
export function Pills<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode }[]
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-full px-3 py-1 text-xs font-medium transition-colors',
            value === o.value
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Small coloured tag: BUY/SELL, status, template. */
export function Tag({
  children,
  tone = 'muted',
  className,
}: {
  children: ReactNode
  tone?: 'muted' | 'primary' | 'profit' | 'loss' | 'warn'
  className?: string
}) {
  const tones = {
    muted: 'bg-muted text-muted-foreground',
    primary: 'bg-primary/15 text-primary',
    profit: 'bg-profit/15 text-profit',
    loss: 'bg-loss/15 text-loss',
    warn: 'bg-warn/15 text-warn',
  }
  return (
    <span
      className={cn(
        'inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}

/** Loading / error / empty placeholder for a panel body. */
export function StateMessage({
  kind,
  children,
  className,
}: {
  kind: 'loading' | 'error' | 'empty'
  children?: ReactNode
  className?: string
}) {
  const Icon = kind === 'loading' ? Loader2 : kind === 'error' ? AlertTriangle : Inbox
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2 py-10 text-center text-sm',
        kind === 'error' ? 'text-loss' : 'text-muted-foreground',
        className,
      )}
    >
      <Icon className={cn('size-5', kind === 'loading' && 'animate-spin')} />
      <div>{children ?? (kind === 'loading' ? 'Loading…' : 'Nothing here yet')}</div>
    </div>
  )
}

/** Horizontal meter, 0..1, used for scores and OI bars. */
export function Meter({
  value,
  tone = 'primary',
  className,
}: {
  value: number
  tone?: 'primary' | 'profit' | 'loss'
  className?: string
}) {
  const fill = { primary: 'bg-primary', profit: 'bg-profit', loss: 'bg-loss' }[tone]
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-muted', className)}>
      <div
        className={cn('h-full rounded-full', fill)}
        style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }}
      />
    </div>
  )
}
