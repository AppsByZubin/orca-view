// P&L charts. Colours come from the theme tokens (var(--profit) etc.), so the
// charts follow the Dark / Charcoal / Light switch with no extra code.
import { useId } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ComposedChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { compact, inr, num, timeIST, tsMillis } from '@/lib/format'

const axis = {
  stroke: 'var(--muted-foreground)',
  fontSize: 11,
  tickLine: false,
  axisLine: false,
} as const

const tooltipStyle = {
  contentStyle: {
    background: 'var(--popover)',
    border: '1px solid var(--border)',
    borderRadius: 6,
    fontSize: 12,
    color: 'var(--popover-foreground)',
  },
  labelStyle: { color: 'var(--muted-foreground)' },
}

/** Where y=0 sits inside [min,max], as a 0..1 gradient offset from the top. */
function zeroOffset(values: number[]): number {
  const max = Math.max(...values, 0)
  const min = Math.min(...values, 0)
  return max === min ? 0.5 : max / (max - min)
}

/** Fill above zero green and below zero red, using one gradient. */
function SplitGradient({ id, offset }: { id: string; offset: number }) {
  return (
    <defs>
      <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
        <stop offset={0} stopColor="var(--profit)" stopOpacity={0.35} />
        <stop offset={offset} stopColor="var(--profit)" stopOpacity={0.05} />
        <stop offset={offset} stopColor="var(--loss)" stopOpacity={0.05} />
        <stop offset={1} stopColor="var(--loss)" stopOpacity={0.35} />
      </linearGradient>
      <linearGradient id={`${id}-line`} x1="0" y1="0" x2="0" y2="1">
        <stop offset={offset} stopColor="var(--profit)" />
        <stop offset={offset} stopColor="var(--loss)" />
      </linearGradient>
    </defs>
  )
}

/** Trade MTM over time, with spot as a faint line on a second axis. */
export function MtmChart({
  points,
  height = 200,
}: {
  points: { ts: string; mtm: number; spot: number | null }[]
  height?: number
}) {
  const id = useId().replace(/:/g, '')
  const data = points.map((p) => ({ t: tsMillis(p.ts), mtm: p.mtm, spot: p.spot }))
  const offset = zeroOffset(data.map((d) => d.mtm))
  const hasSpot = data.some((d) => d.spot != null)
  // Short sessions need seconds on the axis or every tick reads the same minute.
  const spanMs = data.length ? data[data.length - 1].t - data[0].t : 0
  const tick = (t: number) => {
    const iso = new Date(t).toISOString()
    return spanMs < 15 * 60_000 ? timeIST(iso, true) : timeIST(iso)
  }

  return (
    <div className="money w-full min-w-0 overflow-hidden" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <SplitGradient id={id} offset={offset} />
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={['dataMin', 'dataMax']}
            tickFormatter={tick}
            minTickGap={56}
            {...axis}
          />
          <YAxis
            yAxisId="mtm"
            width={56}
            tickFormatter={(v: number) => compact(v)}
            {...axis}
          />
          {hasSpot && <YAxis yAxisId="spot" orientation="right" hide domain={['auto', 'auto']} />}
          <ReferenceLine yAxisId="mtm" y={0} stroke="var(--muted-foreground)" strokeOpacity={0.5} />
          <Tooltip
            {...tooltipStyle}
            labelFormatter={(t) => timeIST(new Date(Number(t)).toISOString())}
            formatter={(v, name) =>
              name === 'mtm'
                ? [inr(Number(v), { sign: true }), 'MTM']
                : [num(Number(v)), 'Spot']
            }
          />
          {hasSpot && (
            <Line
              yAxisId="spot"
              dataKey="spot"
              stroke="var(--muted-foreground)"
              strokeOpacity={0.45}
              strokeWidth={1}
              dot={false}
              isAnimationActive={false}
            />
          )}
          <Area
            yAxisId="mtm"
            dataKey="mtm"
            type="monotone"
            stroke={`url(#${id}-line)`}
            strokeWidth={2}
            fill={`url(#${id}-fill)`}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

/**
 * P&L at expiry across underlying prices, with spot and breakevens marked.
 * `today`, on the same x points, adds the theoretical P&L now as a dashed line.
 */
export function PayoffChart({
  curve,
  spot,
  breakevens = [],
  today,
  height = 220,
}: {
  curve: [number, number][]
  spot: number
  breakevens?: number[]
  today?: [number, number][]
  height?: number
}) {
  const id = useId().replace(/:/g, '')
  const nowAt = new Map((today ?? []).map(([x, y]) => [x, y]))
  const data = curve.map(([x, y]) => ({ x, y, today: nowAt.get(x) }))
  const offset = zeroOffset(data.map((d) => d.y))

  return (
    <div className="money w-full min-w-0 overflow-hidden" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
          <SplitGradient id={id} offset={offset} />
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="x"
            type="number"
            domain={['dataMin', 'dataMax']}
            tickFormatter={(v: number) => num(v, 0)}
            minTickGap={40}
            {...axis}
          />
          <YAxis width={56} tickFormatter={(v: number) => compact(v)} {...axis} />
          <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.5} />
          {breakevens.map((b) => (
            <ReferenceLine
              key={b}
              x={b}
              stroke="var(--warn)"
              strokeDasharray="4 3"
              strokeOpacity={0.8}
            />
          ))}
          <ReferenceLine
            x={spot}
            stroke="var(--primary)"
            label={{
              value: `Spot ${num(spot, 0)}`,
              position: 'top',
              fill: 'var(--primary)',
              fontSize: 11,
            }}
          />
          <Tooltip
            {...tooltipStyle}
            labelFormatter={(x) => `At ${num(Number(x), 0)}`}
            formatter={(v, name) => [
              inr(Number(v), { sign: true }),
              name === 'today' ? 'P&L today' : 'P&L at expiry',
            ]}
          />
          <Area
            dataKey="y"
            type="linear"
            stroke={`url(#${id}-line)`}
            strokeWidth={2}
            fill={`url(#${id}-fill)`}
            isAnimationActive={false}
          />
          {today && (
            <Line
              dataKey="today"
              type="monotone"
              stroke="var(--primary)"
              strokeWidth={1.5}
              strokeDasharray="5 4"
              dot={false}
              isAnimationActive={false}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

/**
 * Where the market-implied (lognormal) distribution says expiry lands. One
 * series, so no legend: the bands are the ±1σ / ±2σ ranges, the line is spot.
 */
export function ProbabilityChart({
  curve,
  spot,
  bands,
  height = 260,
}: {
  curve: { price: number; density: number; p_below: number }[]
  spot: number
  bands: { sigmas: number; lower: number; upper: number }[]
  height?: number
}) {
  const id = useId().replace(/:/g, '')
  const shaded = bands.filter((b) => b.sigmas <= 2).sort((a, b) => b.sigmas - a.sigmas)
  return (
    <div className="w-full min-w-0 overflow-hidden" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={curve} margin={{ top: 18, right: 12, bottom: 0, left: 12 }}>
          <defs>
            <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset={0} stopColor="var(--primary)" stopOpacity={0.35} />
              <stop offset={1} stopColor="var(--primary)" stopOpacity={0.04} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          {shaded.map((b) => (
            <ReferenceArea
              key={b.sigmas}
              x1={b.lower}
              x2={b.upper}
              fill="var(--muted-foreground)"
              fillOpacity={b.sigmas === 1 ? 0.1 : 0.05}
              stroke="none"
              label={{
                value: `±${b.sigmas}σ`,
                position: 'insideTopLeft',
                fill: 'var(--muted-foreground)',
                fontSize: 10,
              }}
            />
          ))}
          <XAxis
            dataKey="price"
            type="number"
            domain={['dataMin', 'dataMax']}
            tickFormatter={(v: number) => num(v, 0)}
            minTickGap={48}
            {...axis}
          />
          <YAxis hide domain={[0, 'dataMax']} />
          <ReferenceLine
            x={spot}
            stroke="var(--primary)"
            label={{
              value: `Spot ${num(spot, 0)}`,
              position: 'top',
              fill: 'var(--primary)',
              fontSize: 11,
            }}
          />
          <Tooltip
            {...tooltipStyle}
            cursor={{ stroke: 'var(--muted-foreground)', strokeDasharray: '3 3' }}
            labelFormatter={(x) => `Expiry at ${num(Number(x), 0)}`}
            formatter={(_v, _n, item) => {
              const below = (item.payload as { p_below: number }).p_below
              const pctOf = (v: number) => `${(v * 100).toFixed(1)}%`
              return [`${pctOf(below)} below · ${pctOf(1 - below)} above`, 'Chance']
            }}
          />
          <Area
            dataKey="density"
            type="monotone"
            stroke="var(--primary)"
            strokeWidth={2}
            fill={`url(#${id}-fill)`}
            isAnimationActive={false}
            activeDot={{ r: 4, stroke: 'var(--card)', strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
