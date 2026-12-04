// Probability model: where the options market says the underlying expires.
// Zero-drift lognormal at implied vol - the same model behind every candidate's
// probability of profit on the Scanner.
import { useState } from 'react'
import { useExpiries, useHealth, useProbability } from '@/api/hooks'
import type { StrikeProbability } from '@/api/types'
import { ProbabilityChart } from '@/components/charts'
import { Meter, Panel, Pills, Segmented, Stat, StateMessage } from '@/components/common'
import { dateTimeIST, expiryLabel, num, pct } from '@/lib/format'
import { cn } from '@/lib/utils'

const p = (v: number) => `${(v * 100).toFixed(1)}%`

export default function ProbabilityPage() {
  const health = useHealth()
  const universe = health.data?.universe ?? []
  const [symbol, setSymbol] = useState('')
  const sym = symbol || universe[0] || 'NIFTY'
  const expiries = useExpiries(sym)
  const [expiry, setExpiry] = useState('')
  const [strikes, setStrikes] = useState('12')
  const exp = expiry || expiries.data?.[0]
  const q = useProbability(sym, exp, Number(strikes))
  const d = q.data

  const oneSigma = d?.ranges.find((r) => r.sigmas === 1)
  const movePts = oneSigma ? (oneSigma.upper - oneSigma.lower) / 2 : null

  return (
    <div className="space-y-4">
      <Panel bodyClassName="space-y-4">
        <div className="flex flex-wrap items-center gap-4">
          <Segmented
            value={sym}
            onChange={(s) => {
              setSymbol(s)
              setExpiry('')
            }}
            options={universe.map((u) => ({ value: u, label: u }))}
          />
          {expiries.data && (
            <Pills
              value={exp ?? ''}
              onChange={setExpiry}
              options={expiries.data.map((x) => ({ value: x, label: expiryLabel(x) }))}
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
        {d && (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Spot" value={num(d.spot)} />
            <Stat label="ATM IV" value={pct(d.atm_iv)} />
            <Stat
              label="Days to expiry"
              value={d.dte}
              sub={`${(d.t_years * 365).toFixed(1)} calendar days`}
            />
            <Stat
              label="Expected move (1σ)"
              value={movePts == null ? '—' : `± ${num(movePts, 0)}`}
              sub={`± ${pct(movePts == null ? null : movePts / d.spot)} · 68.3% stays inside`}
            />
            <Stat label="σ of log return" value={pct(d.sigma, 2)} />
            <Stat
              label="Updated"
              value={<span className="text-sm">{dateTimeIST(d.ts)}</span>}
              sub={`source: ${d.source}`}
            />
          </div>
        )}
      </Panel>

      {q.isPending ? (
        <StateMessage kind="loading" />
      ) : q.isError ? (
        <StateMessage kind="error">{q.error.message}</StateMessage>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
            <Panel title="Where expiry may land">
              <ProbabilityChart curve={d!.curve} spot={d!.spot} bands={d!.ranges} />
              <p className="mt-2 text-xs text-muted-foreground">
                Probability density of the {d!.underlying} price at the {expiryLabel(d!.expiry)}{' '}
                expiry, implied by ATM IV. Hover for the chance of finishing below or above a level.
              </p>
            </Panel>
            <Panel title="Expected ranges" className="self-start" bodyClassName="p-0">
              <table className="w-full text-sm">
                <thead className="border-b bg-panel/60 text-[10px] tracking-wide text-muted-foreground uppercase">
                  <tr>
                    <th className="px-4 py-2 text-left font-semibold">Band</th>
                    <th className="px-4 py-2 text-right font-semibold">Range</th>
                    <th className="px-4 py-2 text-right font-semibold">Inside</th>
                  </tr>
                </thead>
                <tbody>
                  {d!.ranges.map((r) => (
                    <tr key={r.sigmas} className="border-b last:border-0">
                      <td className="px-4 py-2.5 font-semibold">±{r.sigmas}σ</td>
                      <td className="num px-4 py-2.5 text-right">
                        {num(r.lower, 0)} – {num(r.upper, 0)}
                        <div className="text-[11px] text-muted-foreground">
                          ± {num((r.upper - r.lower) / 2, 0)} pts
                        </div>
                      </td>
                      <td className="num px-4 py-2.5 text-right">{p(r.prob)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          </div>

          <Panel title="Strike probabilities" bodyClassName="p-0 overflow-x-auto">
            <StrikeTable rows={d!.strikes} atm={d!.atm_strike} />
            <p className="border-t px-4 py-3 text-xs text-muted-foreground">
              Each strike uses its out-of-the-money option’s IV, so the smile is respected.{' '}
              <span className="text-foreground">Expire above</span> is the chance a short put there
              finishes worthless; <span className="text-foreground">expire below</span> is the same
              for a short call. <span className="text-foreground">Touch</span> approximates the
              chance price trades through the strike before expiry, which is roughly twice the
              chance of finishing beyond it. This is what option prices imply, not a forecast or a
              risk model.
            </p>
          </Panel>
        </>
      )}
    </div>
  )
}

function StrikeTable({ rows, atm }: { rows: StrikeProbability[]; atm: number }) {
  const th = 'px-3 py-2 font-semibold'
  return (
    <table className="w-full min-w-[720px] text-sm">
      <thead className="border-b bg-panel/60 text-[10px] tracking-wide text-muted-foreground uppercase">
        <tr>
          <th className={cn(th, 'text-right')}>Put Δ</th>
          <th className={cn(th, 'text-left')}>Expire below</th>
          <th className={cn(th, 'text-center')}>Strike</th>
          <th className={cn(th, 'text-left')}>Expire above</th>
          <th className={cn(th, 'text-right')}>Call Δ</th>
          <th className={cn(th, 'text-right')}>Touch</th>
          <th className={cn(th, 'text-right')}>IV</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const isAtm = r.strike === atm
          return (
            <tr key={r.strike} className={cn('border-b last:border-0', isAtm && 'bg-primary/10')}>
              <td className="num px-3 py-2 text-right text-muted-foreground">
                {r.put_delta == null ? '—' : r.put_delta.toFixed(2)}
              </td>
              <td className="px-3 py-2">
                <ProbCell value={r.p_below} />
              </td>
              <td
                className={cn('num px-3 py-2 text-center font-semibold', isAtm && 'text-primary')}
              >
                {num(r.strike, 0)}
                {isAtm && <span className="ml-1 text-[10px] font-normal text-primary">ATM</span>}
              </td>
              <td className="px-3 py-2">
                <ProbCell value={r.p_above} />
              </td>
              <td className="num px-3 py-2 text-right text-muted-foreground">
                {r.call_delta == null ? '—' : r.call_delta.toFixed(2)}
              </td>
              <td className="num px-3 py-2 text-right">{p(r.p_touch)}</td>
              <td
                className="num px-3 py-2 text-right text-muted-foreground"
                title={`IV from ${r.iv_source}`}
              >
                {pct(r.iv)}
                {r.iv_source !== 'otm' && <span className="ml-1 text-[10px]">({r.iv_source})</span>}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function ProbCell({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-2">
      <Meter value={value} className="w-20 shrink-0" />
      <span className="num w-12 text-right">{p(value)}</span>
    </div>
  )
}
