import type { BrokerToken } from '@/api/types'
import { dateTimeIST } from './format'

export type TokenState = 'valid' | 'env' | 'missing' | 'expired' | 'rejected'

export function tokenState(t: BrokerToken): TokenState {
  if (!t.has_token) return 'missing'
  if (t.rejected) return 'rejected'
  if (t.expired) return 'expired'
  return t.source === 'env' ? 'env' : 'valid'
}

export const STATE_LABEL: Record<TokenState, string> = {
  valid: 'Valid',
  env: 'From .env',
  missing: 'Missing',
  expired: 'Expired',
  rejected: 'Rejected',
}

export const STATE_TONE = {
  valid: 'profit',
  env: 'warn',
  missing: 'loss',
  expired: 'loss',
  rejected: 'loss',
} as const satisfies Record<TokenState, 'profit' | 'warn' | 'loss'>

/** One line on what is wrong (or right) with a token. */
export function tokenSummary(t: BrokerToken): string {
  switch (tokenState(t)) {
    case 'missing':
      return 'No token has been added.'
    case 'rejected':
      return `${t.label} rejected the token. It has been revoked or replaced.`
    case 'expired':
      return `Expired ${dateTimeIST(t.expires_at)} IST.`
    case 'env':
      return 'Read from the server’s .env, so ORCA can’t tell whether it has expired. Add today’s token here.'
    case 'valid':
      return `Valid until ${dateTimeIST(t.expires_at)} IST.`
  }
}

export const BROKER_ROLE: Record<string, string> = {
  kite: 'Order execution',
  upstox: 'Market data',
}

/** Stable key for "what needs attention", so dismissing the prompt only lasts until that changes. */
export function attentionKey(tokens: BrokerToken[]): string {
  return tokens
    .filter((t) => t.needs_attention)
    .map((t) => `${t.broker}:${tokenState(t)}:${t.saved_at ?? ''}`)
    .join('|')
}
