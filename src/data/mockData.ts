/**
 * All static placeholder data for Lexeme lives in this file, so real API
 * calls can replace it later. Shared data first; page data is appended below.
 */

// ---------------------------------------------------------------- Subnets

export type Subnet = {
  netuid: number
  name: string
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

/** The first five are the ones previewed on the landing page. */
export const subnets: Subnet[] = [
  { netuid: 1, name: 'Apex', alphaPrice: 0.0187, change24h: null, liquidityTao: 1146, rawApy: null, netApy: null },
  { netuid: 8, name: 'PTN', alphaPrice: 0.0412, change24h: null, liquidityTao: 1480, rawApy: null, netApy: null },
  { netuid: 18, name: 'Zeus', alphaPrice: 0.0093, change24h: null, liquidityTao: 612, rawApy: null, netApy: null },
  { netuid: 19, name: 'Vision', alphaPrice: 0.0148, change24h: null, liquidityTao: 985, rawApy: null, netApy: null },
  { netuid: 64, name: 'Chutes', alphaPrice: 0.1124, change24h: null, liquidityTao: 2940, rawApy: null, netApy: null },
  { netuid: 3, name: 'Templar', alphaPrice: 0.0296, change24h: null, liquidityTao: 874, rawApy: null, netApy: null },
  { netuid: 4, name: 'Targon', alphaPrice: 0.0684, change24h: null, liquidityTao: 1920, rawApy: null, netApy: null },
  { netuid: 51, name: 'Lium', alphaPrice: 0.0531, change24h: null, liquidityTao: 1735, rawApy: null, netApy: null },
  { netuid: 56, name: 'Gradients', alphaPrice: 0.0327, change24h: null, liquidityTao: 1310, rawApy: null, netApy: null },
  { netuid: 62, name: 'Ridges', alphaPrice: 0.0458, change24h: null, liquidityTao: 1065, rawApy: null, netApy: null },
]

export function getSubnet(netuid: number): Subnet {
  return subnets.find((s) => s.netuid === netuid) ?? subnets[0]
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
  mode: 'Dry-Run' | 'Live'
}

export const networks: Record<NetworkId, Network> = {
  finney: { id: 'finney', name: 'Finney Mainnet', mode: 'Dry-Run' },
  testnet: { id: 'testnet', name: 'Testnet', mode: 'Live' },
}

export const currentBlock = 4812940

// ------------------------------------------------------------ TWAP Router

/** Subtensor block time, in seconds. */
export const blockSeconds = 12

/** Order Builder starting values; subnet, amount and slippage come from exampleTrade. */
export const twapDefaults = { intervalBlocks: 10, autoPause: true }

/** Choices for the wait between slices, in blocks. */
export const twapIntervals = [5, 10, 25, 50, 100]

/** What the wallet has staked per subnet, in TAO value. Sums to wallet.stakedTao. */
export const stakedByNetuid: Record<number, number> = { 1: 199.78, 64: 99.89, 18: 84.53 }

// ---------------------------------------------------------- Worked example

/**
 * The one trade every page tells its story with: 50 TAO into SN1 Apex.
 * These equal quoteTrade(1146, 50) in shared/lib/trade.ts; change them together.
 */
export const exampleTrade = {
  netuid: 1,
  amountTao: 50,
  slices: 10,
  maxSlippagePct: 0.5,
  instantPct: 4.18,
  twapPct: 0.44,
  savedPct: 3.7,
  savedTao: 1.87,
}

/** The order size each network opens with. Finney's pools are far deeper, so a small order shows nothing there. */
export const exampleAmounts: Record<NetworkId, number> = { testnet: exampleTrade.amountTao, finney: 500 }

/** The size carried from another page, or the network's example if the user has not chosen one. */
export function startingAmount(network: NetworkId, carriedTao?: number) {
  const chosen = carriedTao !== undefined && !Object.values(exampleAmounts).includes(carriedTao)
  return chosen ? carriedTao : exampleAmounts[network]
}

// ---------------------------------------------------------------- Landing

/** Placeholder until the repository is public. */
export const githubUrl = 'https://github.com/paulusesthis/lexeme'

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
  status: 'watching' | 'paused'
}

// ------------------------------------------------------------ Jobs & Logs

export type JobType = 'TWAP' | 'Limit' | 'Rebalance'
export type JobStatus = 'running' | 'paused' | 'completed' | 'dry-run' | 'aborted'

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
  /** Why the job was paused, when the router did it. */
  pauseReason?: string
  /** Executed slices, oldest first. */
  log: JobSlice[]
}
