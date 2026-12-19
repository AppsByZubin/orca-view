import type { components } from './schema'

type S = components['schemas']

/**
 * A response as the server actually sends it. FastAPI lists fields that have
 * defaults (e.g. `legs: list = []`) as optional in OpenAPI, but always
 * includes them in responses - so for responses every field is present.
 * (Fields can still be null where the API says so.)
 */
export type Out<T> = T extends (infer U)[]
  ? Out<U>[]
  : T extends object
    ? { [K in keyof T]-?: Out<Exclude<T[K], undefined>> }
    : T

// Response shapes, generated from ORCA's OpenAPI spec (src/api/schema.d.ts).
export type Health = Out<S['HealthOut']>
export type Underlying = Out<S['UnderlyingOut']>
export type Chain = Out<S['ChainOut']>
export type OptionQuote = Out<S['OptionQuoteOut']>
export type Candidate = Out<S['CandidateOut']>
export type CandidateLeg = Out<S['LegOut']>
export type Trade = Out<S['TradeOut']>
export type TradeLeg = Out<S['TradeLegOut']>
export type Order = Out<S['OrderOut']>
export type OrderFill = Out<S['OrderFillOut']>
export type Payoff = Out<S['PayoffOut']>
export type ModelInfo = Out<S['ModelInfoOut']>
export type BrokerToken = Out<S['BrokerTokenOut']>
export type Probability = Out<S['ProbabilityOut']>
export type StrikeProbability = Out<S['StrikeProbabilityOut']>
export type MarketEvent = Out<S['MarketEventOut']>
export type EventSource = Out<S['EventSourceOut']>
export type CustomPreview = Out<S['CustomPreviewOut']>
export type Position = Out<S['PositionOut']>
export type PositionLeg = Out<S['PositionLegOut']>
export type CustomPreviewLeg = Out<S['CustomLegOut']>
export type CustomStructure = Out<S['CustomStructureOut']>
export type CustomAdjust = Out<S['CustomAdjustOut']>
export type BrokerId = 'kite' | 'upstox'

/** POST /api/market/resync - typed `dict` server-side, so spelled out here. */
export type ResyncResult = {
  ts: string
  feed: { provider: string; ok: boolean; fallback: boolean; error?: string }
  spots: { symbol: string; spot: number | null; error: string | null }[]
  events: { ran: boolean; sources?: number; failed?: string[]; error?: string }
  scan: { ran: boolean; candidates?: number; error?: string; reason?: string }
}

// Request bodies keep their optional fields.
export type ScanRequest = S['ScanRequest']
export type TradeUpdate = S['TradeUpdateRequest']
export type TrainRequest = S['TrainRequest']
export type CustomLegsRequest = S['CustomLegsRequest']
export type CustomTradeRequest = S['CustomTradeRequest']
export type CustomAdjustRequest = S['CustomAdjustRequest']

// These endpoints return plain dicts in ORCA, so OpenAPI has no schema for
// them. Typed by hand from orca/services/tracker.py and orca/web/api/*.py -
// keep in sync if those change.
export type Alert = { level: string; code: string; message: string; ts: string }

export type Portfolio = {
  open_trades: number
  open_mtm: number
  realized_today: number
  margin_blocked: number
  net_delta: number
  net_theta: number
  net_vega: number
  by_underlying: Record<
    string,
    { mtm: number; delta: number; theta: number; vega: number; trades: number }
  >
  alerts: Alert[]
}

export type HistoryPoint = {
  ts: string
  mtm: number
  spot: number | null
  net_delta: number | null
  net_theta: number | null
}

export type MarketContext = {
  underlying: string
  expiry: string
  spot: number
  context: Record<string, number>
}

export type ModelFeatures = {
  is_fitted: boolean
  importance: Record<string, number>
  metadata: {
    name: string
    trained_at: string
    n_samples: number
    n_features: number
    features: string[]
    metrics: Record<string, number>
    [key: string]: unknown
  }
}

export type TrackAllResult = {
  tracked: number
  actions: { trade_id: number; action: string; mtm: number; alerts: Alert[] }[]
  summary: Portfolio
}
