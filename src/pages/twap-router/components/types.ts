import type { OnExpiry } from '../../../data/mockData'

export type OrderState = 'draft' | 'dry-run' | 'started'

export type Order = {
  side: 'stake' | 'unstake'
  netuid: number
  /** As typed, so the field can be empty. */
  amount: string
  maxSlippagePct: number
  intervalBlocks: number
  autoPause: boolean
  /** Hold slices back while the price is more than `priceLimitPct` from where it started. */
  priceLimit: boolean
  priceLimitPct: number
  expireBlocks: number
  onExpiry: OnExpiry
  /** Hotkey of the validator the user picked, or null to use the recommended one. */
  validator: string | null
}

export type Slice = {
  index: number
  amountTao: number
  block: number
  /** Positive percent: 0.44 is shown as "-0.44%". */
  impactPct: number
  /** Past the price limit, so it goes out only if other trades bring the price back. */
  waits: boolean
  status: 'Planned' | 'Simulated' | 'Submitted' | 'Queued'
}
