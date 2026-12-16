import {
  Activity,
  BrainCircuit,
  CalendarDays,
  Eye,
  EyeOff,
  Grid3x3,
  KeyRound,
  Layers,
  LayoutDashboard,
  Menu,
  Moon,
  Radar,
  ReceiptText,
  Sun,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router'
import { useBrokerTokens, useEvents, useHealth, usePortfolio, useSpot } from '@/api/hooks'
import { Money } from '@/components/common'
import { AccountMenu, TokenPrompt } from './AccountMenu'
import { addDays, num, pct, todayIST } from '@/lib/format'
import { usePrefs, type Theme } from '@/lib/prefs'
import { cn } from '@/lib/utils'

type SubItem = { to: string; label: string; title: string }
type NavItem = { to: string; label: string; icon: LucideIcon; title: string; children?: SubItem[] }

const NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, title: 'Desk overview' },
  { to: '/positions', label: 'Positions', icon: Layers, title: 'Positions & trade tracking' },
  { to: '/orders', label: 'Orders', icon: ReceiptText, title: 'Order book' },
  { to: '/scanner', label: 'Scanner', icon: Radar, title: 'ML-ranked candidates' },
  { to: '/chain', label: 'Option Chain', icon: Grid3x3, title: 'Option chain' },
  { to: '/events', label: 'Events', icon: CalendarDays, title: 'Market events' },
  {
    to: '/model',
    label: 'Model',
    icon: BrainCircuit,
    title: 'Scoring model',
    children: [
      { to: '/model', label: 'Scoring model', title: 'Scoring model' },
      { to: '/model/probability', label: 'Probability model', title: 'Probability model' },
    ],
  },
  { to: '/system', label: 'System', icon: Activity, title: 'System & brokers' },
  { to: '/tokens', label: 'Tokens', icon: KeyRound, title: 'Broker tokens' },
]

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-4 py-4">
      <div className="grid size-8 place-items-center rounded-md bg-primary text-sm font-black text-primary-foreground">
        O
      </div>
      <div className="leading-tight">
        <div className="text-[15px] font-bold tracking-tight">ORCA</div>
        <div className="text-[11px] text-muted-foreground">Options Risk &amp; Candidates</div>
      </div>
    </div>
  )
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { privacy, setPrivacy } = usePrefs()
  const tokens = useBrokerTokens()
  const tokenIssue = (tokens.data ?? []).some((t) => t.needs_attention)
  const portfolio = usePortfolio()
  const openMtm = portfolio.data?.open_trades ? portfolio.data.open_mtm : undefined
  // High-impact events today or tomorrow: worth a glance before selling premium.
  const today = todayIST()
  const imminent = (useEvents(today, addDays(today, 1)).data ?? []).filter(
    (e) => e.impact === 'high',
  ).length

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <Brand />
      <nav className="flex-1 space-y-0.5 px-2">
        {NAV.map(({ to, label, icon: Icon, children }) => (
          <div key={to}>
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors',
                  isActive
                    ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                    : 'text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground',
                )
              }
            >
              <Icon className="size-4 shrink-0" />
              <span className="flex-1">{label}</span>
              {to === '/positions' && openMtm !== undefined && (
                <Money value={openMtm} pnl compact className="text-[11px]" />
              )}
              {to === '/events' && imminent > 0 && (
                <span
                  className="num rounded bg-loss/15 px-1.5 text-[10px] font-semibold text-loss"
                  title="High-impact events today or tomorrow"
                >
                  {imminent}
                </span>
              )}
              {to === '/tokens' && tokenIssue && (
                <span className="size-2 rounded-full bg-loss" aria-label="needs attention" />
              )}
            </NavLink>
            {children && (
              <div className="mt-0.5 mb-1 ml-[1.15rem] space-y-0.5 border-l pl-2">
                {children.map((c) => (
                  <NavLink
                    key={c.to}
                    to={c.to}
                    end
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'block rounded-md px-2.5 py-1.5 text-[13px] transition-colors',
                        isActive
                          ? 'font-medium text-sidebar-accent-foreground'
                          : 'text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground',
                      )
                    }
                  >
                    {c.label}
                  </NavLink>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>
      <button
        type="button"
        onClick={() => setPrivacy(!privacy)}
        className="m-2 flex items-center justify-between rounded-md px-2.5 py-2 text-xs text-muted-foreground hover:bg-sidebar-accent/50 hover:text-foreground"
        aria-pressed={privacy}
      >
        <span>Privacy mode</span>
        {privacy ? <EyeOff className="size-4 text-primary" /> : <Eye className="size-4" />}
      </button>
    </div>
  )
}

const THEME_OPTIONS: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'charcoal', label: 'Charcoal', icon: Moon },
  { value: 'light', label: 'Light', icon: Sun },
]

function ThemeSwitch() {
  const { theme, setTheme } = usePrefs()
  return (
    <div className="hidden items-center rounded-md border bg-panel p-0.5 text-xs md:inline-flex">
      {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          onClick={() => setTheme(value)}
          aria-pressed={theme === value}
          className={cn(
            'flex items-center gap-1 rounded px-2 py-1 font-medium',
            theme === value
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <Icon className="size-3" />
          {label}
        </button>
      ))}
    </div>
  )
}

function Ticker({ symbol }: { symbol: string }) {
  const { data } = useSpot(symbol)
  return (
    <div className="flex items-baseline gap-1.5 whitespace-nowrap">
      <span className="text-xs font-semibold text-muted-foreground">{symbol}</span>
      <span className="num text-sm font-semibold">{data ? num(data.spot) : '—'}</span>
      {data?.atmIv != null && (
        <span className="num hidden text-[11px] text-muted-foreground lg:inline">
          IV {pct(data.atmIv)}
        </span>
      )}
    </div>
  )
}

function TopBar({ onMenu }: { onMenu: () => void }) {
  const { pathname } = useLocation()
  const health = useHealth()
  const sub = NAV.flatMap((n) => n.children ?? []).find((c) => c.to === pathname)
  const page = sub ?? NAV.find((n) => (n.to === '/' ? pathname === '/' : pathname.startsWith(n.to)))
  const open = health.data?.market_open

  return (
    <header className="flex h-14 items-center gap-3 border-b bg-card px-4">
      <button
        type="button"
        className="rounded-md p-1.5 text-muted-foreground hover:bg-accent lg:hidden"
        onClick={onMenu}
        aria-label="Open menu"
      >
        <Menu className="size-5" />
      </button>
      <h1 className="truncate text-sm font-semibold">{page?.title ?? 'ORCA'}</h1>
      <div className="ml-auto flex items-center gap-4">
        <ThemeSwitch />
        <div className="flex items-center gap-2 text-xs">
          <span className="hidden text-muted-foreground sm:inline">Market</span>
          <span
            className={cn(
              'rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wide',
              open === undefined
                ? 'text-muted-foreground'
                : open
                  ? 'border-profit/40 bg-profit/10 text-profit'
                  : 'border-loss/40 bg-loss/10 text-loss',
            )}
          >
            {open === undefined ? '…' : open ? 'OPEN' : 'CLOSED'}
          </span>
        </div>
        <div className="hidden items-center gap-4 sm:flex">
          {(health.data?.universe ?? []).map((s) => (
            <Ticker key={s} symbol={s} />
          ))}
        </div>
        <AccountMenu />
      </div>
    </header>
  )
}

/** One line of what ORCA is wired to - the equivalent of a "Brokers:" strip. */
function StatusStrip() {
  const { data, isError } = useHealth()
  if (isError)
    return (
      <div className="border-b bg-loss/10 px-4 py-1.5 text-xs text-loss">
        Cannot reach the ORCA API. Is <code>orca serve</code> running?
      </div>
    )
  if (!data) return <div className="h-8 border-b" />
  const feed = String(data.feed.provider ?? '?')
  const gateway = String(data.gateway.gateway ?? '?')
  const live = Boolean(data.gateway.live)
  const chip = 'rounded border bg-panel px-1.5 py-0.5 font-medium text-foreground'
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b px-4 py-1.5 text-xs text-muted-foreground">
      <span>
        Feed: <span className={chip}>{feed}</span>
      </span>
      <span>
        Orders:{' '}
        <span className={cn(chip, live && 'border-warn/50 text-warn')}>
          {gateway}
          {live ? ' · LIVE' : ''}
        </span>
      </span>
      <span>
        Trading:{' '}
        <span className={cn(chip, data.trading_enabled ? 'text-profit' : 'text-muted-foreground')}>
          {data.trading_enabled ? 'enabled' : 'off'}
        </span>
      </span>
      <span>
        Model:{' '}
        <span className={cn(chip, data.model.synthetic && 'text-warn')}>
          {data.model.name}
          {data.model.synthetic ? ' (synthetic)' : ''}
        </span>
      </span>
      <span className="ml-auto">env: {data.env}</span>
    </div>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false)
  return (
    <div className="flex h-dvh overflow-hidden">
      <aside className="hidden w-56 shrink-0 border-r lg:block">
        <Sidebar />
      </aside>
      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-60 border-r shadow-xl">
            <button
              type="button"
              className="absolute top-3 right-3 rounded p-1 text-muted-foreground hover:bg-accent"
              onClick={() => setMenuOpen(false)}
              aria-label="Close menu"
            >
              <X className="size-4" />
            </button>
            <Sidebar onNavigate={() => setMenuOpen(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onMenu={() => setMenuOpen(true)} />
        <StatusStrip />
        <main className="flex-1 overflow-y-auto p-4">{children}</main>
      </div>
      <TokenPrompt />
    </div>
  )
}
