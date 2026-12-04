// Dashboard: one screen to answer "where do I stand, what's the market doing,
// and what's worth selling right now?"
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import { useHealth, useMarketContext, usePortfolio, useSignals } from '@/api/hooks'
import type { Alert } from '@/api/types'
import { Meter, Money, Panel, Stat, StateMessage } from '@/components/common'
import { dateTimeIST, expiryLabel, humanize, num, pct } from '@/lib/format'
import { cn } from '@/lib/utils'

export default function DashboardPage() {
  const portfolio = usePortfolio()
  const health = useHealth()
  const p = portfolio.data

  return (
    <div className="space-y-4">
      <Panel bodyClassName="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4 xl:grid-cols-7">
        {portfolio.isError ? (
          <StateMessage kind="error" className="col-span-full">
            {portfolio.error.message}
          </StateMessage>
        ) : (
          <>
            <Stat label="Open MTM" value={<Money value={p?.open_mtm} pnl />} />
            <Stat label="Realized today" value={<Money value={p?.realized_today} pnl />} />
            <Stat label="Open trades" value={p?.open_trades ?? '—'} />
            <Stat label="Margin blocked" value={<Money value={p?.margin_blocked} compact />} />
            <Stat label="Net Δ" value={num(p?.net_delta)} />
            <Stat label="Net Θ / day" value={<Money value={p?.net_theta} pnl />} />
            <Stat label="Net vega" value={num(p?.net_vega, 0)} />
          </>
        )}
      </Panel>

      <div className="grid gap-4 xl:grid-cols-2">
        {(health.data?.universe ?? []).map((s) => (
          <RegimeCard key={s} symbol={s} exposure={p?.by_underlying[s]} />
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <TopCandidates />
        <Alerts alerts={p?.alerts ?? []} />
      </div>
    </div>
  )
}

// Context keys from ORCA's regime features, in display order.
const REGIME: { key: string; label: string; fmt: (v: number) => string }[] = [
  { key: 'atm_iv', label: 'ATM IV', fmt: (v) => pct(v) },
  { key: 'realized_vol_20', label: 'RV 20d', fmt: (v) => pct(v) },
  { key: 'iv_rv_spread', label: 'IV − RV', fmt: (v) => pct(v, 1, true) },
  { key: 'iv_rank', label: 'IV rank', fmt: (v) => pct(v, 0) },
  { key: 'iv_percentile', label: 'IV percentile', fmt: (v) => pct(v, 0) },
  { key: 'iv_skew', label: 'IV skew', fmt: (v) => pct(v, 2, true) },
  { key: 'pcr_oi', label: 'PCR (OI)', fmt: (v) => v.toFixed(2) },
  { key: 'trend_5d', label: 'Trend 5d', fmt: (v) => pct(v, 2, true) },
  { key: 'trend_20d', label: 'Trend 20d', fmt: (v) => pct(v, 2, true) },
  { key: 'spot_vs_ema20', label: 'Spot vs EMA20', fmt: (v) => pct(v, 2, true) },
]

function RegimeCard({
  symbol,
  exposure,
}: {
  symbol: string
  exposure?: { mtm: number; delta: number; theta: number; trades: number }
}) {
  const ctx = useMarketContext(symbol)
  const d = ctx.data
  const ivRv = d?.context.iv_rv_spread
  return (
    <Panel
      title={
        <span className="flex items-baseline gap-2">
          <span className="text-primary">{symbol}</span>
          {d && <span className="num font-normal">{num(d.spot)}</span>}
          {d && (
            <span className="text-xs font-normal text-muted-foreground">
              nearest expiry {expiryLabel(d.expiry)}
            </span>
          )}
        </span>
      }
      actions={
        exposure && (
          <span className="text-xs text-muted-foreground">
            {exposure.trades} open · <Money value={exposure.mtm} pnl compact />
          </span>
        )
      }
    >
      {ctx.isPending ? (
        <StateMessage kind="loading" />
      ) : ctx.isError ? (
        <StateMessage kind="error">{ctx.error.message}</StateMessage>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-5">
            {REGIME.map(({ key, label, fmt }) => {
              const v = d!.context[key]
              return (
                <Stat
                  key={key}
                  label={label}
                  value={v == null ? '—' : fmt(v)}
                  className={cn(key === 'iv_rv_spread' && v != null && (v > 0 ? 'text-profit' : 'text-loss'))}
                />
              )
            })}
          </div>
          {ivRv != null && (
            <p className="mt-4 text-xs text-muted-foreground">
              {ivRv > 0
                ? 'Implied vol is above realized: premium is rich, which favours selling.'
                : 'Implied vol is below realized: premium is thin for the risk.'}
            </p>
          )}
        </>
      )}
    </Panel>
  )
}

function TopCandidates() {
  const signals = useSignals(50)
  const top = (signals.data ?? [])
    .toSorted((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 6)
  return (
    <Panel
      title="Top candidates"
      actions={
        <Link to="/scanner" className="flex items-center gap-1 text-xs text-primary hover:underline">
          Open scanner <ArrowRight className="size-3" />
        </Link>
      }
      bodyClassName="p-0"
    >
      {signals.isPending ? (
        <StateMessage kind="loading" />
      ) : top.length === 0 ? (
        <StateMessage kind="empty">No signals yet. Run a scan from the Scanner.</StateMessage>
      ) : (
        <ul>
          {top.map((c) => (
            <li key={c.signal_id ?? c.strategy_id} className="flex items-center gap-4 border-b px-4 py-2.5 last:border-0">
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="font-semibold text-primary">{c.underlying}</span>
                  <span className="font-medium">{humanize(c.template)}</span>
                  <span className="text-xs text-muted-foreground">{expiryLabel(c.expiry)}</span>
                </div>
                <div className="truncate text-[11px] text-muted-foreground">{c.reasons[0] ?? c.strategy_id}</div>
              </div>
              <div className="hidden w-28 sm:block">
                <Meter value={c.score ?? 0} tone={(c.score ?? 0) >= 0.6 ? 'profit' : 'primary'} />
              </div>
              <div className="num w-12 text-right text-sm font-semibold">{c.score?.toFixed(2) ?? '—'}</div>
              <div className="w-24 text-right text-sm">
                <Money value={c.net_credit} />
                <div className="num text-[11px] text-muted-foreground">POP {pct(c.prob_of_profit, 0)}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function Alerts({ alerts }: { alerts: Alert[] }) {
  // The tracker repeats an alert on every mark; keep the latest of each.
  const unique = [...new Map(alerts.map((a) => [`${a.code}|${a.message}`, a])).values()].reverse()
  return (
    <Panel title="Recent alerts" bodyClassName="p-0">
      {unique.length === 0 ? (
        <StateMessage kind="empty">No alerts on open trades.</StateMessage>
      ) : (
        <ul>
          {unique.map((a) => (
            <li key={`${a.code}|${a.message}`} className="flex gap-3 border-b px-4 py-2.5 text-xs last:border-0">
              <span
                className={cn(
                  'mt-1 size-2 shrink-0 rounded-full',
                  a.level === 'bad' ? 'bg-loss' : a.level === 'good' ? 'bg-profit' : 'bg-warn',
                )}
              />
              <div className="flex-1">
                <div className="font-medium">{a.message}</div>
                <div className="text-muted-foreground">
                  {a.code} · {dateTimeIST(a.ts)}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
