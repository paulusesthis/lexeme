import { MAX_SLICES, quoteTrade } from './trade'

/** What the network charges to send one stake transaction, about 0.0009 TAO, with a little room. */
const FEE_PER_SLICE_TAO = 0.001

/** Cut to 4 decimals, never up: an amount we fill in must not come out larger than the balance. */
export function roundDown(tao: number) {
  // The small nudge stops 0.2909 * 10000 = 2908.9999... from losing a digit.
  return Math.max(0, Math.floor(tao * 10_000 + 1e-6) / 10_000)
}

/** A balance at the precision it can be typed: 1.008 → "1.008 TAO", 142.5 → "142.50 TAO" */
export function formatBalance(tao: number) {
  return `${roundDown(tao).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} TAO`
}

/** The most that can be staked once every slice's network fee is set aside. The sandbox pays no fees. */
export function stakeable(freeTao: number, slices: number, wallet: { mode: 'sandbox' | 'local' }) {
  return roundDown(wallet.mode === 'local' ? freeTao - slices * FEE_PER_SLICE_TAO : freeTao)
}

/** `stakeable`, for an order sliced to stay under a cap. Uses the slice count of the full balance, which is the most it can take. */
export function stakeableInSlices(
  freeTao: number,
  liquidityTao: number,
  maxSlippagePct: number,
  wallet: { mode: 'sandbox' | 'local' }
) {
  return stakeable(freeTao, quoteTrade(liquidityTao, freeTao, { maxSlippagePct }).slices, wallet)
}

/** Why an amount cannot be used, or '' if it can. */
export function balanceError(amountTao: number, balanceTao: number, maxTao: number, side: 'stake' | 'unstake') {
  if (amountTao <= maxTao) return ''
  if (balanceTao <= 0) return side === 'stake' ? 'You have no free TAO to stake.' : 'You have nothing staked on this subnet.'
  if (amountTao > balanceTao) {
    return `You have ${formatBalance(balanceTao)} ${side === 'stake' ? 'free' : 'staked here'}. Enter that or less.`
  }
  return maxTao > 0
    ? `Leave ${formatBalance(balanceTao - maxTao)} for network fees. The most you can stake is ${formatBalance(maxTao)}.`
    : 'Your free TAO is not enough to cover the network fees for this order.'
}

/** Why an order has too many slices to run, or '' if it is fine. */
export function sliceError(slices: number) {
  return slices > MAX_SLICES
    ? `This order needs ${slices.toLocaleString('en-US')} slices, and the limit is ${MAX_SLICES.toLocaleString('en-US')}. Lower the amount or raise the slippage cap.`
    : ''
}
