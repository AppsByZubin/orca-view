// Tokens: the daily Zerodha Kite and Upstox access tokens ORCA trades and quotes with.
import { ExternalLink, KeyRound, RefreshCw, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import {
  brokerLoginUrl,
  useBrokerTokens,
  useDeleteToken,
  useSaveToken,
  useVerifyToken,
} from '@/api/hooks'
import type { BrokerId, BrokerToken } from '@/api/types'
import { Panel, StateMessage, Tag } from '@/components/common'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { dateTimeIST } from '@/lib/format'
import { BROKER_ROLE, STATE_LABEL, STATE_TONE, tokenState, tokenSummary } from '@/lib/tokens'
import { cn } from '@/lib/utils'

export default function TokensPage() {
  const tokens = useBrokerTokens()

  if (tokens.isPending) return <StateMessage kind="loading" />
  if (tokens.isError) return <StateMessage kind="error">{tokens.error.message}</StateMessage>

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <p className="text-sm text-muted-foreground">
        Both brokers issue an access token each time you log in, and it stops working the next
        morning: Zerodha Kite at <span className="text-foreground">06:00 IST</span> and Upstox at{' '}
        <span className="text-foreground">03:30 IST</span>. Paste each day’s tokens here. ORCA
        stores them and switches to them without a restart.
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {tokens.data.map((t) => (
          <TokenCard key={t.broker} token={t} />
        ))}
      </div>
    </div>
  )
}

function TokenCard({ token: t }: { token: BrokerToken }) {
  const broker = t.broker as BrokerId
  const state = tokenState(t)
  const [value, setValue] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [gettingUrl, setGettingUrl] = useState(false)
  const save = useSaveToken()
  const verify = useVerifyToken()
  const remove = useDeleteToken()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate(
      { broker, token: value.trim() },
      {
        onSuccess: (res) => {
          setValue('')
          if (res.verified === null)
            toast.warning(`${t.label} token saved, but not checked: ${res.verify_detail}`)
          // The detail names the account (and any missing F&O segment).
          else toast.success(`Saved. ${res.verify_detail ?? `${t.label} accepted the token`}`)
        },
        onError: (err) => toast.error(err.message),
      },
    )
  }

  const check = () =>
    verify.mutate(broker, {
      onSuccess: (res) => {
        if (res.verified) toast.success(res.verify_detail ?? 'Token works')
        else if (res.verified === false) toast.error(res.verify_detail ?? 'Token rejected')
        else toast.warning(res.verify_detail ?? 'Could not check the token')
      },
      onError: (err) => toast.error(err.message),
    })

  const openLogin = async () => {
    setGettingUrl(true)
    try {
      window.open(await brokerLoginUrl(broker), '_blank', 'noopener')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setGettingUrl(false)
    }
  }

  return (
    <Panel
      className={cn(t.needs_attention && 'border-loss/50')}
      title={
        <span className="flex items-center gap-2">
          <KeyRound className="size-4 text-muted-foreground" />
          {t.label}
          <span className="text-xs font-normal text-muted-foreground">{BROKER_ROLE[broker]}</span>
        </span>
      }
      actions={<Tag tone={STATE_TONE[state]}>{STATE_LABEL[state]}</Tag>}
      bodyClassName="space-y-4"
    >
      <div className="space-y-1.5 text-sm">
        <p className={cn(t.needs_attention ? 'text-loss' : 'text-foreground')}>{tokenSummary(t)}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {t.token_hint && (
            <>
              <dt>Token</dt>
              <dd className="num text-foreground">{t.token_hint}</dd>
            </>
          )}
          {t.saved_at && (
            <>
              <dt>Added</dt>
              <dd className="text-foreground">{dateTimeIST(t.saved_at)} IST</dd>
            </>
          )}
          <dt>Used by ORCA</dt>
          <dd className="text-foreground">
            {t.in_use
              ? 'Yes'
              : broker === 'kite'
                ? 'No. Orders go to the paper gateway.'
                : 'No. Quotes come from the mock feed.'}
          </dd>
        </dl>
      </div>

      <form onSubmit={submit} className="space-y-1.5">
        <Label htmlFor={`token-${broker}`}>
          {t.has_token ? 'Replace with today’s token' : 'Today’s access token'}
        </Label>
        <div className="flex gap-2">
          <Input
            id={`token-${broker}`}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={`Paste the ${t.label} access token`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <Button type="submit" disabled={!value.trim() || save.isPending}>
            {save.isPending ? 'Checking…' : 'Save'}
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          {t.label} is asked to confirm the token before it is saved.
        </p>
      </form>

      <div className="flex flex-wrap gap-2 border-t pt-3">
        <Button
          variant="outline"
          size="sm"
          onClick={openLogin}
          disabled={!t.api_key_configured || gettingUrl}
          title={t.api_key_configured ? undefined : 'Set the API key in ORCA’s .env first'}
        >
          <ExternalLink />
          Log in to {t.label}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={check}
          disabled={!t.has_token || verify.isPending}
        >
          <RefreshCw className={cn(verify.isPending && 'animate-spin')} />
          Check with broker
        </Button>
        {t.source === 'saved' && (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto text-loss hover:text-loss"
            onClick={() => setConfirmRemove(true)}
          >
            <Trash2 />
            Remove
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title={`Remove the ${t.label} token?`}
        description={
          broker === 'kite'
            ? 'ORCA falls back to the paper gateway until a new token is added.'
            : 'ORCA falls back to the mock feed until a new token is added.'
        }
        confirmLabel="Remove"
        destructive
        pending={remove.isPending}
        onConfirm={() =>
          remove.mutate(broker, {
            onSuccess: () => {
              setConfirmRemove(false)
              toast.success(`${t.label} token removed`)
            },
            onError: (err) => toast.error(err.message),
          })
        }
      />
    </Panel>
  )
}
