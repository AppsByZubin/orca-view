// Option chain: calls | strike | puts, ATM row highlighted, in-the-money side
// shaded, OI drawn as bars. Refreshes every 15 seconds.
import { ArrowRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useChain, useExpiries, useHealth } from '@/api/hooks'
import type { OptionQuote } from '@/api/types'
import { Panel, Pills, Segmented, Stat, StateMessage } from '@/components/common'
import { PickButtons, pickLeg, pickedSide } from '@/components/OrderPick'
import { Button } from '@/components/ui/button'
import { useBasket, type OrderSide } from '@/lib/basket'
import { compact, dateTimeIST, expiryLabel, num, pct } from '@/lib/format'
import { cn } from '@/lib/utils'

type Row = { strike: number; ce?: OptionQuote; pe?: OptionQuote }

export default function ChainPage() {
  const health = useHealth()
  const universe = health.data?.universe ?? []
  const [symbol, setSymbol] = useState<string>('')
  const sym = symbol || universe[0] || 'NIFTY'
  const expiries = useExpiries(sym)
  const [expiry, setExpiry] = useState<string>('')
  const [strikes, setStrikes] = useState('12')

  const exp = expiry || expiries.data?.[0]
  const chain = useChain(sym, exp, Number(strikes))
  const c = chain.data

  const { rows, maxOi, pcr, ceOi, peOi } = useMemo(() => {
    const map = new Map<number, Row>()
    for (const o of c?.options ?? []) {
      const r = map.get(o.strike) ?? { strike: o.strike }
      if (o.option_type === 'CE') r.ce = o
      else r.pe = o
      map.set(o.strike, r)
    }
    const rows = [...map.values()].sort((a, b) => a.strike - b.strike)
    const ceOi = rows.reduce((a, r) => a + (r.ce?.oi ?? 0), 0)
    const peOi = rows.reduce((a, r) => a + (r.pe?.oi ?? 0), 0)
    const maxOi = Math.max(1, ...rows.flatMap((r) => [r.ce?.oi ?? 0, r.pe?.oi ?? 0]))
    return { rows, maxOi, ceOi, peOi, pcr: ceOi ? peOi / ceOi : null }
  }, [c])

  return (
    <div className="space-y-4">
      <Panel bodyClassName="space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          <Segmented
            value={sym}
            onChange={(s) => {
              setSymbol(s)
              setExpiry('') // back to the new underlying's nearest expiry
            }}
            options={universe.map((u) => ({ value: u, label: u }))}
          />
          {expiries.data && (
            <Pills
              value={exp ?? ''}
              onChange={setExpiry}
              options={expiries.data.map((d) => ({ value: d, label: expiryLabel(d) }))}
            />
          )}
          <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
            Strikes each side
            <Segmented
              value={strikes}
              onChange={setStrikes}
              options={['8', '12', '20'].map((v) => ({ value: v, label: v }))}
            />
          </div>
        </div>

        {c && (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
            <Stat label="Spot" value={num(c.spot)} />
            <Stat label="ATM strike" value={num(c.atm_strike, 0)} />
            <Stat label="ATM IV" value={pct(c.atm_iv)} />
            <Stat label="Days to expiry" value={c.dte} />
            <Stat label="PCR (OI)" value={pcr == null ? '—' : pcr.toFixed(2)} />
            <Stat label="Call / Put OI" value={`${compact(ceOi)} / ${compact(peOi)}`} />
            <Stat
              label="Updated"
              value={<span className="text-sm">{dateTimeIST(c.ts)}</span>}
              sub={`source: ${c.source}`}
            />
          </div>
        )}
      </Panel>

      <Panel bodyClassName="p-0 overflow-x-auto">
        {chain.isPending ? (
          <StateMessage kind="loading" />
        ) : chain.isError ? (
          <StateMessage kind="error">{chain.error.message}</StateMessage>
        ) : (
          <ChainTable
            rows={rows}
            spot={c!.spot}
            atm={c!.atm_strike}
            maxOi={maxOi}
            symbol={sym}
            expiry={c!.expiry}
          />
        )}
      </Panel>

      <OrderBar />
    </div>
  )
}

/** Shown while a custom order has legs: what is in it, and the way to it. */
function OrderBar() {
  const basket = useBasket()
  if (!basket.legs.length) return null
  return (
    <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-primary/40 bg-card px-4 py-2.5 text-sm shadow-lg">
      <span className="font-semibold">Custom order</span>
      <span className="text-muted-foreground">
        {basket.underlying} {expiryLabel(basket.expiry)} ·{' '}
        {basket.legs
          .map((l) => `${l.side === 'BUY' ? 'B' : 'S'} ${num(l.strike, 0)}${l.option_type}${l.lots > 1 ? ` ×${l.lots}` : ''}`)
          .join(', ')}
      </span>
      <Button asChild size="sm" className="ml-auto">
        <Link to="/orders/custom">
          Payoff &amp; place
          <ArrowRight />
        </Link>
      </Button>
    </div>
  )
}

const CE_COLS = ['OI', 'OI chg', 'Volume', 'IV', 'Δ', 'Θ', 'LTP'] as const

function ChainTable({
  rows,
  spot,
  atm,
  maxOi,
  symbol,
  expiry,
}: {
  rows: Row[]
  spot: number
  atm: number
  maxOi: number
  symbol: string
  expiry: string
}) {
  const basket = useBasket()
  const pick = (q: OptionQuote | undefined) =>
    q && {
      picked: pickedSide(basket, symbol, expiry, q.strike, q.option_type as 'CE' | 'PE'),
      onPick: (side: OrderSide) =>
        pickLeg(symbol, expiry, q.strike, q.option_type as 'CE' | 'PE', side),
    }
  const head = 'px-2 py-2 text-[10px] font-semibold tracking-wide uppercase text-muted-foreground'
  return (
    <table className="w-full min-w-[1000px] text-[12.5px]">
      <thead className="sticky top-0 border-b bg-card">
        <tr>
          <th colSpan={7} className="py-2 text-center text-xs font-bold text-profit">
            CALLS
          </th>
          <th className="border-x bg-panel/60" />
          <th colSpan={7} className="py-2 text-center text-xs font-bold text-loss">
            PUTS
          </th>
        </tr>
        <tr className="border-t">
          {CE_COLS.map((h) => (
            <th key={`ce-${h}`} className={cn(head, 'text-right')}>
              {h}
            </th>
          ))}
          <th className={cn(head, 'border-x bg-panel/60 text-center')}>Strike</th>
          {[...CE_COLS].reverse().map((h) => (
            <th key={`pe-${h}`} className={cn(head, 'text-left')}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const isAtm = r.strike === atm
          const ceItm = r.strike < spot
          const peItm = r.strike > spot
          return (
            <tr
              key={r.strike}
              className={cn('group border-b last:border-0', isAtm && 'outline outline-1 -outline-offset-1 outline-primary/60')}
            >
              <Side q={r.ce} itm={ceItm} maxOi={maxOi} align="right" pick={pick(r.ce)} />
              <td
                className={cn(
                  'num border-x px-3 py-1.5 text-center font-semibold',
                  isAtm ? 'bg-primary/15 text-primary' : 'bg-panel/60',
                )}
              >
                {num(r.strike, 0)}
              </td>
              <Side q={r.pe} itm={peItm} maxOi={maxOi} align="left" pick={pick(r.pe)} />
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function Side({
  q,
  itm,
  maxOi,
  align,
  pick,
}: {
  q?: OptionQuote
  itm: boolean
  maxOi: number
  align: 'left' | 'right'
  pick?: { picked?: OrderSide; onPick: (side: OrderSide) => void }
}) {
  const base = cn('num px-2 py-1.5', align === 'right' ? 'text-right' : 'text-left', itm && 'bg-warn/[0.06]')
  if (!q) return <td colSpan={7} className={base} />
  const isCall = q.option_type === 'CE'
  const oiCell = (
    <td key="oi" className={cn(base, 'relative w-28')}>
      <div
        className={cn(
          'absolute inset-y-1 rounded-sm opacity-25',
          isCall ? 'right-1 bg-profit' : 'left-1 bg-loss',
        )}
        style={{ width: `${(q.oi / maxOi) * 90}%` }}
      />
      <span className="relative">{compact(q.oi)}</span>
    </td>
  )
  const cells = [
    oiCell,
    <td key="chg" className={cn(base, q.oi_change > 0 ? 'text-profit' : q.oi_change < 0 ? 'text-loss' : '')}>
      {q.oi_change > 0 ? '+' : ''}
      {compact(q.oi_change)}
    </td>,
    <td key="vol" className={base}>{compact(q.volume)}</td>,
    <td key="iv" className={base}>{pct(q.iv)}</td>,
    <td key="d" className={base}>{num(q.delta)}</td>,
    <td key="t" className={base}>{num(q.theta)}</td>,
    <td
      key="ltp"
      className={cn(base, 'font-semibold')}
      title={q.bid != null && q.ask != null ? `Bid ${num(q.bid)} · Ask ${num(q.ask)}` : undefined}
    >
      <span className={cn('inline-flex items-center gap-1.5', isCall && 'flex-row-reverse')}>
        {num(q.ltp)}
        {pick && (
          // Faint until the row is hovered, so the chain stays readable.
          <PickButtons
            picked={pick.picked}
            onPick={pick.onPick}
            label={`${num(q.strike, 0)} ${q.option_type}`}
            className={cn(!pick.picked && 'opacity-30 group-hover:opacity-100 focus-within:opacity-100')}
          />
        )}
      </span>
    </td>,
  ]
  return <>{align === 'right' ? cells : cells.reverse()}</>
}
