// Orders: every order ORCA sent to the gateway (paper or Kite), newest first.
// The date range is fetched from the API; status, purpose and search filter the
// loaded rows. ?trade=12 narrows the book to one trade (linked from Positions).
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useOrders, type OrderQuery } from '@/api/hooks'
import type { Order } from '@/api/types'
import { Money, Panel, Pills, Segmented, Stat, StateMessage, Tag } from '@/components/common'
import { Input } from '@/components/ui/input'
import { addDays, dateTimeIST, expiryLabel, num, pct, timeIST, todayIST } from '@/lib/format'
import { cn } from '@/lib/utils'

type Range = 'today' | '7d' | '30d' | 'all'
type StatusFilter = 'ALL' | 'COMPLETE' | 'PENDING' | 'REJECTED' | 'CANCELLED'
type PurposeFilter = 'ALL' | 'ENTRY' | 'EXIT' | 'SL' | 'ADJUST'

const RANGE_DAYS: Record<Exclude<Range, 'all'>, number> = { today: 0, '7d': 6, '30d': 29 }

function rangeQuery(range: Range): Pick<OrderQuery, 'start' | 'end'> {
  if (range === 'all') return {}
  const today = todayIST()
  return { start: addDays(today, -RANGE_DAYS[range]), end: today }
}

function orderTone(status: string): 'profit' | 'warn' | 'loss' | 'muted' {
  switch (status) {
    case 'COMPLETE':
      return 'profit'
    case 'PENDING':
      return 'warn'
    case 'REJECTED':
      return 'loss'
    default:
      return 'muted'
  }
}

/** Traded value: what actually filled, at the average fill price. */
const filledValue = (o: Order) => (o.average_price ?? 0) * o.filled_quantity

export default function OrdersPage() {
  const [params, setParams] = useSearchParams()
  const tradeId = Number(params.get('trade')) || undefined
  // A trade's orders can span days, so a trade filter defaults to all dates.
  const [range, setRange] = useState<Range>(tradeId ? 'all' : 'today')
  const [status, setStatus] = useState<StatusFilter>('ALL')
  const [purpose, setPurpose] = useState<PurposeFilter>('ALL')
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<number | null>(null)

  const orders = useOrders({ ...rangeQuery(range), trade_id: tradeId })
  const all = useMemo(() => orders.data ?? [], [orders.data])

  const byPurpose = all.filter((o) => purpose === 'ALL' || o.purpose === purpose)
  const q = query.trim().toLowerCase()
  const visible = byPurpose.filter(
    (o) =>
      (status === 'ALL' || o.status === status) &&
      (!q ||
        [
          o.tradingsymbol,
          o.underlying,
          o.leg,
          o.broker_order_id,
          o.client_order_id,
          o.exchange_order_id,
          o.tag,
          o.trade_id != null ? `#${o.trade_id}` : '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(q)),
  )
  const count = (s: StatusFilter) =>
    byPurpose.filter((o) => s === 'ALL' || o.status === s).length

  const clearTrade = () =>
    setParams(
      (p) => {
        p.delete('trade')
        return p
      },
      { replace: true },
    )

  return (
    <div className="space-y-4">
      <Panel
        title={
          <span className="flex items-center gap-2">
            Orders
            {tradeId && (
              <button
                type="button"
                onClick={clearTrade}
                className="inline-flex items-center gap-1 rounded-md border border-primary/60 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary"
                title="Show orders of every trade"
              >
                Trade #{tradeId}
                <X className="size-3" />
              </button>
            )}
          </span>
        }
        actions={
          <Segmented
            value={range}
            onChange={setRange}
            options={[
              { value: 'today', label: 'Today' },
              { value: '7d', label: '7D' },
              { value: '30d', label: '30D' },
              { value: 'all', label: 'All' },
            ]}
          />
        }
        bodyClassName="p-0"
      >
        <Summary orders={byPurpose} />

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3">
          <Pills
            value={status}
            onChange={setStatus}
            options={(['ALL', 'COMPLETE', 'PENDING', 'REJECTED', 'CANCELLED'] as const).map(
              (s) => ({
                value: s,
                label: (
                  <>
                    {s === 'ALL' ? 'All' : s.charAt(0) + s.slice(1).toLowerCase()}{' '}
                    <span className="num opacity-70">{count(s)}</span>
                  </>
                ),
              }),
            )}
          />
          <Segmented
            value={purpose}
            onChange={setPurpose}
            options={[
              { value: 'ALL', label: 'All' },
              { value: 'ENTRY', label: 'Entry' },
              { value: 'EXIT', label: 'Exit' },
              { value: 'SL', label: 'SL' },
              { value: 'ADJUST', label: 'Adjust' },
            ]}
          />
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Symbol, order id, tag, #trade"
              className="h-8 pl-8 text-xs"
              aria-label="Search orders"
            />
          </div>
        </div>

        {orders.isPending ? (
          <StateMessage kind="loading" />
        ) : orders.isError ? (
          <StateMessage kind="error">{orders.error.message}</StateMessage>
        ) : visible.length === 0 ? (
          <StateMessage kind="empty">
            {all.length === 0
              ? range === 'today'
                ? 'No orders today'
                : 'No orders in this period'
              : 'No orders match these filters'}
          </StateMessage>
        ) : (
          <OrderTable
            orders={visible}
            expanded={expanded}
            onToggle={(id) => setExpanded((cur) => (cur === id ? null : id))}
            showDate={range !== 'today'}
          />
        )}
      </Panel>
    </div>
  )
}

function Summary({ orders }: { orders: Order[] }) {
  const done = orders.filter((o) => o.status === 'COMPLETE')
  const pending = orders.filter((o) => o.status === 'PENDING').length
  const failed = orders.filter((o) => o.status === 'REJECTED' || o.status === 'CANCELLED').length
  const bought = done
    .filter((o) => o.transaction_type === 'BUY')
    .reduce((sum, o) => sum + filledValue(o), 0)
  const sold = done
    .filter((o) => o.transaction_type === 'SELL')
    .reduce((sum, o) => sum + filledValue(o), 0)
  const settled = done.length + failed
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-b px-4 py-4 sm:grid-cols-3 xl:grid-cols-6">
      <Stat label="Orders" value={orders.length} sub={orders[0] && `Last ${dateTimeIST(orders[0].placed_at)}`} />
      <Stat
        label="Filled"
        value={done.length}
        sub={settled ? `${pct(done.length / settled, 0)} fill rate` : undefined}
      />
      <Stat
        label="Pending"
        value={<span className={pending ? 'text-warn' : undefined}>{pending}</span>}
      />
      <Stat
        label="Rejected / cancelled"
        value={<span className={failed ? 'text-loss' : undefined}>{failed}</span>}
      />
      <Stat label="Bought" value={<Money value={bought} compact />} sub="premium paid" />
      <Stat label="Sold" value={<Money value={sold} compact />} sub="premium received" />
    </div>
  )
}

const TH = 'px-3 py-2 font-semibold'

function OrderTable({
  orders,
  expanded,
  onToggle,
  showDate,
}: {
  orders: Order[]
  expanded: number | null
  onToggle: (id: number) => void
  showDate: boolean
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[960px] text-sm">
        <thead className="border-b bg-panel/60 text-[10px] tracking-wide text-muted-foreground uppercase">
          <tr>
            <th className="w-8" />
            <th className={cn(TH, 'text-left')}>Time</th>
            <th className={cn(TH, 'text-left')}>Instrument</th>
            <th className={cn(TH, 'text-left')}>Side</th>
            <th className={cn(TH, 'text-left')}>Purpose</th>
            <th className={cn(TH, 'text-left')}>Type</th>
            <th className={cn(TH, 'text-right')}>Qty</th>
            <th className={cn(TH, 'text-right')}>Avg price</th>
            <th className={cn(TH, 'text-right')}>Value</th>
            <th className={cn(TH, 'text-left')}>Status</th>
            <th className={cn(TH, 'text-left')}>Trade</th>
            <th className={cn(TH, 'text-left')}>Order id</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => {
            const open = expanded === o.id
            const partial = o.filled_quantity > 0 && o.filled_quantity < o.quantity
            return (
              <Fragment key={o.id}>
                <tr
                  onClick={() => onToggle(o.id)}
                  className={cn(
                    'cursor-pointer border-b hover:bg-accent/40',
                    open && 'bg-accent/30',
                  )}
                  aria-expanded={open}
                >
                  <td className="pl-3 text-muted-foreground">
                    {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                  </td>
                  <td className="num px-3 py-2 whitespace-nowrap">
                    {showDate ? dateTimeIST(o.placed_at) : timeIST(o.placed_at, true)}
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-medium">{o.tradingsymbol || '—'}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {o.exchange}
                      {o.expiry && ` · ${expiryLabel(o.expiry)}`}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <Tag tone={o.transaction_type === 'BUY' ? 'profit' : 'loss'}>
                      {o.transaction_type}
                    </Tag>
                  </td>
                  <td className="px-3 py-2">
                    <Tag tone={o.purpose === 'ENTRY' ? 'primary' : 'muted'}>{o.purpose}</Tag>
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {o.order_type} · {o.product}
                  </td>
                  <td className="num px-3 py-2 text-right whitespace-nowrap">
                    <span className={cn(partial && 'text-warn')}>{o.filled_quantity}</span>
                    <span className="text-muted-foreground"> / {o.quantity}</span>
                  </td>
                  <td className="num px-3 py-2 text-right">{num(o.average_price)}</td>
                  <td className="px-3 py-2 text-right">
                    {o.filled_quantity ? <Money value={filledValue(o)} /> : '—'}
                  </td>
                  <td className="px-3 py-2">
                    <Tag tone={orderTone(o.status)}>{o.status}</Tag>
                  </td>
                  <td className="px-3 py-2">
                    {o.trade_id != null ? (
                      <Link
                        to={`/positions?trade=${o.trade_id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="num text-primary hover:underline"
                        title={o.strategy_id ?? undefined}
                      >
                        #{o.trade_id}
                      </Link>
                    ) : (
                      '—'
                    )}
                    {o.underlying && (
                      <div className="text-[11px] text-muted-foreground">{o.underlying}</div>
                    )}
                  </td>
                  <td
                    className="num max-w-[180px] truncate px-3 py-2 text-xs text-muted-foreground"
                    title={o.broker_order_id ?? undefined}
                  >
                    {o.broker_order_id ?? '—'}
                  </td>
                </tr>
                {open && (
                  <tr className="border-b bg-panel/40">
                    <td />
                    <td colSpan={11} className="px-3 py-4">
                      <OrderDetail order={o} />
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function OrderDetail({ order: o }: { order: Order }) {
  const fields: [string, string | number | null][] = [
    ['Placed', dateTimeIST(o.placed_at)],
    ['Account', o.account ? `${o.account} (${o.gateway})` : o.gateway],
    ['Leg', o.leg],
    ['Strategy', o.strategy_id],
    ['Limit price', o.price != null ? num(o.price) : null],
    ['Trigger price', o.trigger_price != null ? num(o.trigger_price) : null],
    ['Broker order id', o.broker_order_id],
    ['Exchange order id', o.exchange_order_id],
    ['Client order id', o.client_order_id],
    ['Tag', o.tag],
    ['Parent order', o.parent_order_id != null ? `#${o.parent_order_id}` : null],
    ['Row id', o.id],
  ]
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
      <div className="space-y-3">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2">
          {fields.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="num truncate" title={v != null ? String(v) : undefined}>
                {v ?? '—'}
              </dd>
            </div>
          ))}
        </dl>
        {o.message && (
          <div
            className={cn(
              'rounded-md border px-3 py-2 text-xs',
              o.status === 'REJECTED' ? 'border-loss/40 text-loss' : 'text-muted-foreground',
            )}
          >
            {o.message}
          </div>
        )}
      </div>
      <div className="rounded-md border bg-card">
        <div className="border-b px-3 py-2 text-xs font-semibold">
          Fills <span className="num text-muted-foreground">{o.fills.length}</span>
        </div>
        {o.fills.length === 0 ? (
          <div className="px-3 py-3 text-xs text-muted-foreground">No fills recorded</div>
        ) : (
          <table className="w-full text-xs">
            <thead className="text-[10px] tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-3 py-1.5 text-left font-semibold">Time</th>
                <th className="px-3 py-1.5 text-right font-semibold">Qty</th>
                <th className="px-3 py-1.5 text-right font-semibold">Price</th>
                <th className="px-3 py-1.5 text-left font-semibold">Fill id</th>
              </tr>
            </thead>
            <tbody>
              {o.fills.map((f) => (
                <tr key={f.id} className="border-t">
                  <td className="num px-3 py-1.5">{timeIST(f.ts, true)}</td>
                  <td className="num px-3 py-1.5 text-right">{f.qty}</td>
                  <td className="num px-3 py-1.5 text-right">{num(f.price)}</td>
                  <td className="num max-w-[120px] truncate px-3 py-1.5 text-muted-foreground" title={f.fill_id ?? undefined}>
                    {f.fill_id ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
