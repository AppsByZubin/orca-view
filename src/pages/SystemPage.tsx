// System: what ORCA is connected to, the instrument universe, a pointer to broker tokens.
import { KeyRound } from 'lucide-react'
import { Link } from 'react-router'
import { useHealth, useUnderlyings } from '@/api/hooks'
import { Panel, Stat, StateMessage, Tag } from '@/components/common'
import { Button } from '@/components/ui/button'
import { num } from '@/lib/format'

export default function SystemPage() {
  const health = useHealth()
  const und = useUnderlyings()
  const h = health.data

  if (health.isPending) return <StateMessage kind="loading" />
  if (health.isError) return <StateMessage kind="error">{health.error.message}</StateMessage>

  return (
    <div className="space-y-4">
      <Panel title="Health" bodyClassName="space-y-6">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          <Stat label="API" value={<Tag tone={h!.ok ? 'profit' : 'loss'}>{h!.ok ? 'OK' : 'Down'}</Tag>} />
          <Stat label="Environment" value={h!.env} />
          <Stat label="Version" value={h!.version} />
          <Stat label="Market" value={h!.market_open ? 'Open' : 'Closed'} />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <KeyValues title="Market data feed" data={h!.feed} />
          <KeyValues title="Order gateway" data={h!.gateway} />
        </div>
        <p className="text-xs text-muted-foreground">
          Real orders are sent only when the gateway is <code>kite</code> and{' '}
          <code>ORCA_TRADING_ENABLED=true</code>. Currently trading is{' '}
          <span className={h!.trading_enabled ? 'text-profit' : 'text-foreground'}>
            {h!.trading_enabled ? 'enabled' : 'off'}
          </span>
          .
        </p>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel title="Universe" bodyClassName="p-0 overflow-x-auto">
          {und.isPending ? (
            <StateMessage kind="loading" />
          ) : (
            <table className="w-full min-w-[520px] text-sm">
              <thead className="border-b bg-panel/60 text-[10px] tracking-wide text-muted-foreground uppercase">
                <tr>
                  <th className="px-4 py-2 text-left font-semibold">Symbol</th>
                  <th className="px-4 py-2 text-left font-semibold">Name</th>
                  <th className="px-4 py-2 text-right font-semibold">Lot size</th>
                  <th className="px-4 py-2 text-right font-semibold">Strike step</th>
                  <th className="px-4 py-2 text-left font-semibold">Exchange</th>
                  <th className="px-4 py-2 text-left font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {(und.data ?? []).map((u) => (
                  <tr key={u.symbol} className="border-b last:border-0">
                    <td className="px-4 py-2.5 font-semibold text-primary">{u.symbol}</td>
                    <td className="px-4 py-2.5">{u.name}</td>
                    <td className="num px-4 py-2.5 text-right">{u.lot_size}</td>
                    <td className="num px-4 py-2.5 text-right">{num(u.strike_step, 0)}</td>
                    <td className="px-4 py-2.5">{u.option_exchange}</td>
                    <td className="px-4 py-2.5">
                      <Tag tone={u.enabled ? 'profit' : 'muted'}>{u.enabled ? 'Enabled' : 'Off'}</Tag>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title="Broker tokens" className="self-start" bodyClassName="space-y-3">
          <p className="text-xs text-muted-foreground">
            Both brokers issue a daily access token. Log in to each broker, then paste the token
            on the Tokens page. ORCA stores it and tracks when it expires.
          </p>
          <Button asChild variant="outline" className="w-full justify-between">
            <Link to="/tokens">
              Manage tokens
              <KeyRound />
            </Link>
          </Button>
        </Panel>
      </div>
    </div>
  )
}

function KeyValues({ title, data }: { title: string; data: Record<string, unknown> }) {
  return (
    <div className="rounded-md border bg-panel/60 p-3">
      <h3 className="mb-2 text-xs font-semibold">{title}</h3>
      <dl className="space-y-1 text-xs">
        {Object.entries(data).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="num truncate">
              {typeof v === 'boolean' ? (
                <span className={v ? 'text-profit' : 'text-muted-foreground'}>{String(v)}</span>
              ) : (
                String(v ?? '—')
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
