export type TradeQuote = {
  /** The fewest slices that keep each one under the cap. */
  slices: number
  sliceTao: number
  /** What the whole order loses to slippage and the swap fee, as a positive percent: 4.23 is shown as "-4.23%". */
  costPct: number
  costTao: number
  /** Slippage of the largest slice on its own. */
  slicePct: number
}

/** Slices are sized 1.5% under the cap, so a small change in the pool does not pause the order. Same as config.py. */
const SLICE_MARGIN = 0.015

/** What the chain takes from every trade in a subnet pool, before the swap. Same as config.py. */
export const SWAP_FEE = 33 / 65535

/** Constant-product price impact of one swap, in percent. */
export function priceImpactPct(liquidityTao: number, amountTao: number) {
  if (amountTao <= 0) return 0
  return (amountTao / (liquidityTao + amountTao)) * 100
}

/** TAO a swap loses to slippage alone. */
export function slippageTao(liquidityTao: number, amountTao: number) {
  return (amountTao * priceImpactPct(liquidityTao, amountTao)) / 100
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
 * The slippage cap an order with a price limit is sliced by. A slice moves the price twice its slippage,
 * so this keeps one slice to half the limit, or none would ever fit under it. Same as amm.py.
 */
export function capUnderLimit(maxSlippagePct: number, priceLimitPct?: number) {
  return priceLimitPct ? Math.min(maxSlippagePct, priceLimitPct / 4) : maxSlippagePct
}

/** What a trade gives back after its cost: Alpha when staking, TAO when unstaking. */
export function amountReceived(liquidityTao: number, alphaPrice: number, amountTao: number, side: 'stake' | 'unstake') {
  const left = amountTao - quoteTrade(liquidityTao, amountTao).costTao
  return side === 'unstake' ? left : alphaPrice > 0 ? left / alphaPrice : 0
}

/** How many slices go out before the pool price passes the limit, if nobody else trades. */
export function slicesWithinLimit(
  { slices, sliceTao }: TradeQuote,
  liquidityTao: number,
  priceLimitPct: number,
  side: 'stake' | 'unstake'
) {
  if (sliceTao <= 0) return slices
  const limit = priceLimitPct / 100
  const fits = liquidityTao * (side === 'stake' ? Math.sqrt(1 + limit) - 1 : 1 / Math.sqrt(1 - limit) - 1)
  return Math.min(slices, Math.floor(fits / sliceTao + 1e-9))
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
  const fee = amount * SWAP_FEE
  const costTao = fee + slippageTao(liquidityTao, amount - fee)
  const costPct = amount > 0 ? (costTao / amount) * 100 : 0

  return { slices, sliceTao, costPct, costTao, slicePct: priceImpactPct(liquidityTao, sliceTao) }
}
