// Every call the UI makes to ORCA, wrapped as React Query hooks.
// Queries cache and auto-refresh; mutations refresh the affected queries.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './client'
import type {
  BrokerId,
  BrokerToken,
  Candidate,
  CustomAdjust,
  CustomAdjustRequest,
  CustomLegsRequest,
  CustomPreview,
  CustomTradeRequest,
  EventSource,
  MarketEvent,
  Order,
  Out,
  HistoryPoint,
  MarketContext,
  ModelFeatures,
  Probability,
  Portfolio,
  Position,
  ResyncResult,
  ScanRequest,
  TrackAllResult,
  Trade,
  TradeUpdate,
  TrainRequest,
} from './types'

/** FastAPI errors look like {"detail": "..."} or {"detail": {...}}. */
export class ApiError extends Error {}

function message(error: unknown, status: number): string {
  const detail = (error as { detail?: unknown } | undefined)?.detail
  if (typeof detail === 'string') return detail
  if (detail && typeof detail === 'object') {
    const d = detail as { error?: string; violations?: string[] }
    if (d.violations?.length) return `${d.error ?? 'Rejected'}: ${d.violations.join('; ')}`
    return JSON.stringify(detail)
  }
  return `Request failed (HTTP ${status})`
}

/**
 * Unwrap an openapi-fetch result: return the data, or throw a readable error.
 * The result is typed as Out<T> - see types.ts for why.
 */
async function call<T>(
  req: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<Out<T>> {
  const { data, error, response } = await req
  if (error !== undefined || !response.ok) throw new ApiError(message(error, response.status))
  return data as Out<T>
}

// ---- system ---------------------------------------------------------------
export const useHealth = () =>
  useQuery({
    queryKey: ['health'],
    queryFn: () => call(api.GET('/api/health')),
    refetchInterval: 15_000,
  })

export const useUnderlyings = () =>
  useQuery({
    queryKey: ['underlyings'],
    queryFn: () => call(api.GET('/api/market/underlyings')),
    staleTime: Infinity,
  })

// ---- market ---------------------------------------------------------------
export const useExpiries = (symbol: string) =>
  useQuery({
    queryKey: ['expiries', symbol],
    queryFn: () => call(api.GET('/api/market/expiries', { params: { query: { symbol } } })),
    staleTime: 5 * 60_000,
  })

export const useChain = (symbol: string, expiry?: string, strikes = 12) =>
  useQuery({
    queryKey: ['chain', symbol, expiry ?? 'nearest', strikes],
    queryFn: () =>
      call(api.GET('/api/market/chain', { params: { query: { symbol, expiry, strikes } } })),
    refetchInterval: 15_000,
    placeholderData: keepPreviousData,
  })

/** Spot + ATM IV for the top-bar ticker: the chain trimmed to one strike. */
export const useSpot = (symbol: string) =>
  useQuery({
    queryKey: ['spot', symbol],
    queryFn: () =>
      call(api.GET('/api/market/chain', { params: { query: { symbol, strikes: 1 } } })),
    refetchInterval: 15_000,
    select: (c) => ({ spot: c.spot, atmIv: c.atm_iv, ts: c.ts, source: c.source }),
  })

/**
 * Resync: the server re-reads the broker token, rebuilds the feed, fetches
 * spots, pulls due event sources and re-ranks the scanner. Then every query
 * in the app is invalidated - the open page refetches now, the others as soon
 * as they are opened - so spot, chain, orders, scanner, events and model
 * pages all show fresh data. Invalidated even if the server step fails.
 */
export const useResync = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () =>
      (await call(api.POST('/api/market/resync'))) as unknown as ResyncResult,
    onSettled: () => qc.invalidateQueries(),
  })
}

export const useMarketContext = (symbol: string) =>
  useQuery({
    queryKey: ['context', symbol],
    queryFn: async () =>
      (await call(
        api.GET('/api/market/context', { params: { query: { symbol } } }),
      )) as unknown as MarketContext,
    refetchInterval: 60_000,
  })

// ---- signals --------------------------------------------------------------
export const useSignals = (limit = 50) =>
  useQuery({
    queryKey: ['signals', limit],
    queryFn: () => call(api.GET('/api/signals', { params: { query: { limit } } })),
    refetchInterval: 60_000,
  })

export const useScan = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: Partial<ScanRequest>): Promise<Candidate[]> =>
      call(api.POST('/api/signals/scan', { body: body as ScanRequest })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['signals'] }),
  })
}

// ---- trades ---------------------------------------------------------------
export const usePortfolio = () =>
  useQuery({
    queryKey: ['portfolio'],
    queryFn: async () => (await call(api.GET('/api/portfolio'))) as unknown as Portfolio,
    refetchInterval: 10_000,
  })

export const useTrades = (status?: string) =>
  useQuery({
    queryKey: ['trades', status ?? 'all'],
    queryFn: () =>
      call(api.GET('/api/trades', { params: { query: { status, limit: 500 } } })),
    refetchInterval: 10_000,
  })

export const useTradeHistory = (tradeId?: number) =>
  useQuery({
    queryKey: ['trade-history', tradeId],
    enabled: tradeId !== undefined,
    queryFn: async () =>
      (await call(
        api.GET('/api/trades/{trade_id}/history', { params: { path: { trade_id: tradeId! } } }),
      )) as unknown as HistoryPoint[],
    refetchInterval: 15_000,
  })

export const usePayoff = (tradeId?: number) =>
  useQuery({
    queryKey: ['trade-payoff', tradeId],
    enabled: tradeId !== undefined,
    queryFn: () =>
      call(api.GET('/api/trades/{trade_id}/payoff', { params: { path: { trade_id: tradeId! } } })),
    refetchInterval: 30_000,
  })

/**
 * A trade marked at live LTPs - booked / unbooked, max profit / loss,
 * breakevens, greeks, decay. Read-only server-side, so it is polled every
 * 10 s while the position is open; a closed one is fetched once.
 */
export const usePosition = (tradeId: number | undefined, live: boolean) =>
  useQuery({
    queryKey: ['trade-position', tradeId],
    enabled: tradeId !== undefined,
    queryFn: (): Promise<Position> =>
      call(api.GET('/api/trades/{trade_id}/position', { params: { path: { trade_id: tradeId! } } })),
    refetchInterval: live ? 10_000 : false,
    placeholderData: keepPreviousData,
  })

/** After any trade change, refresh everything that shows trade data. */
function useRefreshTrades() {
  const qc = useQueryClient()
  return () =>
    Promise.all(
      ['trades', 'portfolio', 'trade-history', 'trade-payoff', 'trade-position', 'orders'].map((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      ),
    )
}

export const useTrackTrade = () => {
  const refresh = useRefreshTrades()
  return useMutation({
    mutationFn: (tradeId: number): Promise<Trade> =>
      call(api.POST('/api/trades/{trade_id}/track', { params: { path: { trade_id: tradeId } } })),
    onSuccess: refresh,
  })
}

export const useTrackAll = () => {
  const refresh = useRefreshTrades()
  return useMutation({
    mutationFn: async () =>
      (await call(api.POST('/api/portfolio/track'))) as unknown as TrackAllResult,
    onSuccess: refresh,
  })
}

export const useExitTrade = () => {
  const refresh = useRefreshTrades()
  return useMutation({
    mutationFn: (tradeId: number): Promise<Trade> =>
      call(
        api.POST('/api/trades/{trade_id}/exit', {
          params: { path: { trade_id: tradeId }, query: { reason: 'manual-ui' } },
        }),
      ),
    onSuccess: refresh,
  })
}

export const useExitLeg = () => {
  const refresh = useRefreshTrades()
  return useMutation({
    mutationFn: ({ tradeId, legId }: { tradeId: number; legId: number }): Promise<Trade> =>
      call(
        api.POST('/api/trades/{trade_id}/legs/{leg_id}/exit', {
          params: { path: { trade_id: tradeId, leg_id: legId }, query: { reason: 'manual-ui' } },
        }),
      ),
    onSuccess: refresh,
  })
}

/** Close a chosen set of legs together (sold legs first, hedges last). */
export const useExitLegs = () => {
  const refresh = useRefreshTrades()
  return useMutation({
    mutationFn: ({ tradeId, legIds }: { tradeId: number; legIds: number[] }): Promise<Trade> =>
      call(
        api.POST('/api/trades/{trade_id}/exit-legs', {
          params: { path: { trade_id: tradeId } },
          body: { leg_ids: legIds, reason: 'manual-ui' },
        }),
      ),
    onSuccess: refresh,
  })
}

export const useUpdateTrade = () => {
  const refresh = useRefreshTrades()
  return useMutation({
    mutationFn: ({ tradeId, body }: { tradeId: number; body: TradeUpdate }): Promise<Trade> =>
      call(
        api.PATCH('/api/trades/{trade_id}', { params: { path: { trade_id: tradeId } }, body }),
      ),
    onSuccess: refresh,
  })
}

export const useTakeSignal = () => {
  const refresh = useRefreshTrades()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { signal_id: number; lots: number; auto_exit: boolean }): Promise<Trade> =>
      call(api.POST('/api/trades/from-signal', { body: { ...body, place: true } })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['signals'] })
      return refresh()
    },
  })
}

// ---- custom trades --------------------------------------------------------
/**
 * Live pricing of a hand-built leg set: payoff, greeks, margin and the risk
 * checks placing it would run. Re-priced on the chain's 15-second cadence.
 */
export const useCustomPreview = (order: CustomLegsRequest | null) =>
  useQuery({
    queryKey: ['custom-preview', order],
    enabled: order !== null && order.legs.length > 0,
    queryFn: (): Promise<CustomPreview> =>
      call(api.POST('/api/trades/custom/preview', { body: order! })),
    refetchInterval: 15_000,
    placeholderData: keepPreviousData,
    retry: false, // a 422 (bad leg) will not fix itself
  })

/** Shift / width / hedge, in strike steps. The server returns the moved legs. */
export const useAdjustCustom = () =>
  useMutation({
    mutationFn: (body: CustomAdjustRequest): Promise<CustomAdjust> =>
      call(api.POST('/api/trades/custom/adjust', { body })),
  })

export const usePlaceCustom = () => {
  const refresh = useRefreshTrades()
  return useMutation({
    mutationFn: (body: CustomTradeRequest): Promise<Trade> =>
      call(api.POST('/api/trades/custom', { body })),
    onSuccess: refresh,
  })
}

// ---- orders ---------------------------------------------------------------
export type OrderQuery = {
  start?: string // first IST date placed, "YYYY-MM-DD"
  end?: string // last IST date placed, inclusive
  trade_id?: number
}

/** Every order ORCA sent, newest first. Status/purpose filters are applied client-side. */
export const useOrders = (q: OrderQuery) =>
  useQuery({
    queryKey: ['orders', q.start ?? '', q.end ?? '', q.trade_id ?? ''],
    queryFn: (): Promise<Order[]> =>
      call(api.GET('/api/orders', { params: { query: { ...q, limit: 2000 } } })),
    refetchInterval: 10_000,
    placeholderData: keepPreviousData,
  })

// ---- model ----------------------------------------------------------------
/** Market-implied expiry distribution + per-strike probabilities. Follows the chain's cadence. */
export const useProbability = (symbol: string, expiry?: string, strikes = 12) =>
  useQuery({
    queryKey: ['probability', symbol, expiry ?? 'nearest', strikes],
    queryFn: (): Promise<Probability> =>
      call(api.GET('/api/model/probability', { params: { query: { symbol, expiry, strikes } } })),
    refetchInterval: 15_000,
    placeholderData: keepPreviousData,
  })

export const useModel = () =>
  useQuery({ queryKey: ['model'], queryFn: () => call(api.GET('/api/model')) })

export const useModelFeatures = () =>
  useQuery({
    queryKey: ['model-features'],
    queryFn: async () =>
      (await call(api.GET('/api/model/features'))) as unknown as ModelFeatures,
  })

export const useTrain = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (body: Partial<TrainRequest>) =>
      (await call(api.POST('/api/model/train', { body: body as TrainRequest }))) as unknown as {
        name: string
        synthetic: boolean
        metrics: Record<string, number>
      },
    onSuccess: () =>
      Promise.all(
        ['model', 'model-features', 'health'].map((k) => qc.invalidateQueries({ queryKey: [k] })),
      ),
  })
}

// ---- market events --------------------------------------------------------
// Stored by ORCA's daily events job, so reading them is cheap (no publisher calls).
/** Events between two IST dates ("YYYY-MM-DD"), both inclusive. */
export const useEvents = (start: string, end: string) =>
  useQuery({
    queryKey: ['events', start, end],
    queryFn: (): Promise<MarketEvent[]> =>
      call(api.GET('/api/events', { params: { query: { start, end } } })),
    refetchInterval: 5 * 60_000,
    placeholderData: keepPreviousData,
  })

export const useEventSources = () =>
  useQuery({
    queryKey: ['event-sources'],
    queryFn: (): Promise<EventSource[]> => call(api.GET('/api/events/sources')),
    refetchInterval: 5 * 60_000,
  })

/** Pull now - every source, or just one. Slow: ORCA fetches the publishers' pages. */
export const useRefreshEvents = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (source?: string): Promise<EventSource[]> =>
      call(
        api.POST('/api/events/refresh', {
          params: { query: { force: true, source: source ? [source] : undefined } },
        }),
      ),
    onSuccess: () =>
      Promise.all(
        ['events', 'event-sources'].map((k) => qc.invalidateQueries({ queryKey: [k] })),
      ),
  })
}

// ---- broker login ---------------------------------------------------------
export async function brokerLoginUrl(broker: 'upstox' | 'kite'): Promise<string> {
  const res =
    broker === 'upstox'
      ? await call(api.GET('/api/auth/upstox/login'))
      : await call(api.GET('/api/auth/kite/login'))
  return (res as unknown as { login_url: string }).login_url
}

// ---- broker tokens --------------------------------------------------------
// Presence/expiry only (no broker call), so it is cheap to poll. Polling is
// what re-prompts when a token hits its morning cutoff while the app is open.
export const useBrokerTokens = () =>
  useQuery({
    queryKey: ['broker-tokens'],
    queryFn: (): Promise<BrokerToken[]> => call(api.GET('/api/tokens')),
    refetchInterval: 60_000,
  })

/** A token change rebuilds the feed/gateway server-side; refresh what shows it. */
function useRefreshTokens() {
  const qc = useQueryClient()
  return () =>
    Promise.all(['broker-tokens', 'health'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
}

export const useSaveToken = () => {
  const refresh = useRefreshTokens()
  return useMutation({
    mutationFn: ({ broker, token }: { broker: BrokerId; token: string }): Promise<BrokerToken> =>
      call(
        api.PUT('/api/tokens/{broker}', {
          params: { path: { broker } },
          body: { access_token: token },
        }),
      ),
    onSuccess: refresh,
  })
}

export const useVerifyToken = () => {
  const refresh = useRefreshTokens()
  return useMutation({
    mutationFn: (broker: BrokerId): Promise<BrokerToken> =>
      call(api.POST('/api/tokens/{broker}/verify', { params: { path: { broker } } })),
    onSuccess: refresh,
  })
}

export const useDeleteToken = () => {
  const refresh = useRefreshTokens()
  return useMutation({
    mutationFn: (broker: BrokerId): Promise<BrokerToken> =>
      call(api.DELETE('/api/tokens/{broker}', { params: { path: { broker } } })),
    onSuccess: refresh,
  })
}
