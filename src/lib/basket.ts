// The custom order being built: picked on the Option Chain or the Custom
// order page, priced and placed from the latter. Kept in localStorage, so it
// survives moving between pages and reloads, and stays in step across tabs.
import { useSyncExternalStore } from 'react'

export type OptionType = 'CE' | 'PE'
export type OrderSide = 'BUY' | 'SELL'
export type BasketLeg = { strike: number; option_type: OptionType; side: OrderSide; lots: number }
export type Basket = { underlying: string; expiry: string; legs: BasketLeg[] }

/** The API takes at most this many legs per trade. */
export const MAX_LEGS = 8

const KEY = 'orca.customOrder'
const EVENT = 'orca:basket'
const EMPTY: Basket = { underlying: '', expiry: '', legs: [] }

let cachedRaw: string | null = null
let cached: Basket = EMPTY

function read(): Basket {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    return EMPTY
  }
  // Same string -> same object, or useSyncExternalStore re-renders forever.
  if (raw === cachedRaw) return cached
  cachedRaw = raw
  try {
    const b = raw ? (JSON.parse(raw) as Basket) : EMPTY
    cached = b && Array.isArray(b.legs) ? b : EMPTY
  } catch {
    cached = EMPTY
  }
  return cached
}

function write(b: Basket) {
  try {
    localStorage.setItem(KEY, JSON.stringify(b))
  } catch {
    /* storage full or blocked: the basket just will not persist */
  }
  window.dispatchEvent(new Event(EVENT))
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => e.key === KEY && onChange()
  window.addEventListener(EVENT, onChange)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(EVENT, onChange)
    window.removeEventListener('storage', onStorage)
  }
}

export const sameContract = (a: BasketLeg, strike: number, type: OptionType) =>
  a.strike === strike && a.option_type === type

/**
 * Add a leg. A trade has one underlying and one expiry, so a leg from another
 * one starts a new order ('restarted'). Picking a contract already in the
 * order sets its side, or adds a lot if the side is unchanged - one leg per
 * contract, as the API requires. 'full' means nothing was added.
 */
export function addLeg(
  underlying: string,
  expiry: string,
  leg: Omit<BasketLeg, 'lots'>,
): 'added' | 'restarted' | 'full' {
  const b = read()
  const fresh = b.underlying !== underlying || b.expiry !== expiry
  const legs = fresh ? [] : [...b.legs]
  const i = legs.findIndex((l) => sameContract(l, leg.strike, leg.option_type))
  if (i >= 0) {
    const cur = legs[i]
    legs[i] = cur.side === leg.side ? { ...cur, lots: cur.lots + 1 } : { ...cur, side: leg.side }
  } else {
    if (legs.length >= MAX_LEGS) return 'full'
    legs.push({ ...leg, lots: 1 })
  }
  write({ underlying, expiry, legs })
  return fresh && b.legs.length > 0 ? 'restarted' : 'added'
}

export function updateLeg(index: number, patch: Partial<BasketLeg>) {
  const b = read()
  write({ ...b, legs: b.legs.map((l, i) => (i === index ? { ...l, ...patch } : l)) })
}

export function removeLeg(index: number) {
  const b = read()
  write({ ...b, legs: b.legs.filter((_, i) => i !== index) })
}

/** Point the order at another underlying/expiry. Strikes do not carry across underlyings. */
export function setTarget(underlying: string, expiry: string) {
  const b = read()
  if (b.underlying === underlying && b.expiry === expiry) return
  write({ underlying, expiry, legs: b.underlying === underlying ? b.legs : [] })
}

/** Replace every leg at once (after a shift / width / hedge move). */
export function setLegs(legs: BasketLeg[]) {
  const b = read()
  write({ ...b, legs })
}

export function clearBasket() {
  const b = read()
  write({ ...b, legs: [] })
}

export function useBasket(): Basket {
  return useSyncExternalStore(subscribe, read, () => EMPTY)
}
