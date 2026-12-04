/**
 * Expiry payoff for scan candidates, computed in the browser (the API only
 * serves payoff for placed trades). Each leg: SELL earns (premium - intrinsic),
 * BUY earns (intrinsic - premium), times quantity.
 */
export function candidatePayoff(
  legs: { strike: number; option_type: string; side: string; quantity: number; ref_price?: number }[],
  spot: number,
  widthPct = 0.06,
  points = 161,
): [number, number][] {
  const strikes = legs.map((l) => l.strike)
  const lo = Math.min(spot * (1 - widthPct), ...strikes.map((s) => s * 0.99))
  const hi = Math.max(spot * (1 + widthPct), ...strikes.map((s) => s * 1.01))
  const out: [number, number][] = []
  for (let i = 0; i < points; i++) {
    const s = lo + ((hi - lo) * i) / (points - 1)
    let pnl = 0
    for (const l of legs) {
      const intrinsic =
        l.option_type === 'CE' ? Math.max(0, s - l.strike) : Math.max(0, l.strike - s)
      const sign = l.side === 'SELL' ? 1 : -1
      pnl += sign * ((l.ref_price ?? 0) - intrinsic) * l.quantity
    }
    out.push([Math.round(s * 100) / 100, Math.round(pnl * 100) / 100])
  }
  return out
}
