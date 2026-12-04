// Events: what can move the market - central bank decisions, data releases,
// OPEC+ meetings, exchange holidays. ORCA's events job pulls them once a day;
// times are IST, and each event says whether NSE can react to it intraday or
// only at the next open (the overnight gap risk on positions held over).
import {
  CalendarDays,
  CalendarOff,
  ChartColumn,
  ExternalLink,
  Fuel,
  IndianRupee,
  Landmark,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { useEventSources, useEvents, useRefreshEvents } from '@/api/hooks'
import type { EventSource, MarketEvent } from '@/api/types'
import { Panel, Pills, Segmented, Stat, StateMessage, Tag } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { addDays, ago, daysBetween, parseDate, timeIST, todayIST, weekdayDate } from '@/lib/format'
import { cn } from '@/lib/utils'

type Range = '7' | '30' | '90' | 'past'
type ImpactFilter = 'all' | 'medium' | 'high'
type Tone = 'muted' | 'primary' | 'profit' | 'loss' | 'warn'

const CATEGORIES: Record<string, { label: string; icon: LucideIcon }> = {
  central_bank: { label: 'Central banks', icon: Landmark },
  economic_data: { label: 'Data', icon: ChartColumn },
  oil: { label: 'OPEC+', icon: Fuel },
  market: { label: 'Market', icon: CalendarOff },
  fiscal: { label: 'Budget', icon: IndianRupee },
}
const REGIONS: Record<string, string> = {
  IN: 'India',
  US: 'US',
  EU: 'Euro area',
  JP: 'Japan',
  GLOBAL: 'Global',
}
const IMPACT_RANK: Record<string, number> = { low: 1, medium: 2, high: 3 }
const IMPACT_TONE: Record<string, Tone> = { high: 'loss', medium: 'warn', low: 'muted' }
const IMPACT_BAR: Record<string, string> = {
  high: 'bg-loss',
  medium: 'bg-warn',
  low: 'bg-muted-foreground/40',
}
const CADENCE: Record<string, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  config: 'Config file',
}
// The ForexFactory feed is a cross-check for what official sources miss.
const CROSS_CHECK = 'forexfactory'

function relDay(n: number): string {
  if (n === 0) return 'Today'
  if (n === 1) return 'Tomorrow'
  if (n === -1) return 'Yesterday'
  return n > 0 ? `in ${n} days` : `${-n} days ago`
}

function when(e: MarketEvent): string {
  return e.event_time ? `${timeIST(e.event_time)} IST` : 'all day'
}

export default function EventsPage() {
  const today = todayIST()
  return (
    <div className="space-y-4">
      <Summary today={today} />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Agenda today={today} />
        <SourcesPanel />
      </div>
    </div>
  )
}

/** Wall-clock millis, re-read every minute so "next event" moves on by itself. */
function useNow(everyMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(id)
  }, [everyMs])
  return now
}

/** The week ahead at a glance - independent of the agenda's filters. */
function Summary({ today }: { today: string }) {
  const week = useEvents(today, addDays(today, 7))
  const sources = useEventSources()
  const now = useNow()

  const { next, total, high, gaps } = useMemo(() => {
    const upcoming = (week.data ?? []).filter((e) =>
      e.event_time ? new Date(e.event_time).getTime() >= now : e.event_date >= today,
    )
    return {
      next: upcoming.find((e) => e.impact === 'high'),
      total: upcoming.length,
      high: upcoming.filter((e) => e.impact === 'high').length,
      gaps: upcoming.filter((e) => e.impact === 'high' && e.reaction === 'next_open').length,
    }
  }, [week.data, today, now])

  const enabled = (sources.data ?? []).filter((s) => s.enabled)
  const failing = enabled.filter((s) => s.ok === false)
  const lastPull = enabled
    .map((s) => s.last_success_at)
    .filter((t): t is string => Boolean(t))
    .sort()
    .at(-1)

  if (week.isError) return <StateMessage kind="error">{week.error.message}</StateMessage>

  return (
    <Panel bodyClassName="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
      {/* A title, not a number: Stat's mono value face would truncate it. */}
      <div className="col-span-2 min-w-0 lg:col-span-1">
        <div className="text-xs text-muted-foreground">Next high-impact event</div>
        <div className="mt-0.5 line-clamp-2 text-sm font-semibold">
          {next ? next.title : week.isPending ? '…' : 'None in the next 7 days'}
        </div>
        {next && (
          <div className="truncate text-[11px] text-muted-foreground">
            {weekdayDate(next.event_date)} · {when(next)} ·{' '}
            {relDay(daysBetween(today, next.event_date))}
          </div>
        )}
      </div>
      <Stat label="Next 7 days" value={week.isPending ? '…' : `${total} events`} sub={`${high} high impact`} />
      <Stat
        label="Overnight gap risk"
        value={week.isPending ? '…' : `${gaps} high-impact`}
        sub="land after NSE closes, next 7 days"
      />
      <Stat
        label="Sources"
        value={
          sources.isPending ? (
            '…'
          ) : (
            <span className={cn(failing.length > 0 && 'text-warn')}>
              {enabled.length - failing.length}/{enabled.length} OK
            </span>
          )
        }
        sub={lastPull ? `last pull ${ago(lastPull)}` : 'never pulled'}
      />
    </Panel>
  )
}

function Agenda({ today }: { today: string }) {
  const [range, setRange] = useState<Range>('30')
  const [impact, setImpact] = useState<ImpactFilter>('all')
  const [region, setRegion] = useState('all')
  const [category, setCategory] = useState('all')
  const [crossCheck, setCrossCheck] = useState(true)

  const past = range === 'past'
  const start = past ? addDays(today, -30) : today
  const end = past ? addDays(today, -1) : addDays(today, Number(range))
  const events = useEvents(start, end)

  const days = useMemo(() => {
    const rows = (events.data ?? []).filter(
      (e) =>
        (impact === 'all' || IMPACT_RANK[e.impact] >= IMPACT_RANK[impact]) &&
        (region === 'all' || e.region === region) &&
        (category === 'all' || e.category === category) &&
        (crossCheck || e.source !== CROSS_CHECK),
    )
    const byDay = new Map<string, MarketEvent[]>()
    for (const e of rows) byDay.set(e.event_date, [...(byDay.get(e.event_date) ?? []), e])
    const list = [...byDay.entries()]
    return past ? list.reverse() : list
  }, [events.data, impact, region, category, crossCheck, past])

  return (
    <Panel
      title="Agenda"
      actions={
        <Segmented
          value={range}
          onChange={setRange}
          options={[
            { value: '7', label: '7 days' },
            { value: '30', label: '30 days' },
            { value: '90', label: '90 days' },
            { value: 'past', label: 'Past 30' },
          ]}
        />
      }
      bodyClassName="p-0"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b px-4 py-3">
        <FilterGroup label="Impact">
          <Segmented
            value={impact}
            onChange={setImpact}
            options={[
              { value: 'all', label: 'All' },
              { value: 'medium', label: 'Medium+' },
              { value: 'high', label: 'High' },
            ]}
          />
        </FilterGroup>
        <FilterGroup label="Region">
          <Pills
            value={region}
            onChange={setRegion}
            options={[
              { value: 'all', label: 'All' },
              ...Object.keys(REGIONS).map((r) => ({ value: r, label: REGIONS[r] })),
            ]}
          />
        </FilterGroup>
        <FilterGroup label="Type">
          <Pills
            value={category}
            onChange={setCategory}
            options={[
              { value: 'all', label: 'All' },
              ...Object.entries(CATEGORIES).map(([k, c]) => ({ value: k, label: c.label })),
            ]}
          />
        </FilterGroup>
        <Label className="gap-2 text-xs font-normal text-muted-foreground">
          <Switch size="sm" checked={crossCheck} onCheckedChange={setCrossCheck} />
          ForexFactory cross-check
        </Label>
      </div>

      {events.isPending ? (
        <StateMessage kind="loading" />
      ) : events.isError ? (
        <StateMessage kind="error">{events.error.message}</StateMessage>
      ) : days.length === 0 ? (
        <StateMessage kind="empty">
          {(events.data ?? []).length === 0
            ? 'No events stored for this range yet. ORCA pulls them once a day, or press Refresh all.'
            : 'No events match these filters.'}
        </StateMessage>
      ) : (
        <div className={cn(past && 'opacity-80')}>
          {days.map(([day, list]) => {
            const n = daysBetween(today, day)
            return (
              <section key={day}>
                <header
                  className={cn(
                    'sticky top-0 z-10 flex items-baseline gap-2 border-b bg-panel/95 px-4 py-1.5 text-xs backdrop-blur',
                    n === 0 && 'text-primary',
                  )}
                >
                  <span className="font-semibold">{weekdayDate(day)}</span>
                  <span className={cn(n === 0 ? 'text-primary' : 'text-muted-foreground')}>
                    {relDay(n)}
                  </span>
                  {parseDate(day).getDay() % 6 === 0 && (
                    <span className="text-muted-foreground">· weekend</span>
                  )}
                </header>
                <ul className="divide-y">
                  {list.map((e) => (
                    <EventRow key={e.id} e={e} />
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}
    </Panel>
  )
}

function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
        {label}
      </span>
      {children}
    </div>
  )
}

function EventRow({ e }: { e: MarketEvent }) {
  const cat = CATEGORIES[e.category]
  const Icon = cat?.icon ?? CalendarDays
  return (
    <li className="flex gap-3 px-4 py-3">
      <div className="w-14 shrink-0 pt-0.5 text-right">
        {e.event_time ? (
          <>
            <div className="num text-sm font-semibold">{timeIST(e.event_time)}</div>
            <div className="text-[10px] text-muted-foreground">IST</div>
          </>
        ) : (
          <div className="text-xs text-muted-foreground">All day</div>
        )}
      </div>
      <span
        className={cn('w-1 shrink-0 self-stretch rounded-full', IMPACT_BAR[e.impact])}
        aria-hidden
      />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-start gap-2">
          <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label={cat?.label} />
          <span className="min-w-0 text-sm font-medium">{e.title}</span>
          {e.url && (
            <a
              href={e.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-0.5 shrink-0 text-muted-foreground hover:text-foreground"
              title={`Source: ${e.source_label}`}
              aria-label={`Open source: ${e.source_label}`}
            >
              <ExternalLink className="size-3.5" />
            </a>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Tag tone={IMPACT_TONE[e.impact] ?? 'muted'}>{e.impact}</Tag>
          <Tag>{REGIONS[e.region] ?? e.region}</Tag>
          {e.reaction === 'next_open' && (
            <span title="Lands outside NSE hours: the market reacts at the next open, as a gap">
              <Tag tone="primary">Next open</Tag>
            </span>
          )}
          {e.reaction === 'intraday' && (
            <span title="Lands during NSE hours">
              <Tag>Intraday</Tag>
            </span>
          )}
          {e.tentative && <Tag tone="warn">Tentative</Tag>}
          {e.is_decision === false && <Tag>No rate decision</Tag>}
          {e.source === CROSS_CHECK && (
            <span title="ForexFactory weekly feed - a cross-check, not an official source">
              <Tag>Cross-check</Tag>
            </span>
          )}
        </div>
        {e.details && <p className="text-xs text-muted-foreground">{e.details}</p>}
      </div>
    </li>
  )
}

function SourcesPanel() {
  const sources = useEventSources()
  const refresh = useRefreshEvents()
  const busy = refresh.isPending ? (refresh.variables ?? 'all') : null

  const run = (source?: string) =>
    refresh.mutate(source, {
      onSuccess: (rows) => {
        const picked = rows.filter((r) => r.enabled && (!source || r.source === source))
        const failed = picked.filter((r) => r.ok === false)
        if (failed.length === 0)
          toast.success(source ? `${picked[0]?.label ?? source} refreshed` : 'All sources refreshed')
        else
          toast.warning(
            `${failed.length} of ${picked.length} failed: ${failed.map((f) => f.label).join(', ')}`,
          )
      },
      onError: (err) => toast.error(err.message),
    })

  return (
    <Panel
      title="Sources"
      className="self-start"
      actions={
        <Button variant="outline" size="sm" onClick={() => run()} disabled={refresh.isPending}>
          <RefreshCw className={cn(busy === 'all' && 'animate-spin')} />
          {busy === 'all' ? 'Refreshing…' : 'Refresh all'}
        </Button>
      }
      bodyClassName="p-0"
    >
      {sources.isPending ? (
        <StateMessage kind="loading" />
      ) : sources.isError ? (
        <StateMessage kind="error">{sources.error.message}</StateMessage>
      ) : (
        <ul className="divide-y">
          {sources.data.map((s) => (
            <SourceRow
              key={s.source}
              s={s}
              spinning={busy === s.source || busy === 'all'}
              disabled={refresh.isPending}
              onRefresh={() => run(s.source)}
            />
          ))}
        </ul>
      )}
      <p className="border-t px-4 py-3 text-[11px] text-muted-foreground">
        ORCA pulls the due sources once a day (07:30 IST by default). Schedules no site publishes
        in a usable form (RBI MPC, MoSPI, the Budget, OPEC+ ministerials) are kept in{' '}
        <code>config/events.yaml</code>.
      </p>
    </Panel>
  )
}

function SourceRow({
  s,
  spinning,
  disabled,
  onRefresh,
}: {
  s: EventSource
  spinning: boolean
  disabled: boolean
  onRefresh: () => void
}) {
  const dot = !s.enabled
    ? 'bg-muted-foreground/30'
    : s.ok === true
      ? 'bg-profit'
      : s.ok === false
        ? 'bg-loss'
        : 'bg-muted-foreground/50'
  const verb = s.cadence === 'config' ? 'Synced' : 'Pulled'
  return (
    <li className={cn('flex items-start gap-2.5 px-4 py-2.5', !s.enabled && 'opacity-60')}>
      <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', dot)} aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-sm font-medium">{s.label}</span>
          <span className="shrink-0 text-[10px] tracking-wide text-muted-foreground uppercase">
            {CADENCE[s.cadence] ?? s.cadence}
          </span>
        </div>
        <div className="text-[11px] text-muted-foreground">
          {!s.enabled
            ? 'Off in config/events.yaml'
            : s.last_success_at
              ? `${verb} ${ago(s.last_success_at)} · ${s.upcoming} upcoming`
              : s.ok === false
                ? 'Never pulled successfully'
                : 'Not pulled yet'}
        </div>
        {s.enabled && s.ok === false && s.message && (
          <p className="mt-0.5 text-[11px] break-words text-loss">{s.message}</p>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        {s.url && (
          <Button variant="ghost" size="icon-xs" asChild>
            <a
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${s.label} source`}
            >
              <ExternalLink />
            </a>
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={onRefresh}
          disabled={!s.enabled || disabled}
          aria-label={`Refresh ${s.label}`}
          title={`Refresh ${s.label}`}
        >
          <RefreshCw className={cn(spinning && 'animate-spin')} />
        </Button>
      </div>
    </li>
  )
}
