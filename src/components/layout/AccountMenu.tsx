import { KeyRound, LogOut } from 'lucide-react'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useBrokerTokens } from '@/api/hooks'
import { Tag } from '@/components/common'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuth } from '@/lib/auth'
import { attentionKey, STATE_LABEL, STATE_TONE, tokenState, tokenSummary } from '@/lib/tokens'

/** Avatar in the top bar: who is signed in, broker tokens, sign out. */
export function AccountMenu() {
  const { session, logout } = useAuth()
  const navigate = useNavigate()
  const tokens = useBrokerTokens()
  const attention = (tokens.data ?? []).filter((t) => t.needs_attention).length
  const name = session?.username ?? ''

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Account menu for ${name}${attention ? `, ${attention} token(s) need attention` : ''}`}
          className="relative grid size-8 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground uppercase ring-offset-2 ring-offset-card outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring"
        >
          {name.slice(0, 2) || '?'}
          {attention > 0 && (
            <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-card bg-loss" />
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>
          <div className="font-semibold">{name}</div>
          <div className="text-xs font-normal text-muted-foreground">Signed in to ORCA</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/tokens')}>
          <KeyRound />
          <span className="flex-1">Broker tokens</span>
          {tokens.data && (
            <Tag tone={attention ? 'loss' : 'profit'}>{attention ? `${attention} to fix` : 'OK'}</Tag>
          )}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={logout}>
          <LogOut />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const DISMISS_KEY = 'orca.tokenPromptDismissed'

function readDismissed(): string {
  try {
    return sessionStorage.getItem(DISMISS_KEY) ?? ''
  } catch {
    return ''
  }
}

/**
 * Checks the broker tokens after sign-in, and again every minute, and asks
 * for new ones when any is missing or expired. "Later" holds off only until
 * something else changes (another token expires, a new one is rejected) or
 * the browser session ends.
 */
export function TokenPrompt() {
  const { data } = useBrokerTokens()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [dismissed, setDismissed] = useState(readDismissed)

  const key = data ? attentionKey(data) : ''
  const open = key !== '' && key !== dismissed && pathname !== '/tokens'
  const issues = (data ?? []).filter((t) => t.needs_attention)

  const later = () => {
    setDismissed(key)
    try {
      sessionStorage.setItem(DISMISS_KEY, key)
    } catch {
      /* prompt just comes back on reload */
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && later()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Broker tokens need updating</DialogTitle>
          <DialogDescription>
            ORCA needs today’s access tokens to fetch live quotes and place orders.
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-2">
          {issues.map((t) => (
            <li key={t.broker} className="rounded-md border bg-panel/60 p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{t.label}</span>
                <Tag tone={STATE_TONE[tokenState(t)]}>{STATE_LABEL[tokenState(t)]}</Tag>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{tokenSummary(t)}</p>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={later}>
            Later
          </Button>
          <Button onClick={() => navigate('/tokens')}>
            <KeyRound />
            Add tokens
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
