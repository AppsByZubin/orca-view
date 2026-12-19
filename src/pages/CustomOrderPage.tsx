// Custom order: hand-pick legs off the option chain (here or on the Option
// Chain page), see the payoff, greeks, margin and risk checks priced live by
// ORCA, then place it as one trade.
import { Loader2, Minus, Plus, Send, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import {
  useAdjustCustom,
  useChain,
  useCustomPreview,
  useExpiries,
  useHealth,
  usePlaceCustom,
  useUnderlyings,
} from '@/api/hooks'
import type { CustomLegsRequest, CustomPreview, CustomTradeRequest, OptionQuote } from '@/api/types'
import { PayoffChart } from '@/components/charts'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Money, Panel, Pills, Segmented, Stat, StateMessage, Tag } from '@/components/common'
import { PickButtons, pickLeg, pickedSide } from '@/components/OrderPick'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import {
  clearBasket,
  removeLeg,
  setLegs,
  setTarget,
  updateLeg,
  useBasket,
  type BasketLeg,
} from '@/lib/basket'
import { dateTimeIST, expiryLabel, num, pct } from '@/lib/format'
import { cn } from '@/lib/utils'

export default function CustomOrderPage() {
  const health = useHealth()
  const universe = health.data?.universe ?? []
  const basket = useBasket()
  const sym = basket.underlying || universe[0] || 'NIFTY'
  const expiries = useExpiries(sym)
  const exp =
    basket.expiry && (expiries.data ?? []).includes(basket.expiry)
      ? basket.expiry
      : expiries.data?.[0]

  // Keep the stored order pointed at what is on screen (first visit, or an
  // expiry that has since rolled off).
  useEffect(() => {
    if (exp && (basket.underlying !== sym || basket.expiry !== exp)) setTarget(sym, exp)
  }, [sym, exp, basket.underlying, basket.expiry])

  const order: CustomLegsRequest | null = useMemo(
    () => (exp && basket.legs.length ? { underlying: sym, expiry: exp, legs: basket.legs } : null),
    [sym, exp, basket.legs],
  )
  const preview = useCustomPreview(order)
  // While a change re-prices, the last answer stays on screen, dimmed - but
  // only for the same underlying and expiry, and never placeable.
  const p =
    preview.data && order && preview.data.underlying === sym && preview.data.expiry === exp
      ? preview.data
      : undefined
  const stale = !!p && !!order && !samePricedLegs(p, order)
  const spec = useUnderlyings().data?.find((u) => u.symbol === sym)
  const step = spec?.strike_step
  const lotSize = spec?.lot_size

  return (
    <div className="space-y-4">
      <Panel bodyClassName="flex flex-wrap items-center gap-4">
        <Segmented
          value={sym}
          onChange={(u) => setTarget(u, '')}
          options={universe.map((u) => ({ value: u, label: u }))}
        />
        {expiries.data && (
          <Pills
            value={exp ?? ''}
            onChange={(d) => setTarget(sym, d)}
            options={expiries.data.map((d) => ({ value: d, label: expiryLabel(d) }))}
          />
        )}
        <div className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
          {p && (
            <span className="flex items-center gap-1.5">
              Spot <span className="num font-semibold text-foreground">{num(p.spot)}</span>
              {p.source === 'mock' && <Tag tone="warn">SIM</Tag>}· {p.dte} DTE · {dateTimeIST(p.ts)}
            </span>
          )}
          {basket.legs.length > 0 && (
            <Button size="xs" variant="ghost" onClick={clearBasket}>
              <Trash2 />
              Clear
            </Button>
          )}
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel title="Pick strikes" bodyClassName="p-0">
          {exp ? (
            <StrikePicker symbol={sym} expiry={exp} />
          ) : (
            <StateMessage kind="loading">Loading expiries…</StateMessage>
          )}
        </Panel>

        <div className="min-w-0 space-y-4">
          <Panel
            title={
              <span className="flex items-center gap-2">
                Legs{basket.legs.length ? ` (${basket.legs.length})` : ''}
                {p?.structure.name && !stale && (
                  <span className="font-normal text-muted-foreground">· {p.structure.name}</span>
                )}
                {(stale || preview.isFetching) && order && (
                  <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
                )}
              </span>
            }
            bodyClassName="p-0"
          >
            {basket.legs.length === 0 ? (
              <StateMessage kind="empty">
                Press <b className="text-profit">B</b> or <b className="text-loss">S</b> next to a
                strike to add a leg - here or on the Option Chain page.
              </StateMessage>
            ) : (
              <>
                <LegsTable legs={basket.legs} preview={p} step={step} />
                {order && <Adjusters order={order} preview={stale ? undefined : p} lotSize={lotSize} />}
              </>
            )}
          </Panel>

          {order && (
            <PreviewPanels
              order={order}
              preview={p}
              stale={stale}
              pending={preview.isPending || (preview.isFetching && !p)}
              error={preview.isError ? preview.error.message : undefined}
            />
          )}
        </div>
      </div>
    </div>
  )
}

/** The preview answers for exactly these legs (same contracts, sides and lots, in order). */
function samePricedLegs(p: CustomPreview, order: CustomLegsRequest): boolean {
  return (
    p.underlying === order.underlying &&
    p.expiry === order.expiry &&
    p.legs.length === order.legs.length &&
    p.legs.every((l, i) => {
      const o = order.legs[i]
      return (
        l.strike === o.strike &&
        l.option_type === o.option_type &&
        l.side === o.side &&
        l.lots === o.lots
      )
    })
  )
}

// ---- strike picker ----------------------------------------------------------
function StrikePicker({ symbol, expiry }: { symbol: string; expiry: string }) {
  const chain = useChain(symbol, expiry, 10)
  const basket = useBasket()
  const c = chain.data

  const rows = useMemo(() => {
    const map = new Map<number, { strike: number; ce?: OptionQuote; pe?: OptionQuote }>()
    for (const o of c?.options ?? []) {
      const r = map.get(o.strike) ?? { strike: o.strike }
      if (o.option_type === 'CE') r.ce = o
      else r.pe = o
      map.set(o.strike, r)
    }
    return [...map.values()].sort((a, b) => a.strike - b.strike)
  }, [c])

  if (chain.isPending) return <StateMessage kind="loading" />
  if (chain.isError) return <StateMessage kind="error">{chain.error.message}</StateMessage>

  const head = 'px-2 py-2 text-[10px] font-semibold tracking-wide uppercase text-muted-foreground'
  const cell = (q: OptionQuote | undefined, strike: number, type: 'CE' | 'PE') => {
    if (!q) return <td colSpan={3} />
    const picked = pickedSide(basket, symbol, expiry, strike, type)
    const buttons = (
      <td className="px-2 py-1">
        <PickButtons
          picked={picked}
          label={`${num(strike, 0)} ${type}`}
          onPick={(side) => pickLeg(symbol, expiry, strike, type, side)}
        />
      </td>
    )
    const iv = <td className="num px-2 py-1 text-muted-foreground">{pct(q.iv)}</td>
    const ltp = (
      <td
        className={cn('num px-2 py-1 font-semibold', picked && 'text-primary')}
        title={q.bid != null && q.ask != null ? `Bid ${num(q.bid)} · Ask ${num(q.ask)}` : undefined}
      >
        {num(q.ltp)}
      </td>
    )
    return type === 'CE' ? (
      <>
        {buttons}
        {iv}
        {ltp}
      </>
    ) : (
      <>
        {ltp}
        {iv}
        {buttons}
      </>
    )
  }

  return (
    <div className="max-h-[640px] overflow-auto">
      <table className="w-full text-[12.5px]">
        <thead className="sticky top-0 z-10 border-b bg-card">
          <tr>
            <th className={cn(head, 'text-left text-profit')}>Call</th>
            <th className={cn(head, 'text-left')}>IV</th>
            <th className={cn(head, 'text-left')}>LTP</th>
            <th className={cn(head, 'border-x bg-panel/60 text-center')}>Strike</th>
            <th className={cn(head, 'text-left')}>LTP</th>
            <th className={cn(head, 'text-left')}>IV</th>
            <th className={cn(head, 'text-left text-loss')}>Put</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const isAtm = c && r.strike === c.atm_strike
            return (
              <tr
                key={r.strike}
                className={cn(
                  'border-b last:border-0',
                  isAtm && 'outline outline-1 -outline-offset-1 outline-primary/60',
                )}
              >
                {cell(r.ce, r.strike, 'CE')}
                <td
                  className={cn(
                    'num border-x px-3 py-1 text-center font-semibold',
                    isAtm ? 'bg-primary/15 text-primary' : 'bg-panel/60',
                  )}
                >
                  {num(r.strike, 0)}
                </td>
                {cell(r.pe, r.strike, 'PE')}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ---- legs -------------------------------------------------------------------
function LegsTable({
  legs,
  preview,
  step,
}: {
  legs: BasketLeg[]
  preview?: CustomPreview
  step?: number
}) {
  // Move one leg a strike; refuse to land on a contract another leg holds.
  const moveStrike = (i: number, by: number) => {
    if (!step) return
    const strike = legs[i].strike + by * step
    if (legs.some((o, j) => j !== i && o.strike === strike && o.option_type === legs[i].option_type))
      return toast.error(`${num(strike, 0)} ${legs[i].option_type} is already a leg`)
    if (strike > 0) updateLeg(i, { strike })
  }
  const head = 'px-3 py-2 text-[10px] font-semibold tracking-wide uppercase text-muted-foreground'
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[620px] text-[13px]">
        <thead className="border-b">
          <tr>
            <th className={cn(head, 'text-left')}>Side</th>
            <th className={cn(head, 'text-left')}>Strike</th>
            <th className={cn(head, 'text-center')}>Lots</th>
            <th className={cn(head, 'text-right')}>Qty</th>
            <th className={cn(head, 'text-right')} title="Sells at bid, buys at ask; LTP when there is no quote">
              Price (est.)
            </th>
            <th className={cn(head, 'text-right')}>LTP</th>
            <th className={cn(head, 'text-right')}>IV</th>
            <th className={cn(head, 'text-right')}>Δ</th>
            <th className={head} />
          </tr>
        </thead>
        <tbody>
          {legs.map((l, i) => {
            // By contract, not position: a stale preview may predate this leg's strike.
            const q = preview?.legs.find(
              (x) => x.strike === l.strike && x.option_type === l.option_type,
            )
            return (
              <tr key={`${l.strike}${l.option_type}`} className="border-b last:border-0">
                <td className="px-3 py-1.5">
                  <button
                    type="button"
                    onClick={() => updateLeg(i, { side: l.side === 'BUY' ? 'SELL' : 'BUY' })}
                    title="Switch buy / sell"
                  >
                    <Tag tone={l.side === 'SELL' ? 'loss' : 'profit'}>{l.side}</Tag>
                  </button>
                </td>
                <td className="px-3 py-1.5">
                  <div className="flex items-center gap-1">
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      onClick={() => moveStrike(i, -1)}
                      disabled={!step}
                      aria-label={`${num(l.strike, 0)} ${l.option_type}: one strike down`}
                    >
                      <Minus />
                    </Button>
                    <span className="num w-14 text-center font-semibold">{num(l.strike, 0)}</span>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      onClick={() => moveStrike(i, 1)}
                      disabled={!step}
                      aria-label={`${num(l.strike, 0)} ${l.option_type}: one strike up`}
                    >
                      <Plus />
                    </Button>
                    <span className="ml-1">{l.option_type}</span>
                  </div>
                </td>
                <td className="px-3 py-1.5">
                  <div className="flex items-center justify-center gap-1">
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      onClick={() => updateLeg(i, { lots: l.lots - 1 })}
                      disabled={l.lots <= 1}
                      aria-label="One lot fewer"
                    >
                      <Minus />
                    </Button>
                    <span className="num w-6 text-center font-semibold">{l.lots}</span>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      onClick={() => updateLeg(i, { lots: l.lots + 1 })}
                      disabled={l.lots >= 100}
                      aria-label="One lot more"
                    >
                      <Plus />
                    </Button>
                  </div>
                </td>
                <td className="num px-3 py-1.5 text-right text-muted-foreground">
                  {q ? l.lots * q.lot_size : '—'}
                </td>
                <td className="num px-3 py-1.5 text-right font-semibold">{q ? num(q.price) : '—'}</td>
                <td className="num px-3 py-1.5 text-right">{q ? num(q.ltp) : '—'}</td>
                <td className="num px-3 py-1.5 text-right">{q ? pct(q.iv) : '—'}</td>
                <td className="num px-3 py-1.5 text-right">{q ? num(q.delta) : '—'}</td>
                <td className="px-2 py-1.5 text-right">
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    onClick={() => removeLeg(i)}
                    aria-label={`Remove ${num(l.strike, 0)} ${l.option_type}`}
                  >
                    <X />
                  </Button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ---- shift / width / hedge -------------------------------------------------------
type Move = 'shift' | 'width' | 'hedge' | 'lots'

/**
 * Size the whole position (lots, ratios kept), move it (shift), the sold
 * strikes apart or together (width), or the bought hedges (hedge), one strike
 * per click. The server
 * works out the new strikes and checks they are listed; the payoff then
 * re-prices on its own because the legs changed.
 */
function Adjusters({
  order,
  preview: p,
  lotSize,
}: {
  order: CustomLegsRequest
  preview?: CustomPreview
  lotSize?: number
}) {
  const adjust = useAdjustCustom()
  const s = p?.structure
  const move = (what: Move, by: number) =>
    adjust.mutate(
      { ...order, shift: 0, width: 0, hedge: 0, lots: 0, [what]: by },
      {
        onSuccess: (r) => setLegs(r.legs),
        onError: (e) => toast.error(e.message),
      },
    )
  const busy = adjust.isPending || !p
  const units = s?.multiplier ?? 1
  const item = (
    what: Move,
    label: string,
    value: string,
    enabled: boolean,
    hint: string,
    canDown = true,
    sub?: string,
  ) => (
    <div className="flex items-center gap-2" title={hint}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex items-center rounded-md border bg-panel">
        <Button
          size="icon-xs"
          variant="ghost"
          disabled={busy || !enabled || !canDown}
          onClick={() => move(what, -1)}
          aria-label={`${label} down`}
        >
          <Minus />
        </Button>
        <span className="num w-12 text-center text-sm font-semibold">{value}</span>
        <Button
          size="icon-xs"
          variant="ghost"
          disabled={busy || !enabled}
          onClick={() => move(what, 1)}
          aria-label={`${label} up`}
        >
          <Plus />
        </Button>
      </div>
      {sub && <span className="num text-[11px] text-muted-foreground">{sub}</span>}
    </div>
  )
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t px-3 py-2.5">
      {item(
        'lots',
        'Lots',
        String(units),
        true,
        'Lots for the whole position; ratios are kept (a 1x2 becomes 2x4)',
        units > 1,
        lotSize ? `${units * lotSize} qty` : undefined,
      )}
      {item('shift', 'Shift', '-', true, 'Move every leg one strike up or down')}
      {item(
        'width',
        'Width',
        s?.width != null ? num(s.width, 0) : '-',
        !!s?.can_width,
        'Distance between the sold put and the sold call; each click moves both one strike, the hedges follow',
      )}
      {item(
        'hedge',
        'Hedge',
        s?.hedge != null ? num(s.hedge, 0) : '-',
        !!s?.can_hedge,
        'Distance from each sold leg to the hedge bought against it; each click moves the hedges one strike',
      )}
    </div>
  )
}

// ---- payoff, risk and placing --------------------------------------------------
function PreviewPanels({
  order,
  preview: p,
  stale,
  pending,
  error,
}: {
  order: CustomLegsRequest
  preview?: CustomPreview
  stale: boolean
  pending: boolean
  error?: string
}) {
  if (error) return <Panel><StateMessage kind="error">{error}</StateMessage></Panel>
  if (!p) return <Panel>{pending ? <StateMessage kind="loading">Pricing…</StateMessage> : null}</Panel>

  const credit = p.net_credit >= 0
  return (
    <div className={cn('space-y-4 transition-opacity', stale && 'pointer-events-none opacity-50')}>
      <Panel
        title={
          <span className="flex items-center gap-2">
            Payoff
            {stale && <span className="font-normal text-muted-foreground">recalculating…</span>}
          </span>
        }
        bodyClassName="space-y-4"
      >
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <Stat
            label={credit ? 'Net credit' : 'Net debit'}
            value={<Money value={Math.abs(p.net_credit)} className={credit ? 'text-profit' : 'text-loss'} />}
          />
          <Stat
            label="Max profit"
            value={p.max_profit == null ? <span className="text-profit">Unlimited</span> : <Money value={p.max_profit} pnl />}
          />
          <Stat
            label="Max loss"
            value={p.max_loss == null ? <span className="text-loss">Unlimited</span> : <Money value={p.max_loss} pnl />}
          />
          <Stat
            label="Breakevens"
            className={cn(p.breakevens.length > 2 && 'col-span-2')}
            value={
              <span className="text-sm">
                {p.breakevens.length ? p.breakevens.map((b) => num(b, 0)).join(' / ') : '—'}
              </span>
            }
          />
          <Stat
            label="Prob. of profit"
            value={p.prob_of_profit == null ? '—' : pct(p.prob_of_profit)}
          />
          <Stat label="Margin (est.)" value={<Money value={p.margin_estimate} compact />} />
          <Stat label="Net Δ" value={num(p.net_delta, 1)} sub="underlying units" />
          <Stat label="Θ / day" value={<Money value={p.net_theta} pnl />} />
          <Stat label="Vega" value={<Money value={p.net_vega} />} sub="per IV point" />
          <Stat label="Γ" value={num(p.net_gamma, 4)} />
        </div>
        <PayoffChart
          curve={p.curve as [number, number][]}
          today={p.curve_today as [number, number][]}
          spot={p.spot}
          breakevens={p.breakevens.length <= 4 ? p.breakevens : []}
          height={260}
        />
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-5 bg-profit" /> At expiry
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-5 border-t-2 border-dashed border-primary" /> Today
            (Black-Scholes at each leg&apos;s IV)
          </span>
          <span>Dashed amber lines mark breakevens. Prices are estimates; entry fills at market.</span>
        </p>
      </Panel>

      <PlacePanel order={order} preview={p} disabled={stale} />
    </div>
  )
}

function PlacePanel({
  order,
  preview: p,
  disabled,
}: {
  order: CustomLegsRequest
  preview: CustomPreview
  disabled: boolean
}) {
  const health = useHealth()
  const place = usePlaceCustom()
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState<'place' | 'draft' | null>(null)
  const [autoExit, setAutoExit] = useState(false)
  const [stop, setStop] = useState('')
  const [targetAmt, setTargetAmt] = useState('')
  const [notes, setNotes] = useState('')

  const gateway = String(health.data?.gateway.gateway ?? '?')
  const live = Boolean(health.data?.gateway.live)
  const amount = (v: string) => (Number(v) > 0 ? Number(v) : null)

  const submit = (placeNow: boolean) => {
    const body: CustomTradeRequest = {
      ...order,
      place: placeNow,
      auto_exit: autoExit,
      notes: notes.trim() || null,
      stop_loss_amount: amount(stop),
      target_amount: amount(targetAmt),
    }
    place.mutate(body, {
      onSuccess: (t) => {
        setConfirm(null)
        clearBasket()
        toast.success(
          placeNow ? `Trade #${t.id} placed (${t.status})` : `Trade #${t.id} saved as a draft`,
          { action: { label: 'View', onClick: () => navigate(`/positions?trade=${t.id}`) } },
        )
      },
      onError: (e) => toast.error(e.message, { duration: 8000 }),
    })
  }

  return (
    <Panel title="Place" bodyClassName="space-y-4">
      {p.violations.length > 0 && (
        <ul className="space-y-1 rounded-md border border-loss/40 bg-loss/10 p-3 text-xs text-loss">
          {p.violations.map((v) => (
            <li key={v}>✕ {v}</li>
          ))}
        </ul>
      )}
      {p.warnings.length > 0 && (
        <ul className="space-y-1 rounded-md border border-warn/40 bg-warn/10 p-3 text-xs text-warn">
          {p.warnings.map((w) => (
            <li key={w}>! {w}</li>
          ))}
        </ul>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-xs text-muted-foreground">
          Stop loss (₹)
          <Input inputMode="decimal" placeholder="default" value={stop} onChange={(e) => setStop(e.target.value)} />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          Target (₹)
          <Input inputMode="decimal" placeholder="default" value={targetAmt} onChange={(e) => setTargetAmt(e.target.value)} />
        </label>
        <label className="space-y-1 text-xs text-muted-foreground">
          Notes
          <Input placeholder="optional" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={autoExit} onCheckedChange={setAutoExit} />
          Auto-exit on stop / target
        </label>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" disabled={disabled || !p.can_place} onClick={() => setConfirm('draft')}>
            Save draft
          </Button>
          <Button size="sm" disabled={disabled || !p.can_place} onClick={() => setConfirm('place')}>
            <Send />
            Place order
          </Button>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Stop and target default to ORCA&apos;s multiples of the entry credit or debit. Orders go to the{' '}
        <b>{gateway}</b> gateway{live ? ' - LIVE, real money' : ''}.
      </p>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === 'draft' ? 'Save custom trade as a draft?' : 'Place custom trade?'}
        description={
          confirm === 'draft'
            ? 'Nothing is sent to the broker; enter it later from Positions.'
            : `Sends ${order.legs.length} leg(s) as a market basket to the ${gateway} gateway${live ? ' (LIVE)' : ''}.`
        }
        confirmLabel={confirm === 'draft' ? 'Save draft' : 'Place order'}
        destructive={live && confirm === 'place'}
        pending={place.isPending}
        onConfirm={() => submit(confirm === 'place')}
      >
        <div className="space-y-1 rounded-md border bg-panel/60 p-3 text-sm">
          <div className="text-xs text-muted-foreground">
            {order.underlying} · {expiryLabel(order.expiry, true)}
          </div>
          {p.legs.map((l) => (
            <div key={`${l.strike}${l.option_type}`} className="flex items-center gap-2">
              <Tag tone={l.side === 'SELL' ? 'loss' : 'profit'}>{l.side}</Tag>
              <span className="num">{num(l.strike, 0)}</span> {l.option_type}
              <span className="num ml-auto text-muted-foreground">
                {l.lots} × {l.lot_size} @ ~{num(l.price)}
              </span>
            </div>
          ))}
          <div className="flex justify-between border-t pt-1 text-xs">
            <span>{p.net_credit >= 0 ? 'Net credit' : 'Net debit'} (est.)</span>
            <Money value={Math.abs(p.net_credit)} />
          </div>
        </div>
      </ConfirmDialog>
    </Panel>
  )
}
