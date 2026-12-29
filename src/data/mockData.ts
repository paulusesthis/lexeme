/**
 * All static placeholder data for Lexeme lives in this file, so real API
 * calls can replace it later. Shared data first; page data is appended below.
 */

// ---------------------------------------------------------------- Subnets

export type Subnet = {
  netuid: number
  /** Set on-chain by the subnet's owner; empty if they have not. */
  name: string
  /** Likewise. Always https, but it may be dead. */
  logoUrl?: string
  /** False when the subnet is not open for staking. */
  stakingOpen?: boolean
  /** Alpha spot price, in TAO. */
  alphaPrice: number
  /** Alpha price change over 24h, in percent. Null when unknown. */
  change24h: number | null
  /** In-range TAO liquidity in the AMM pool. Drives every slippage quote. */
  liquidityTao: number
  /** Gross staking yield, in percent. Null when unknown. */
  rawApy: number | null
  /** Yield after validator take, in percent. Null when unknown. */
  netApy: number | null
  /** "fallback" marks sample prices shown while the chain is unreachable. */
  source?: 'live' | 'fallback'
}

// ---------------------------------------------------------------- Wallet

export const wallet = {
  address: '5Grw...utQY',
  freeTao: 142.5,
  stakedTao: 384.2,
  custody: 'Non-Custodial',
}

// --------------------------------------------------------------- Network

export type NetworkId = 'finney' | 'testnet'

export type Network = {
  id: NetworkId
  name: string
}

export const networks: Record<NetworkId, Network> = {
  finney: { id: 'finney', name: 'Finney Mainnet' },
  testnet: { id: 'testnet', name: 'Testnet' },
}

export const currentBlock = 4812940

// ------------------------------------------------------------ TWAP Router

/** Subtensor block time, in seconds. */
export const blockSeconds = 12
/** How much later than asked a real slice lands, while the chain confirms it. Measured on testnet, 2026-12-28. */
export const confirmBlocks = 1

/** Order Builder starting values; subnet, amount and slippage come from exampleTrade. */
export const twapDefaults = {
  intervalBlocks: 5,
  autoPause: true,
  validator: null,
  priceLimit: false,
  priceLimitPct: 3,
  expireBlocks: 7200,
  onExpiry: 'stop' as const,
}

/** Choices for how long a price limit keeps trying, in blocks: 1 h, 6 h, 24 h, 3 days, 7 days. */
export const twapTimeLimits = [300, 1800, 7200, 21600, 50400]

/** Choices for the wait between slices, in blocks. */
export const twapIntervals = [5, 10, 25, 50, 100]

/** What the wallet has staked per subnet, in TAO value. Sums to wallet.stakedTao. */
export const stakedByNetuid: Record<number, number> = { 1: 199.78, 64: 99.89, 18: 84.53 }

// ---------------------------------------------------------- Worked example

/** The order shown before anyone picks their own. SN2 has a pool on both networks that can take it. */
export const exampleTrade = {
  netuid: 2,
  amountTao: 50,
  maxSlippagePct: 0.5,
}

/** The size the user chose on another page, or the example. The same on both networks, so switching never changes it. */
export function startingAmount(chosenTao?: number) {
  return chosenTao ?? exampleTrade.amountTao
}

// ---------------------------------------------------------------- Landing

/** Placeholder until the repository is public. */
export const githubUrl = 'https://github.com/paulusesthis/lexeme'
/** The YouTube video's ID. */
export const demoVideoId = '8Z8XBwhbezM'

export type InstallTarget = 'cli' | 'sdk'

export const installSnippets: Record<InstallTarget, { label: string; install: string; example: string }> = {
  cli: {
    label: 'CLI',
    install: 'pip install -e ./backend',
    example: `lexeme twap stake \\
  --netuid 1 --amount 50 \\
  --slices 10 --max-slippage 0.5 \\
  --dry-run`,
  },
  sdk: {
    label: 'Python SDK',
    install: 'pip install -e ./backend',
    example: `from lexeme import Router

router = Router(network="testnet", dry_run=True)
router.twap(netuid=1, amount=50, max_slippage=0.5)`,
  },
}

// ------------------------------------------------------------- Rebalancer

export type TargetWeight = { netuid: number; pct: number }

export const defaultTargets: TargetWeight[] = [
  { netuid: 1, pct: 40 },
  { netuid: 64, pct: 35 },
  { netuid: 18, pct: 25 },
]

// ---------------------------------------------------------- Limit watchers

/** limit-stake and stop-loss fire when the price falls to target; take-profit when it rises. */
export type WatcherKind = 'limit-stake' | 'take-profit' | 'stop-loss'
export type WatcherExecutionMode = 'twap' | 'instant'

export type Watcher = {
  id: string
  /** What to show people: W-001, counted per wallet. */
  label: string
  kind: WatcherKind
  netuid: number
  /** Alpha price that fires the order, in TAO. */
  targetPrice: number
  /** TAO to stake, or the TAO value to unstake. */
  amountTao: number
  maxSlippagePct: number
  executionMode?: WatcherExecutionMode
  /** The validator the user picked. Without one, the best is chosen when the order is sent. */
  hotkeySs58?: string
  /** Shows what would happen at the target price, and sends nothing. */
  dryRun?: boolean
  status: 'watching' | 'paused'
}

// ------------------------------------------------------------ Jobs & Logs

/** `Validator` moves stake to another validator on the same subnet. */
export type JobType = 'TWAP' | 'Limit' | 'Rebalance' | 'Validator'
/** `expired` is an order whose time ran out before the price let every slice through. */
export type JobStatus = 'running' | 'paused' | 'completed' | 'dry-run' | 'aborted' | 'expired'
/** What happens to the slices still waiting when an order's time runs out. */
export type OnExpiry = 'stop' | 'send'

/** One executed slice. */
export type JobSlice = {
  slice: number
  block: number
  amountTao: number
  /** Alpha price paid or received, in TAO. On a rebalance, the price of the subnet bought. */
  fillPrice: number
  slippagePct: number
  /** Extrinsic hash; null on a dry-run, which submits nothing. */
  hash: string | null
  /** Rebalance slices move stake from one subnet to another. */
  fromNetuid?: number
  toNetuid?: number
}

export type Job = {
  id: string
  /** What to show people: J-001, counted per wallet. */
  label: string
  type: JobType
  action: string
  netuids: number[]
  network: NetworkId
  status: JobStatus
  amountTao: number
  totalSlices: number
  intervalBlocks: number
  maxSlippagePct: number
  createdAt?: string
  /** Who the stake goes to, on a stake order or a change of validator. */
  validatorHotkey?: string
  validatorName?: string
  /** Pool price no slice may push past, in TAO, until `expiresAtBlock`. */
  priceLimit?: number | null
  expiresAtBlock?: number | null
  onExpiry?: OnExpiry
  /** The slice being sent right now, or 0. Stopping the job may be too late for this one. */
  inFlight?: number
  /** The next slice is held back by the price limit. */
  waitingForPrice?: boolean
  /** Why the job was paused, when the router did it. On a dry run, why the wallet could not carry it out. */
  pauseReason?: string
  /** Paused, and too little stake is left for the next slice, so resuming would only pause it again. */
  shortOfStake?: boolean
  /** What the filled part lost in all, against the price before the first slice. Null when there is no such price. */
  costPct?: number | null
  /** Executed slices, oldest first. */
  log: JobSlice[]
}
