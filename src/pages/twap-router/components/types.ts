export type OrderState = 'draft' | 'dry-run' | 'started'

export type Order = {
  side: 'stake' | 'unstake'
  netuid: number
  /** As typed, so the field can be empty. */
  amount: string
  maxSlippagePct: number
  intervalBlocks: number
  autoPause: boolean
  /** Hotkey of the validator the user picked, or null to use the recommended one. */
  validator: string | null
}

export type Slice = {
  index: number
  amountTao: number
  block: number
  /** Positive percent: 0.44 is shown as "-0.44%". */
  impactPct: number
  status: 'Planned' | 'Verified' | 'Submitted' | 'Queued'
}
