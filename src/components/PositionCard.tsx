// One trade as a live position: spot and day change, breakevens, total /
// booked / unbooked P&L, max profit / loss, every leg at its latest LTP, net
// greeks and the decay still to come. Legs can be picked and exited together.
// Marked by GET /trades/{id}/position (read-only), polled while open.
import { ExternalLink, LogOut, ReceiptText, RefreshCw } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { useExitLegs, usePosition, useTrackTrade } from '@/api/hooks'
import type { Position, PositionLeg, Trade, TradeLeg } from '@/api/types'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Money, StateMessage, Tag } from '@/components/common'
import { Button } from '@/components/ui/button'
import { setLegs, setTarget } from '@/lib/basket'
import {
  daysTo,
  dateTimeIST,
  expiryLabel,
  humanize,
  inr,
  num,
  pct,
  statusTone,
  timeIST,
} from '@/lib/format'
import { cn } from '@/lib/utils'

const isOpenTrade = (t: Trade) => t.status === 'OPEN' || t.status === 'PENDING'

/** The stored marks, shaped like a live leg - used until (or if) the live view answers. */
function storedLeg(l: TradeLeg): PositionLeg {
  const open = l.status === 'OPEN'
  return {
    id: l.id,
    strike: l.strike,
    option_type: l.option_type,
    side: l.side,
    status: l.status,
    lots: l.lots,
    quantity: l.side === 'SELL' ? -l.quantity : l.quantity,
    avg: l.entry_price,
    ltp: open ? l.ltp : l.exit_price,
    exit_price: l.exit_price,
    booked: l.realized_pnl,
    unbooked: open ? l.unrealized_pnl : 0,
    pnl: l.realized_pnl + (open ? l.unrealized_pnl : 0),
    live: false,
    tradingsymbol: l.tradingsymbol,
    delta: l.delta,
    gamma: null,
    theta: l.theta,
    vega: l.vega,
  }
}

export function PositionCard({ trade: t, onExitAll }: { trade: Trade; onExitAll: () => void }) {
  const open = isOpenTrade(t)
  const position = usePosition(t.id, open)
  const p: Position | undefined = position.data?.trade_id === t.id ? position.data : undefined
  const legs = p?.legs ?? t.legs.map(storedLeg)
  const openIds = legs.filter((l) => l.status === 'OPEN').map((l) => l.id)

  // Every open leg starts selected; the set is pruned to legs still open.
  const [picked, setPicked] = useState<Set<number>>(() => new Set(openIds))
  const selected = openIds.filter((id) => picked.has(id))
  const [showClosed, setShowClosed] = useState(true)
  const [confirm, setConfirm] = useState(false)
  const exitLegs = useExitLegs()
  const track = useTrackTrade()
  const navigate = useNavigate()

  const toggle = (id: number) =>
    setPicked((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const allPicked = openIds.length > 0 && selected.length === openIds.length
  const shown = legs.filter((l) => showClosed || l.status === 'OPEN')

  const doExit = () =>
    selected.length === openIds.length
      ? (setConfirm(false), onExitAll())
      : exitLegs.mutate(
          { tradeId: t.id, legIds: selected },
          {
            onSuccess: (r) => {
              setConfirm(false)
              toast.success(
                `${selected.length} leg(s) exited · trade #${t.id} ${r.status === 'CLOSED' ? 'closed' : 'still open'}`,
              )
            },
            onError: (e) => toast.error(e.message),
          },
        )

  // Re-open the open legs as a new custom order (to adjust or re-enter).
  const openInBuilder = () => {
    setTarget(t.underlying, t.expiry)
    setLegs(
      t.legs
        .filter((l) => l.status === 'OPEN')
        .map((l) => ({
          strike: l.strike,
          option_type: l.option_type as 'CE' | 'PE',
          side: l.side as 'BUY' | 'SELL',
          lots: l.lots,
        })),
    )
    navigate('/orders/custom')
  }

  const spot = p?.spot
  const change = p?.change
  const head = 'px-3 py-2 text-[10px] font-semibold tracking-wide uppercase text-muted-foreground'
  const cell = 'num px-3 py-2.5 text-right'

  return (
    <section className="min-w-0 overflow-hidden rounded-lg border bg-card text-card-foreground">
      <div className="grid xl:grid-cols-[minmax(0,1fr)_250px]">
        {/* ---- main ---- */}
        <div className="min-w-0">
          <div className="space-y-2 px-4 pt-4 pb-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-xl font-bold">{t.underlying}</h2>
              {spot != null && <span className="num text-xl font-bold">{num(spot)}</span>}
              {change != null && (
                <span className={cn('num text-sm font-semibold', change >= 0 ? 'text-profit' : 'text-loss')}>
                  {change >= 0 ? '+' : ''}
                  {num(change)} ({pct(p?.change_pct, 2, true)})
                </span>
              )}
              {p?.source === 'mock' && <Tag tone="warn">SIM</Tag>}
              <Tag tone={statusTone(t.status)}>{t.status}</Tag>
              <span className="ml-auto flex items-center gap-1.5 text-[11px] text-muted-foreground">
                {open && (
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      position.isError ? 'bg-loss' : 'animate-pulse bg-profit',
                    )}
                  />
                )}
                {p ? `LTP ${timeIST(p.ts, true)}` : position.isPending ? 'pulling LTP…' : 'stored marks'}
              </span>
            </div>
            <div className="text-xs text-muted-foreground">
              #{t.id} · {humanize(t.template)} · Expiry {expiryLabel(t.expiry, true)}
              {open && ` (${daysTo(t.expiry)}d)`} · Entered {dateTimeIST(t.entry_ts)}
            </div>
            {p && p.breakevens.length > 0 && (
              <div className="text-sm">
                <span className="text-muted-foreground">Breakeven: </span>
                {p.breakevens.map((b, i) => (
                  <span key={b} className="num font-semibold">
                    {i > 0 && ' / '}
                    {num(b, 0)}
                    {spot ? (
                      <span className="font-normal text-muted-foreground">
                        {' '}
                        ({pct((b - spot) / spot, 1, true)})
                      </span>
                    ) : null}
                  </span>
                ))}
              </div>
            )}
            {position.isError && (
              <div className="text-xs text-loss">
                Live prices unavailable ({position.error.message}) - showing the last stored marks.
              </div>
            )}
            {p?.warnings.map((w) => (
              <div key={w} className="text-xs text-warn">
                ! {w}
              </div>
            ))}
          </div>

          {/* P&L strip */}
          <div className="grid grid-cols-3 divide-x border-y sm:grid-cols-6">
            <Figure
              label="Total P&L"
              value={<Money value={p?.total_pnl ?? t.total_pnl} pnl />}
              sub={`after ${inr(p?.charges ?? t.charges)} charges`}
            />
            <Figure label="Booked" value={<Money value={p?.booked ?? t.realized_pnl} pnl />} />
            <Figure label="Unbooked" value={<Money value={p?.unbooked ?? t.unrealized_pnl} pnl />} />
            <Figure
              label="Max profit"
              value={
                !p ? '—' : p.max_profit == null ? <span className="text-profit">Unlimited</span> : <Money value={p.max_profit} />
              }
            />
            <Figure
              label="Max loss"
              value={
                !p ? '—' : p.max_loss == null ? <span className="text-loss">Unlimited</span> : <Money value={p.max_loss} />
              }
            />
            <Figure label="Margin (est.)" value={<Money value={t.margin_blocked} compact />} />
          </div>

          {/* legs */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-[13px] whitespace-nowrap">
              <thead className="border-b">
                <tr>
                  <th className={cn(head, 'w-8 text-left')}>
                    {open && openIds.length > 0 && (
                      <input
                        type="checkbox"
                        className="size-3.5 accent-primary"
                        aria-label="Select all open legs"
                        checked={allPicked}
                        onChange={() => setPicked(allPicked ? new Set() : new Set(openIds))}
                      />
                    )}
                  </th>
                  <th className={cn(head, 'text-left')}>Name</th>
                  <th className={cn(head, 'text-right')}>Qty</th>
                  <th className={cn(head, 'text-right')}>Avg</th>
                  <th className={cn(head, 'text-right')}>LTP</th>
                  <th className={cn(head, 'text-right')}>Booked</th>
                  <th className={cn(head, 'text-right')}>Unbooked</th>
                  <th className={cn(head, 'text-right')}>P/L</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((l) => {
                  const isOpen = l.status === 'OPEN'
                  return (
                    <tr key={l.id} className={cn('border-b last:border-0', !isOpen && 'opacity-55')}>
                      <td className="px-3 py-2.5">
                        {open && isOpen && (
                          <input
                            type="checkbox"
                            className="size-3.5 accent-primary"
                            aria-label={`Select ${num(l.strike, 0)} ${l.option_type}`}
                            checked={picked.has(l.id)}
                            onChange={() => toggle(l.id)}
                          />
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <Tag tone="primary">NRML</Tag>
                          <span>
                            {expiryLabel(t.expiry)}{' '}
                            <span className="num font-semibold">{num(l.strike, 0)}</span> {l.option_type}
                          </span>
                          {!isOpen && <Tag>{l.status}</Tag>}
                        </div>
                      </td>
                      <td className={cn(cell, l.quantity < 0 ? 'text-loss' : 'text-primary')}>
                        {l.quantity > 0 ? '+' : ''}
                        {l.quantity}
                      </td>
                      <td className={cell}>{num(l.avg)}</td>
                      <td className={cell} title={isOpen ? (l.live ? 'live' : 'last stored mark') : 'exit price'}>
                        {num(l.ltp)}
                        {isOpen && !l.live && <span className="text-warn">*</span>}
                      </td>
                      <td className={cell}>
                        <Money value={l.booked} pnl />
                      </td>
                      <td className={cell}>
                        <Money value={l.unbooked} pnl />
                      </td>
                      <td className={cn(cell, 'font-semibold')}>
                        <Money value={l.pnl} pnl />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t px-4 py-2 text-xs text-muted-foreground">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="size-3.5 accent-primary"
                checked={showClosed}
                onChange={(e) => setShowClosed(e.target.checked)}
              />
              Closed legs
            </label>
            <span>
              {open ? `${selected.length} of ${openIds.length} open legs selected` : ''}
            </span>
          </div>
        </div>

        {/* ---- side: actions + greeks ---- */}
        <aside className="space-y-4 border-t p-4 xl:border-t-0 xl:border-l">
          <div className="space-y-1.5">
            <div className="text-xs text-muted-foreground">Actions</div>
            {open && (
              <Button
                variant="destructive"
                size="sm"
                className="w-full justify-start"
                disabled={selected.length === 0 || exitLegs.isPending}
                onClick={() => setConfirm(true)}
              >
                <LogOut />
                Exit positions ({selected.length})
              </Button>
            )}
            {open && (
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-start"
                disabled={track.isPending}
                onClick={() =>
                  track.mutate(t.id, {
                    onSuccess: () => toast.success(`Trade #${t.id} marked and rules checked`),
                    onError: (e) => toast.error(e.message),
                  })
                }
                title="Record a mark and run the stop / target rules now"
              >
                <RefreshCw className={cn(track.isPending && 'animate-spin')} />
                Mark &amp; check rules
              </Button>
            )}
            {open && (
              <Button variant="outline" size="sm" className="w-full justify-start" onClick={openInBuilder}>
                <ExternalLink />
                Open in custom order
              </Button>
            )}
            <Button asChild variant="outline" size="sm" className="w-full justify-start">
              <Link to={`/orders?trade=${t.id}`}>
                <ReceiptText />
                Orders
              </Link>
            </Button>
          </div>

          <div className="space-y-2 border-t pt-3 text-sm">
            <Greek
              label="Delta"
              hint="Net delta in underlying units, and in futures lots"
              value={
                p ? (
                  <>
                    {num(p.delta, 0)}{' '}
                    <span className="text-muted-foreground">({num(p.delta_fut, 1)} FUT)</span>
                  </>
                ) : (
                  num(t.net_delta, 0)
                )
              }
            />
            <Greek label="Gamma" hint="Change in net delta per point" value={p ? num(p.gamma, 2) : '—'} />
            <Greek label="Vega" hint="Rupees per IV point" value={num(p?.vega ?? t.net_vega, 0)} />
            <Greek label="Theta" hint="Rupees per day" value={num(p?.theta ?? t.net_theta, 0)} />
            <Greek
              label="Decay"
              hint="Time value still in the open legs: earned (+) or paid (-) by expiry if spot holds"
              value={p ? <Money value={p.decay} pnl /> : '—'}
            />
          </div>
        </aside>
      </div>

      {!p && position.isPending && open && <StateMessage kind="loading">Pulling LTPs…</StateMessage>}

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={
          selected.length === openIds.length
            ? `Exit all ${openIds.length} open legs of trade #${t.id}?`
            : `Exit ${selected.length} of ${openIds.length} open legs?`
        }
        description="Closed at market, sold legs first so the hedges stay on longest. Any leg not selected stays open."
        confirmLabel="Exit positions"
        destructive
        pending={exitLegs.isPending}
        onConfirm={doExit}
      >
        <ul className="space-y-1 rounded-md border bg-panel/60 p-3 text-sm">
          {legs
            .filter((l) => selected.includes(l.id))
            .map((l) => (
              <li key={l.id} className="flex items-center gap-2">
                <Tag tone={l.side === 'SELL' ? 'loss' : 'profit'}>{l.side === 'SELL' ? 'BUY BACK' : 'SELL'}</Tag>
                <span className="num">{num(l.strike, 0)}</span> {l.option_type}
                <span className="num ml-auto text-muted-foreground">
                  {Math.abs(l.quantity)} @ ~{num(l.ltp)}
                </span>
              </li>
            ))}
        </ul>
      </ConfirmDialog>
    </section>
  )
}

function Figure({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="min-w-0 px-4 py-3 text-center">
      <div className="truncate text-xs text-muted-foreground">{label}</div>
      <div className="num mt-0.5 truncate font-semibold">{value}</div>
      {sub && <div className="truncate text-[10px] text-muted-foreground">{sub}</div>}
    </div>
  )
}

function Greek({ label, value, hint }: { label: string; value: ReactNode; hint: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2" title={hint}>
      <span className="text-muted-foreground">{label}</span>
      <span className="num font-semibold">{value}</span>
    </div>
  )
}
