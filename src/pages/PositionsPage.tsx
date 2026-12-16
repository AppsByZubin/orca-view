// Positions: the trade book. Layout follows a classic options desk -
// MTM curve on top, trade list on the left, selected trade on the right.
import { Pencil, ReceiptText, RefreshCw, Search, ShieldAlert, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import {
  useExitLeg,
  useExitTrade,
  usePayoff,
  useTrackAll,
  useTrackTrade,
  useTradeHistory,
  useTrades,
  useUpdateTrade,
} from '@/api/hooks'
import type { Alert, Trade, TradeLeg } from '@/api/types'
import { MtmChart, PayoffChart } from '@/components/charts'
import {
  Money,
  Panel,
  Pills,
  Segmented,
  Stat,
  StateMessage,
  Tag,
} from '@/components/common'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  daysTo,
  dateTimeIST,
  expiryLabel,
  humanize,
  inr,
  num,
  pnlClass,
  statusTone,
} from '@/lib/format'
import { cn } from '@/lib/utils'

type StatusFilter = 'open' | 'closed' | 'all'

const isOpen = (t: Trade) => t.status === 'OPEN' || t.status === 'PENDING'

function matchesStatus(t: Trade, f: StatusFilter) {
  if (f === 'open') return isOpen(t)
  if (f === 'closed') return t.status === 'CLOSED'
  return true
}

export default function PositionsPage() {
  const trades = useTrades()
  const trackAll = useTrackAll()
  const [params, setParams] = useSearchParams()
  const [status, setStatus] = useState<StatusFilter>('open')
  const [group, setGroup] = useState('ALL')
  const [query, setQuery] = useState('')

  const all = useMemo(() => trades.data ?? [], [trades.data])
  const byStatus = all.filter((t) => matchesStatus(t, status))
  const groups = [...new Set(all.map((t) => t.underlying))].sort()
  const visible = byStatus.filter(
    (t) =>
      (group === 'ALL' || t.underlying === group) &&
      (!query ||
        `${t.id} ${t.underlying} ${t.template} ${t.strategy_id}`
          .toLowerCase()
          .includes(query.toLowerCase())),
  )

  // Selection lives in the URL (?trade=12) so it survives reloads and can be linked.
  const selectedId = Number(params.get('trade')) || undefined
  const selected = all.find((t) => t.id === selectedId) ?? visible[0]
  const select = (id: number) =>
    setParams(
      (p) => {
        p.set('trade', String(id))
        return p
      },
      { replace: true },
    )

  const runTrackAll = () =>
    trackAll.mutate(undefined, {
      onSuccess: (r) =>
        toast.success(
          `Marked ${r.tracked} open trade${r.tracked === 1 ? '' : 's'}` +
            (r.actions.length ? ` · ${r.actions.length} rule action(s)` : ''),
        ),
      onError: (e) => toast.error(e.message),
    })

  if (trades.isPending) return <StateMessage kind="loading" />
  if (trades.isError) return <StateMessage kind="error">{trades.error.message}</StateMessage>

  return (
    <div className="space-y-4">
      <SessionCurve trade={selected} />

      <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        {/* ---- left: book ---- */}
        <Panel
          title="Trades"
          actions={
            <Segmented
              value={status}
              onChange={setStatus}
              options={[
                { value: 'open', label: 'Open' },
                { value: 'closed', label: 'Closed' },
                { value: 'all', label: 'All' },
              ]}
            />
          }
          bodyClassName="p-0"
          className="self-start"
        >
          <BookSummary trades={byStatus} />

          <div className="space-y-2 border-b px-4 py-3">
            <div className="flex flex-wrap gap-1.5">
              {['ALL', ...groups].map((g) => {
                const n = byStatus.filter((t) => g === 'ALL' || t.underlying === g).length
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGroup(g)}
                    className={cn(
                      'rounded-md border px-2.5 py-1 text-xs font-medium',
                      group === g
                        ? 'border-primary/60 bg-primary/10 text-primary'
                        : 'bg-panel text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {g === 'ALL' ? 'All' : g} <span className="num opacity-70">{n}</span>
                  </button>
                )
              })}
            </div>
            <div className="relative">
              <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search id, underlying, strategy…"
                className="h-8 pl-8 text-xs"
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={runTrackAll}
              disabled={trackAll.isPending}
            >
              <RefreshCw className={cn(trackAll.isPending && 'animate-spin')} />
              Mark all open trades now
            </Button>
          </div>

          <ul className="max-h-[560px] overflow-y-auto">
            {visible.length === 0 && (
              <li>
                <StateMessage kind="empty">
                  {all.length === 0
                    ? 'No trades yet. Take one from the Scanner.'
                    : 'No trades match these filters.'}
                </StateMessage>
              </li>
            )}
            {visible.map((t) => (
              <TradeRow
                key={t.id}
                trade={t}
                active={t.id === selected?.id}
                onClick={() => select(t.id)}
              />
            ))}
          </ul>
        </Panel>

        {/* ---- right: selected trade ---- */}
        {selected ? (
          <TradeDetail trade={selected} />
        ) : (
          <Panel>
            <StateMessage kind="empty">Select a trade to see its legs and risk.</StateMessage>
          </Panel>
        )}
      </div>
    </div>
  )
}

function SessionCurve({ trade }: { trade?: Trade }) {
  const history = useTradeHistory(trade?.id)
  const points = history.data ?? []
  return (
    <Panel
      title={
        trade ? (
          <span>
            MTM curve <span className="font-normal text-muted-foreground">· #{trade.id}</span>{' '}
            <span className="text-primary">{trade.underlying}</span>{' '}
            <span className="font-normal text-muted-foreground">{humanize(trade.template)}</span>
          </span>
        ) : (
          'MTM curve'
        )
      }
      actions={
        points.length > 0 && (
          <span className="text-xs text-muted-foreground">
            {points.length} marks · spot shown faint
          </span>
        )
      }
      bodyClassName="px-2 py-3"
    >
      {!trade ? (
        <StateMessage kind="empty" className="h-[180px] py-0">
          No trade selected.
        </StateMessage>
      ) : points.length < 2 ? (
        <StateMessage kind="empty" className="h-[180px] py-0">
          Need at least two marks to draw the curve. The tracker records one every few seconds
          while the trade is open.
        </StateMessage>
      ) : (
        <MtmChart points={points} height={180} />
      )}
    </Panel>
  )
}

function BookSummary({ trades }: { trades: Trade[] }) {
  const sum = (f: (t: Trade) => number) => trades.reduce((a, t) => a + f(t), 0)
  const rows: [string, number, boolean][] = [
    ['Total P&L', sum((t) => t.total_pnl), true],
    ['Realized', sum((t) => t.realized_pnl), true],
    ['Unrealized', sum((t) => t.unrealized_pnl), true],
    ['Charges', -sum((t) => t.charges), true],
    ['Theta / day', sum((t) => (isOpen(t) ? (t.net_theta ?? 0) : 0)), true],
    ['Margin blocked', sum((t) => (isOpen(t) ? (t.margin_blocked ?? 0) : 0)), false],
  ]
  return (
    <dl className="space-y-1.5 border-b px-4 py-3 text-sm">
      {rows.map(([label, v, pnl], i) => (
        <div key={label} className="flex items-baseline justify-between">
          <dt className={cn('text-muted-foreground', i === 0 && 'font-medium text-foreground')}>
            {label}
          </dt>
          <dd>
            <Money
              value={v}
              pnl={pnl}
              compact={Math.abs(v) >= 1e5}
              className={cn(i === 0 && 'text-base font-semibold')}
            />
          </dd>
        </div>
      ))}
    </dl>
  )
}

function TradeRow({
  trade: t,
  active,
  onClick,
}: {
  trade: Trade
  active: boolean
  onClick: () => void
}) {
  const openLegs = t.legs.filter((l) => l.status === 'OPEN').length
  const hasAlert = isOpen(t) && t.alerts.length > 0
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className={cn(
          'w-full border-b border-l-2 px-4 py-3 text-left transition-colors',
          active
            ? 'border-l-primary bg-primary/10'
            : 'border-l-transparent hover:bg-accent/50',
        )}
      >
        <div className="flex items-center gap-2">
          <span className="font-semibold text-primary">{t.underlying}</span>
          <Tag tone="primary">{humanize(t.template)}</Tag>
          {t.status !== 'OPEN' && <Tag tone={statusTone(t.status)}>{t.status}</Tag>}
          {hasAlert && <ShieldAlert className="size-3.5 text-warn" aria-label="Has alerts" />}
          <Money value={t.total_pnl} pnl compact className="ml-auto text-sm font-semibold" />
        </div>
        <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
          <span className="num">#{t.id}</span>
          <span>·</span>
          <span>
            {expiryLabel(t.expiry)} {isOpen(t) && <span className="num">({daysTo(t.expiry)}d)</span>}
          </span>
          <span>·</span>
          <span>
            {isOpen(t) ? `${openLegs}/${t.legs.length}` : t.legs.length} legs
          </span>
          {t.margin_blocked != null && isOpen(t) && (
            <span className="ml-auto">
              Margin <Money value={t.margin_blocked} compact />
            </span>
          )}
        </div>
      </button>
    </li>
  )
}

function TradeDetail({ trade: t }: { trade: Trade }) {
  const track = useTrackTrade()
  const exitTrade = useExitTrade()
  const [confirmExit, setConfirmExit] = useState(false)
  const open = isOpen(t)
  const spot = usePayoff(t.id).data?.spot

  const doExit = () =>
    exitTrade.mutate(t.id, {
      onSuccess: (r) => {
        toast.success(`Trade #${t.id} exited · P&L ${inr(r.total_pnl, { sign: true })}`)
        setConfirmExit(false)
      },
      onError: (e) => toast.error(e.message),
    })

  return (
    <div className="min-w-0 space-y-4">
      <Panel bodyClassName="space-y-5">
        {/* header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-xl font-bold text-primary">{t.underlying}</h2>
              {spot != null && <span className="num text-sm">{num(spot)}</span>}
              <Tag tone={statusTone(t.status)}>{t.status}</Tag>
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              #{t.id} · {humanize(t.template)} · {t.strategy_id} · Expiry{' '}
              {expiryLabel(t.expiry, true)}
              {open && ` (${daysTo(t.expiry)}d)`} · {t.lots} lot{t.lots === 1 ? '' : 's'} ×{' '}
              {t.lot_size}
            </div>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to={`/orders?trade=${t.id}`}>
                <ReceiptText />
                Orders
              </Link>
            </Button>
            {open && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    track.mutate(t.id, {
                      onSuccess: () => toast.success(`Trade #${t.id} marked`),
                      onError: (e) => toast.error(e.message),
                    })
                  }
                  disabled={track.isPending}
                >
                  <RefreshCw className={cn(track.isPending && 'animate-spin')} />
                  Mark now
                </Button>
                <Button variant="destructive" size="sm" onClick={() => setConfirmExit(true)}>
                  <X />
                  Exit trade
                </Button>
              </>
            )}
          </div>
        </div>

        {/* stats */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4 2xl:grid-cols-8">
          <Stat label="Total P&L" value={<Money value={t.total_pnl} pnl />} />
          <Stat label="Realized" value={<Money value={t.realized_pnl} pnl />} />
          <Stat label="Unrealized" value={<Money value={t.unrealized_pnl} pnl />} />
          <Stat label="Entry credit" value={<Money value={t.entry_credit} />} />
          <Stat label="Charges" value={<Money value={t.charges} />} />
          <Stat
            label="Theta / day"
            value={<Money value={t.net_theta} pnl />}
            sub={`Δ ${num(t.net_delta)} · Vega ${num(t.net_vega, 0)}`}
          />
          <Stat
            label="Margin"
            value={<Money value={t.margin_blocked} compact />}
          />
          <Stat
            label="Last marked"
            value={<span className="text-sm">{dateTimeIST(t.last_tracked_at)}</span>}
            sub={t.exit_ts ? `Exited ${dateTimeIST(t.exit_ts)}` : `Entered ${dateTimeIST(t.entry_ts)}`}
          />
        </div>

        <ExitRules trade={t} />
      </Panel>

      <LegsPanel trade={t} />
      <PayoffPanel trade={t} />

      <ConfirmDialog
        open={confirmExit}
        onOpenChange={setConfirmExit}
        title={`Exit trade #${t.id}?`}
        description={`Closes all ${t.legs.filter((l) => l.status === 'OPEN').length} open legs of this ${t.underlying} ${humanize(t.template).toLowerCase()} at market.`}
        confirmLabel="Exit all legs"
        destructive
        pending={exitTrade.isPending}
        onConfirm={doExit}
      />
    </div>
  )
}

/** Stop / target band with today's P&L marked on it, plus recent alerts. */
function ExitRules({ trade: t }: { trade: Trade }) {
  const [editing, setEditing] = useState(false)
  const stop = t.stop_loss_amount
  const target = t.target_amount
  const alerts = uniqueAlerts(t.alerts as Alert[]).slice(0, 3)
  const warn = isOpen(t) && alerts.some((a) => a.level === 'bad' || a.level === 'warn')

  // Position of current P&L on a -stop ... +target scale.
  let marker: number | null = null
  if (stop && target) {
    const clamped = Math.max(-stop, Math.min(target, t.total_pnl))
    marker = (clamped + stop) / (stop + target)
  }

  return (
    <div
      className={cn(
        'rounded-lg border p-4',
        warn ? 'border-loss/40 bg-loss/5' : 'bg-panel/60',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <ShieldAlert className={cn('size-4', warn ? 'text-loss' : 'text-primary')} />
        <h3 className="text-xs font-bold tracking-wide uppercase">Exit rules</h3>
        <Tag tone={t.auto_exit ? 'profit' : 'muted'}>
          Auto-exit {t.auto_exit ? 'on' : 'off'}
        </Tag>
        {t.trail_to_breakeven && <Tag tone="primary">Trail to breakeven</Tag>}
        {isOpen(t) && (
          <Button variant="ghost" size="xs" className="ml-auto" onClick={() => setEditing(true)}>
            <Pencil />
            Edit
          </Button>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        <Stat label="Stop loss" value={stop ? <Money value={-stop} pnl /> : 'Not set'} />
        <Stat label="Target" value={target ? <Money value={target} pnl /> : 'Not set'} />
        <Stat label="Best seen" value={<Money value={t.max_profit_seen} pnl />} />
        <Stat label="Worst seen" value={<Money value={t.max_loss_seen} pnl />} />
      </div>

      {marker !== null && (
        <div className="mt-4">
          <div className="relative h-2 rounded-full bg-gradient-to-r from-loss/70 via-muted to-profit/70">
            <div
              className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-foreground shadow"
              style={{ left: `${marker * 100}%` }}
              title={`Now ${inr(t.total_pnl, { sign: true })}`}
            />
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
            <span>Stop</span>
            <span>
              Now <Money value={t.total_pnl} pnl />
            </span>
            <span>Target</span>
          </div>
        </div>
      )}

      {alerts.length > 0 && (
        <ul className="mt-4 space-y-1 text-xs">
          {alerts.map((a) => (
            <li key={a.code} className="flex gap-2">
              <span
                className={cn(
                  'font-semibold uppercase',
                  a.level === 'bad' ? 'text-loss' : a.level === 'good' ? 'text-profit' : 'text-warn',
                )}
              >
                {a.code}
              </span>
              <span>{a.message}</span>
              <span className="ml-auto text-muted-foreground">{dateTimeIST(a.ts)}</span>
            </li>
          ))}
        </ul>
      )}

      <EditRulesDialog trade={t} open={editing} onOpenChange={setEditing} />
    </div>
  )
}

/**
 * The tracker re-raises an alert on every mark (e.g. "stop hit: P&L -7,754",
 * then "-7,724"...). Within one trade, keep only the latest alert per code.
 */
function uniqueAlerts(alerts: Alert[]): Alert[] {
  const latest = new Map<string, Alert>()
  for (const a of alerts) latest.set(a.code, a)
  return [...latest.values()].reverse()
}

function EditRulesDialog({
  trade: t,
  open,
  onOpenChange,
}: {
  trade: Trade
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const update = useUpdateTrade()
  const [stop, setStop] = useState(String(t.stop_loss_amount ?? ''))
  const [target, setTarget] = useState(String(t.target_amount ?? ''))
  const [autoExit, setAutoExit] = useState(t.auto_exit)
  const [trail, setTrail] = useState(t.trail_to_breakeven)

  const save = () =>
    update.mutate(
      {
        tradeId: t.id,
        body: {
          stop_loss_amount: stop ? Number(stop) : null,
          target_amount: target ? Number(target) : null,
          auto_exit: autoExit,
          trail_to_breakeven: trail,
        },
      },
      {
        onSuccess: () => {
          toast.success(`Exit rules saved for #${t.id}`)
          onOpenChange(false)
        },
        onError: (e) => toast.error(e.message),
      },
    )

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Exit rules · #${t.id}`}
      description="Amounts are in rupees for the whole trade. Leave blank to clear."
      confirmLabel="Save rules"
      pending={update.isPending}
      onConfirm={save}
    >
      <div className="grid gap-4 py-2">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="stop">Stop loss (₹)</Label>
            <Input id="stop" type="number" min={0} value={stop} onChange={(e) => setStop(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="target">Target (₹)</Label>
            <Input id="target" type="number" min={0} value={target} onChange={(e) => setTarget(e.target.value)} />
          </div>
        </div>
        <label className="flex items-center justify-between text-sm">
          Auto-exit when a rule is hit
          <Switch checked={autoExit} onCheckedChange={setAutoExit} />
        </label>
        <label className="flex items-center justify-between text-sm">
          Trail stop to breakeven
          <Switch checked={trail} onCheckedChange={setTrail} />
        </label>
      </div>
    </ConfirmDialog>
  )
}

type LegFilter = 'all' | 'OPEN' | 'CLOSED'

function LegsPanel({ trade: t }: { trade: Trade }) {
  const [filter, setFilter] = useState<LegFilter>('all')
  const [exiting, setExiting] = useState<TradeLeg | null>(null)
  const exitLeg = useExitLeg()
  const legs = t.legs.filter((l) => filter === 'all' || l.status === filter)
  const open = isOpen(t)

  const head = 'px-2.5 py-2 text-[10px] font-semibold tracking-wide uppercase text-muted-foreground'
  const cell = 'px-2.5 py-2.5 num text-right'

  return (
    <Panel
      title="Legs"
      actions={
        <Pills
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `All ${t.legs.length}` },
            { value: 'OPEN', label: `Open ${t.legs.filter((l) => l.status === 'OPEN').length}` },
            { value: 'CLOSED', label: `Closed ${t.legs.filter((l) => l.status === 'CLOSED').length}` },
          ]}
        />
      }
      bodyClassName="p-0 overflow-x-auto"
    >
      <table className="w-full min-w-[760px] text-[13px] whitespace-nowrap">
        <thead className="border-b bg-panel/60">
          <tr>
            <th className={cn(head, 'text-left')}>Instrument</th>
            <th className={cn(head, 'text-right')}>Qty</th>
            <th className={cn(head, 'text-right')}>Entry</th>
            <th className={cn(head, 'text-right')}>LTP</th>
            <th className={cn(head, 'text-right')}>Exit</th>
            <th className={cn(head, 'text-right')}>Δ</th>
            <th className={cn(head, 'text-right')}>Θ</th>
            <th className={cn(head, 'text-right')}>P&amp;L</th>
            {open && <th className={head} />}
          </tr>
        </thead>
        <tbody>
          {legs.map((l) => {
            const total = l.realized_pnl + l.unrealized_pnl
            const qty = l.side === 'SELL' ? -l.quantity : l.quantity
            return (
              <tr key={l.id} className={cn('border-b last:border-0', l.status !== 'OPEN' && 'opacity-60')}>
                <td className="px-2.5 py-2.5">
                  <div className="flex items-center gap-2 font-medium">
                    <Tag tone={l.side === 'SELL' ? 'loss' : 'profit'}>{l.side}</Tag>
                    <span className="num">{num(l.strike, 0)}</span> {l.option_type}
                    {l.status !== 'OPEN' && <Tag>{l.status}</Tag>}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {t.underlying} {expiryLabel(t.expiry)} · {l.tradingsymbol || '—'}
                  </div>
                </td>
                <td className={cn(cell, qty < 0 ? 'text-loss' : 'text-profit')}>{qty}</td>
                <td className={cell}>{num(l.entry_price)}</td>
                <td className={cell}>{num(l.ltp)}</td>
                <td className={cell}>{num(l.exit_price)}</td>
                <td className={cell}>{num(l.delta)}</td>
                <td className={cell}>{num(l.theta)}</td>
                <td className={cn(cell, 'font-semibold')}>
                  <Money value={total} pnl />
                  <div className="text-[10px] font-normal text-muted-foreground">
                    {l.status === 'OPEN' ? 'unrealized' : 'realized'}
                  </div>
                </td>
                {open && (
                  <td className="px-2.5 py-2.5 text-right">
                    {l.status === 'OPEN' && (
                      <Button variant="ghost" size="xs" onClick={() => setExiting(l)}>
                        Exit leg
                      </Button>
                    )}
                  </td>
                )}
              </tr>
            )
          })}
          {legs.length === 0 && (
            <tr>
              <td colSpan={9}>
                <StateMessage kind="empty">No legs in this view.</StateMessage>
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <ConfirmDialog
        open={exiting !== null}
        onOpenChange={(o) => !o && setExiting(null)}
        title="Exit one leg?"
        description={
          exiting &&
          `${exiting.side === 'SELL' ? 'Buy back' : 'Sell'} ${exiting.quantity} × ${t.underlying} ${num(exiting.strike, 0)} ${exiting.option_type}. The rest of the trade stays open.`
        }
        confirmLabel="Exit leg"
        destructive
        pending={exitLeg.isPending}
        onConfirm={() =>
          exiting &&
          exitLeg.mutate(
            { tradeId: t.id, legId: exiting.id },
            {
              onSuccess: () => {
                toast.success('Leg exited')
                setExiting(null)
              },
              onError: (e) => toast.error(e.message),
            },
          )
        }
      />
    </Panel>
  )
}

function PayoffPanel({ trade: t }: { trade: Trade }) {
  const payoff = usePayoff(t.id)
  const p = payoff.data
  return (
    <Panel title="Payoff at expiry" bodyClassName="space-y-4">
      {payoff.isPending ? (
        <StateMessage kind="loading" />
      ) : payoff.isError ? (
        <StateMessage kind="error">{payoff.error.message}</StateMessage>
      ) : p && p.curve.length > 1 ? (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="Max profit" value={<Money value={p.max_profit} pnl />} />
            <Stat
              label="Max loss"
              value={p.max_loss == null ? <span className="text-loss">Unlimited</span> : <Money value={p.max_loss} pnl />}
            />
            <Stat
              label="Breakevens"
              value={
                <span className="text-sm">
                  {p.breakevens.length > 4
                    ? `${p.breakevens.length} points`
                    : p.breakevens.map((b) => num(b, 0)).join(' / ') || '—'}
                </span>
              }
            />
            <Stat
              label="Prob. of profit"
              value={p.prob_of_profit == null ? '—' : `${(p.prob_of_profit * 100).toFixed(1)}%`}
            />
          </div>
          <PayoffChart
            curve={p.curve as [number, number][]}
            spot={p.spot}
            breakevens={p.breakevens.length <= 4 ? p.breakevens : []}
          />
          <p className="text-[11px] text-muted-foreground">
            Includes closed legs at their exit prices. Dashed lines mark breakevens.
            {p.net_credit === 0 && (
              <span className={pnlClass(-1)}>
                {' '}
                Entry credit is 0 - leg entry prices look wrong for this trade, so this curve is not
                reliable.
              </span>
            )}
          </p>
        </>
      ) : (
        <StateMessage kind="empty">No payoff available.</StateMessage>
      )}
    </Panel>
  )
}
