// Scanner: ML-ranked option-selling candidates. Run a fresh scan or browse
// recent signals; pick one to inspect its legs and payoff, then take it.
import { ArrowRight, Play } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { useHealth, useScan, useSignals, useTakeSignal } from '@/api/hooks'
import type { Candidate } from '@/api/types'
import { PayoffChart } from '@/components/charts'
import { candidatePayoff } from '@/lib/payoff'
import { Meter, Money, Panel, Segmented, Stat, StateMessage, Tag } from '@/components/common'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { daysTo, dateTimeIST, expiryLabel, humanize, inr, num, pct } from '@/lib/format'
import { cn } from '@/lib/utils'

type Source = 'recent' | 'scan'
type SortKey = 'score' | 'prob_of_profit' | 'net_credit' | 'rom'

const rom = (c: Candidate) => (c.margin_estimate ? c.net_credit / c.margin_estimate : null)

export default function ScannerPage() {
  const health = useHealth()
  const signals = useSignals(100)
  const scan = useScan()
  const [source, setSource] = useState<Source>('recent')
  const [symbol, setSymbol] = useState('ALL')
  const [maxDte, setMaxDte] = useState('')
  const [sort, setSort] = useState<SortKey>('score')
  const [selectedKey, setSelectedKey] = useState<string | null>(null)

  const raw = source === 'scan' ? (scan.data ?? []) : (signals.data ?? [])
  const val = (c: Candidate) => (sort === 'rom' ? rom(c) : c[sort]) ?? -Infinity
  const rows = raw
    .filter((c) => symbol === 'ALL' || c.underlying === symbol)
    .toSorted((a, b) => val(b) - val(a))

  const keyOf = (c: Candidate, i: number) => String(c.signal_id ?? `${c.strategy_id}-${i}`)
  const selected =
    rows.find((c, i) => keyOf(c, i) === selectedKey) ?? (rows.length ? rows[0] : undefined)

  const runScan = () =>
    scan.mutate(
      {
        symbols: symbol === 'ALL' ? null : [symbol],
        max_dte: maxDte ? Number(maxDte) : null,
        limit: 50,
        persist: true,
      },
      {
        onSuccess: (r) => {
          setSource('scan')
          setSelectedKey(null)
          toast.success(`Scan found ${r.length} candidate${r.length === 1 ? '' : 's'}`)
        },
        onError: (e) => toast.error(e.message),
      },
    )

  const loading = source === 'recent' ? signals.isPending : false
  const error = source === 'recent' ? signals.error : null
  const universe = health.data?.universe ?? []

  return (
    <div className="space-y-4">
      {/* controls */}
      <Panel bodyClassName="flex flex-wrap items-end gap-4">
        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">Underlying</Label>
          <Segmented
            value={symbol}
            onChange={setSymbol}
            options={[{ value: 'ALL', label: 'All' }, ...universe.map((u) => ({ value: u, label: u }))]}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="maxdte" className="text-xs text-muted-foreground">
            Max days to expiry
          </Label>
          <Input
            id="maxdte"
            type="number"
            min={0}
            placeholder="Any"
            value={maxDte}
            onChange={(e) => setMaxDte(e.target.value)}
            className="h-8 w-28"
          />
        </div>
        <Button onClick={runScan} disabled={scan.isPending}>
          <Play />
          {scan.isPending ? 'Scanning…' : 'Run scan'}
        </Button>
        <div className="ml-auto space-y-1.5">
          <Label className="text-xs text-muted-foreground">Showing</Label>
          <Segmented
            value={source}
            onChange={setSource}
            options={[
              { value: 'recent', label: 'Recent signals' },
              { value: 'scan', label: `Last scan${scan.data ? ` (${scan.data.length})` : ''}` },
            ]}
          />
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Panel
          title={`Candidates · ${rows.length}`}
          actions={
            <Segmented
              value={sort}
              onChange={setSort}
              options={[
                { value: 'score', label: 'Score' },
                { value: 'prob_of_profit', label: 'POP' },
                { value: 'net_credit', label: 'Credit' },
                { value: 'rom', label: 'Credit/Margin' },
              ]}
            />
          }
          bodyClassName="p-0 overflow-x-auto"
          className="self-start"
        >
          {loading ? (
            <StateMessage kind="loading" />
          ) : error ? (
            <StateMessage kind="error">{error.message}</StateMessage>
          ) : rows.length === 0 ? (
            <StateMessage kind="empty">
              {source === 'scan'
                ? 'Run a scan to see fresh candidates.'
                : 'No signals yet. Run a scan.'}
            </StateMessage>
          ) : (
            <CandidateTable
              rows={rows}
              selected={selected}
              keyOf={keyOf}
              onSelect={setSelectedKey}
            />
          )}
        </Panel>

        {selected ? (
          <CandidateDetail candidate={selected} />
        ) : (
          <Panel>
            <StateMessage kind="empty">Select a candidate.</StateMessage>
          </Panel>
        )}
      </div>
    </div>
  )
}

function CandidateTable({
  rows,
  selected,
  keyOf,
  onSelect,
}: {
  rows: Candidate[]
  selected?: Candidate
  keyOf: (c: Candidate, i: number) => string
  onSelect: (k: string) => void
}) {
  const head = 'px-2.5 py-2 text-[10px] font-semibold tracking-wide uppercase text-muted-foreground'
  const cell = 'px-2.5 py-2.5 num text-right'
  return (
    <table className="w-full min-w-[740px] text-[13px] whitespace-nowrap">
      <thead className="border-b bg-panel/60">
        <tr>
          <th className={cn(head, 'w-8 text-right')}>#</th>
          <th className={cn(head, 'text-left')}>Structure</th>
          <th className={cn(head, 'text-left')}>Expiry</th>
          <th className={cn(head, 'w-28 text-left')}>Score</th>
          <th className={cn(head, 'text-right')}>POP</th>
          <th className={cn(head, 'text-right')}>Credit</th>
          <th className={cn(head, 'text-right')}>Max loss</th>
          <th className={cn(head, 'text-right')}>Margin</th>
          <th className={cn(head, 'text-right')}>Cr/Mgn</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((c, i) => {
          const k = keyOf(c, i)
          const active = c === selected
          return (
            <tr
              key={k}
              onClick={() => onSelect(k)}
              className={cn(
                'cursor-pointer border-b border-l-2 last:border-b-0',
                active ? 'border-l-primary bg-primary/10' : 'border-l-transparent hover:bg-accent/50',
              )}
            >
              <td className={cn(cell, 'text-muted-foreground')}>{i + 1}</td>
              <td className="px-2.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-primary">{c.underlying}</span>
                  <span className="font-medium">{humanize(c.template)}</span>
                </div>
                <div className="text-[11px] text-muted-foreground">{c.strategy_id}</div>
              </td>
              <td className="px-2.5 py-2.5">
                {expiryLabel(c.expiry)}{' '}
                <span className="num text-xs text-muted-foreground">{daysTo(c.expiry)}d</span>
              </td>
              <td className="px-2.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="num w-9 text-right font-semibold">
                    {c.score == null ? '—' : c.score.toFixed(2)}
                  </span>
                  <Meter value={c.score ?? 0} tone={(c.score ?? 0) >= 0.6 ? 'profit' : 'primary'} />
                </div>
              </td>
              <td className={cell}>{pct(c.prob_of_profit, 0)}</td>
              <td className={cell}><Money value={c.net_credit} /></td>
              <td className={cn(cell, 'text-loss')}>
                {c.max_loss == null ? 'Unltd' : <Money value={c.max_loss} />}
              </td>
              <td className={cell}><Money value={c.margin_estimate} compact /></td>
              <td className={cell}>{pct(rom(c), 2)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function CandidateDetail({ candidate: c }: { candidate: Candidate }) {
  const take = useTakeSignal()
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState(false)
  const [lots, setLots] = useState('1')
  const [autoExit, setAutoExit] = useState(false)
  const curve = useMemo(() => candidatePayoff(c.legs, c.spot), [c])

  const doTake = () =>
    c.signal_id != null &&
    take.mutate(
      { signal_id: c.signal_id, lots: Math.max(1, Number(lots) || 1), auto_exit: autoExit },
      {
        onSuccess: (t) => {
          setConfirm(false)
          toast.success(`Trade #${t.id} opened (${t.status})`, {
            action: { label: 'View', onClick: () => navigate(`/positions?trade=${t.id}`) },
          })
        },
        onError: (e) => toast.error(e.message, { duration: 8000 }),
      },
    )

  const featureEntries = Object.entries(c.features)

  return (
    <div className="min-w-0 space-y-4">
      <Panel bodyClassName="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-baseline gap-2">
              <h2 className="text-lg font-bold text-primary">{c.underlying}</h2>
              <span className="font-semibold">{humanize(c.template)}</span>
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {c.strategy_id} · Expiry {expiryLabel(c.expiry, true)} · Spot {num(c.spot)}
              {c.ts && ` · ${dateTimeIST(c.ts)}`}
            </div>
          </div>
          <Button size="sm" onClick={() => setConfirm(true)} disabled={c.signal_id == null}>
            Take trade
            <ArrowRight />
          </Button>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <Stat
            label="Score"
            value={c.score == null ? '—' : c.score.toFixed(3)}
            sub={c.score_source}
          />
          <Stat label="Prob. of profit" value={pct(c.prob_of_profit)} />
          <Stat label="Expected return" value={pct(c.expected_return, 2, true)} />
          <Stat label="Net credit" value={<Money value={c.net_credit} />} />
          <Stat
            label="Max loss"
            value={c.max_loss == null ? 'Unlimited' : <Money value={c.max_loss} />}
          />
          <Stat label="Margin (est.)" value={<Money value={c.margin_estimate} compact />} />
        </div>

        {c.reasons.length > 0 && (
          <ul className="space-y-1 rounded-md border bg-panel/60 p-3 text-xs">
            {c.reasons.map((r) => (
              <li key={r} className="flex gap-2">
                <span className="text-primary">›</span>
                {r}
              </li>
            ))}
          </ul>
        )}

        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b text-[10px] tracking-wide text-muted-foreground uppercase">
              <th className="py-1.5 text-left font-semibold">Leg</th>
              <th className="py-1.5 text-right font-semibold">Qty</th>
              <th className="py-1.5 text-right font-semibold">Price</th>
            </tr>
          </thead>
          <tbody>
            {c.legs.map((l) => (
              <tr key={`${l.strike}${l.option_type}${l.side}`} className="border-b last:border-0">
                <td className="py-2">
                  <span className="flex items-center gap-2">
                    <Tag tone={l.side === 'SELL' ? 'loss' : 'profit'}>{l.side}</Tag>
                    <span className="num">{num(l.strike, 0)}</span> {l.option_type}
                  </span>
                </td>
                <td className="num py-2 text-right">
                  {l.lots} × {l.lot_size}
                </td>
                <td className="num py-2 text-right">{num(l.ref_price)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <Panel title="Payoff at expiry">
        <PayoffChart curve={curve} spot={c.spot} breakevens={c.breakevens} height={200} />
        <p className="mt-2 text-[11px] text-muted-foreground">
          Breakevens {c.breakevens.map((b) => num(b, 0)).join(' / ') || '—'}. Computed from
          reference prices; actual fills may differ.
        </p>
      </Panel>

      {featureEntries.length > 0 && (
        <Panel title="Model features">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
            {featureEntries.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 border-b border-dashed py-1">
                <dt className="truncate text-muted-foreground">{k}</dt>
                <dd className="num">{Number.isInteger(v) ? v : v.toFixed(4)}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      )}

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Take this trade?"
        description={`${c.underlying} ${humanize(c.template).toLowerCase()}, expiry ${expiryLabel(c.expiry)}. ORCA runs its risk checks first and places the entry basket through the configured order gateway.`}
        confirmLabel="Place entry orders"
        pending={take.isPending}
        onConfirm={doTake}
      >
        <div className="grid gap-4 py-2">
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="lots">Lots</Label>
            <Input
              id="lots"
              type="number"
              min={1}
              value={lots}
              onChange={(e) => setLots(e.target.value)}
              className="w-24"
            />
          </div>
          <label className="flex items-center justify-between text-sm">
            Auto-exit on stop / target
            <Switch checked={autoExit} onCheckedChange={setAutoExit} />
          </label>
          <p className="text-xs text-muted-foreground">
            Credit at 1 lot: {inr(c.net_credit)} · margin about{' '}
            {inr(c.margin_estimate, { compact: true })}
          </p>
        </div>
      </ConfirmDialog>
    </div>
  )
}
