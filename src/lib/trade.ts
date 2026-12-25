export type TradeQuote = {
  /** Slices used to stay under the cap, never fewer than 10. */
  slices: number
  sliceTao: number
  /** Price impact as positive percents: 4.18 is shown as "-4.18%". */
  instantPct: number
  twapPct: number
  savedPct: number
  savedTao: number
}

/** Share of a slice's impact the pool has not recovered by the next one. */
export const CARRY = 0.015
const MIN_SLICES = 1

/** Constant-product price impact of one swap, in percent. */
export function priceImpactPct(liquidityTao: number, amountTao: number) {
  if (amountTao <= 0) return 0
  return (amountTao / (liquidityTao + amountTao)) * 100
}

/** The most slices one order may have. The backend refuses more; keep in step with config.py. */
export const MAX_SLICES = 2000

/** Whether slicing saves enough to show: at least 0.1% once rounded. */
export const hasSaving = (savedPct: number) => savedPct >= 0.05

/** How far a trade pushes the pool's price itself, in percent. Larger than the average slippage it pays. */
export function priceMovePct(liquidityTao: number, amountTao: number, side: 'stake' | 'unstake' = 'stake') {
  if (amountTao <= 0 || liquidityTao <= 0) return 0
  const ratio = (1 + amountTao / liquidityTao) ** 2
  return (side === 'stake' ? ratio - 1 : 1 - 1 / ratio) * 100
}

/**
 * Compares sending a trade at once with slicing it as a TWAP.
 * Pass `slices` to fix the count; otherwise it is raised until each slice
 * lands under `maxSlippagePct`.
 */
export function quoteTrade(
  liquidityTao: number,
  amountTao: number,
  { maxSlippagePct = 0.5, slices }: { maxSlippagePct?: number; slices?: number } = {}
): TradeQuote {
  // With no pool to trade in, there is nothing to quote.
  const amount = Number.isFinite(amountTao) && liquidityTao > 0 ? Math.max(0, amountTao) : 0
  const cap = Math.max(0.01, maxSlippagePct) / 100 / (1 + CARRY)
  const largestSlice = (liquidityTao * cap) / (1 - cap)
  const count = amount === 0 ? 1 : Math.max(1, slices ?? Math.max(MIN_SLICES, Math.ceil(amount / largestSlice)))
  const sliceTao = amount / count

  const instantPct = priceImpactPct(liquidityTao, amount)
  const carry = count > 1 ? 1 + CARRY : 1
  const twapPct = Math.min(instantPct, priceImpactPct(liquidityTao, sliceTao) * carry)
  const savedPct = instantPct - twapPct

  return { slices: count, sliceTao, instantPct, twapPct, savedPct, savedTao: (amount * savedPct) / 100 }
}
