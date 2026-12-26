export type TradeQuote = {
  /** The fewest slices that keep each one under the cap. */
  slices: number
  sliceTao: number
  /** Slippage of the whole order, as a positive percent: 4.18 is shown as "-4.18%". */
  costPct: number
  costTao: number
  /** Slippage of the largest slice on its own. */
  slicePct: number
}

/** Slices are sized 1.5% under the cap, so a small change in the pool does not pause the order. Same as config.py. */
const SLICE_MARGIN = 0.015

/** Constant-product price impact of one swap, in percent. */
export function priceImpactPct(liquidityTao: number, amountTao: number) {
  if (amountTao <= 0) return 0
  return (amountTao / (liquidityTao + amountTao)) * 100
}

/** The most slices one order may have. The backend refuses more; keep in step with config.py. */
export const MAX_SLICES = 2000

/** How far a trade pushes the pool's price itself, in percent. Larger than the average slippage it pays. */
export function priceMovePct(liquidityTao: number, amountTao: number, side: 'stake' | 'unstake' = 'stake') {
  if (amountTao <= 0 || liquidityTao <= 0) return 0
  const ratio = (1 + amountTao / liquidityTao) ** 2
  return (side === 'stake' ? ratio - 1 : 1 - 1 / ratio) * 100
}

/**
 * What an order costs, and the slices that keep each one under `maxSlippagePct`.
 * The cost assumes nobody else trades while the order runs. Slicing does not lower it:
 * on mainnet most pool prices stay where a trade leaves them.
 */
export function quoteTrade(
  liquidityTao: number,
  amountTao: number,
  { maxSlippagePct = 0.5 }: { maxSlippagePct?: number } = {}
): TradeQuote {
  // With no pool to trade in, there is nothing to quote.
  const amount = Number.isFinite(amountTao) && liquidityTao > 0 ? Math.max(0, amountTao) : 0
  const cap = Math.max(0.01, maxSlippagePct) / 100 / (1 + SLICE_MARGIN)
  const largestSlice = (liquidityTao * cap) / (1 - cap)
  const slices = amount === 0 ? 1 : Math.max(1, Math.ceil(amount / largestSlice))
  const sliceTao = amount / slices
  const costPct = priceImpactPct(liquidityTao, amount)

  return { slices, sliceTao, costPct, costTao: (amount * costPct) / 100, slicePct: priceImpactPct(liquidityTao, sliceTao) }
}
