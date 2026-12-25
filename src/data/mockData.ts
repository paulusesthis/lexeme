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

// --------------------------------------------------- Pool Explorer totals

/** Total staked is wallet.stakedTao. */
export const poolStats = {
  activeJobs: 3,
  slippageSaved30dTao: 14.8,
  activeSubnets: 64,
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

export const watchers: Watcher[] = [
  { id: 'W-114', kind: 'stop-loss', netuid: 18, targetPrice: 0.0091, amountTao: 25, maxSlippagePct: 1, status: 'watching' },
  { id: 'W-117', kind: 'take-profit', netuid: 64, targetPrice: 0.118, amountTao: 40, maxSlippagePct: 0.5, status: 'watching' },
  { id: 'W-119', kind: 'limit-stake', netuid: 8, targetPrice: 0.0371, amountTao: 60, maxSlippagePct: 0.5, status: 'watching' },
  { id: 'W-109', kind: 'limit-stake', netuid: 62, targetPrice: 0.0389, amountTao: 30, maxSlippagePct: 0.5, status: 'paused' },
  { id: 'W-112', kind: 'take-profit', netuid: 1, targetPrice: 0.0227, amountTao: 50, maxSlippagePct: 0.5, status: 'watching' },
]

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
  type: JobType
  action: string
  netuids: number[]
  network: NetworkId
  status: JobStatus
  amountTao: number
  totalSlices: number
  intervalBlocks: number
  maxSlippagePct: number
  /** Why the job was paused, when the router did it. */
  pauseReason?: string
  /** Executed slices, oldest first. */
  log: JobSlice[]
}

/** Newest first. Running plus paused jobs equal poolStats.activeJobs. */
export const jobs: Job[] = [
  {
    id: 'J-2048', type: 'TWAP', action: 'Stake', netuids: [1], network: 'testnet', status: 'running',
    amountTao: 50, totalSlices: 10, intervalBlocks: 10, maxSlippagePct: 0.5,
    log: [
      { slice: 1, block: 4812884, amountTao: 5, fillPrice: 0.01881, slippagePct: 0.44, hash: '0x0674572dcd7f92dd81bb2d9956d46c94a06adedcd886a545150c6a1cdafc92d0' },
      { slice: 2, block: 4812894, amountTao: 5, fillPrice: 0.01878, slippagePct: 0.44, hash: '0x16826e60305ae3cbc6916d9c3e4227d2d2ed354980ea22fc3dbb4519c70f6632' },
      { slice: 3, block: 4812904, amountTao: 5, fillPrice: 0.01875, slippagePct: 0.43, hash: '0x2d8c1212cf9d327145b5822e3a1c15bf9c82c21af272e879d0fc579a9ca90266' },
      { slice: 4, block: 4812914, amountTao: 5, fillPrice: 0.0188, slippagePct: 0.45, hash: '0x88f0857c384697b14a701d586300eb3fbcadabfcf85e17628e9c4a1a68879b99' },
      { slice: 5, block: 4812924, amountTao: 5, fillPrice: 0.0188, slippagePct: 0.44, hash: '0x94a0531d6c4d0e6197abc2bd00d503e227946be5d3d1c73e4e52666819c50a92' },
      { slice: 6, block: 4812934, amountTao: 5, fillPrice: 0.01876, slippagePct: 0.44, hash: '0x8a3fee9c1d2738c04ab1365ed155564df8cbfd9cb8875c7357baca39859291c2' },
    ],
  },
  {
    id: 'J-2047', type: 'Rebalance', action: 'Rebalance', netuids: [1, 64, 18], network: 'testnet', status: 'running',
    amountTao: 16, totalSlices: 8, intervalBlocks: 25, maxSlippagePct: 0.5,
    log: [
      { slice: 1, block: 4812871, amountTao: 2, fillPrice: 0.11284, slippagePct: 0.24, hash: '0x06283f385d6402ea1e62a6cffbc10e6c0ab67d3d904adab9929bb32009b612c6', fromNetuid: 1, toNetuid: 64 },
      { slice: 2, block: 4812896, amountTao: 2, fillPrice: 0.00934, slippagePct: 0.49, hash: '0xc283903a698a1059bfb61bf010f944da885382aee4068431bc357b57fac4b946', fromNetuid: 1, toNetuid: 18 },
      { slice: 3, block: 4812921, amountTao: 2, fillPrice: 0.11251, slippagePct: 0.24, hash: '0xf6107ab3f6c1778873abee8748d040a8686509bd21e5b9bc0838f0253ec96b19', fromNetuid: 1, toNetuid: 64 },
    ],
  },
  {
    id: 'J-2045', type: 'Limit', action: 'Limit stake', netuids: [18], network: 'testnet', status: 'paused',
    amountTao: 30, totalSlices: 10, intervalBlocks: 10, maxSlippagePct: 0.5,
    pauseReason: 'Auto-paused: the next slice was quoted at -0.53%, past your -0.50% cap.',
    log: [
      { slice: 1, block: 4812782, amountTao: 3, fillPrice: 0.00936, slippagePct: 0.48, hash: '0x777c1a83d441c4d6621b029918240cada514b9cd2251b23783002f645c2cfd3b' },
      { slice: 2, block: 4812792, amountTao: 3, fillPrice: 0.00934, slippagePct: 0.49, hash: '0xa7c5138d7b1f3832ea22b39fdf5f431fd846ca2ac68e404c0da25fdf32765d98' },
      { slice: 3, block: 4812802, amountTao: 3, fillPrice: 0.00933, slippagePct: 0.49, hash: '0x3a3c1df88b843b7608d54c026e5eb1ffb3e4db29addd71fc0cff07fd2377a613' },
      { slice: 4, block: 4812812, amountTao: 3, fillPrice: 0.00935, slippagePct: 0.5, hash: '0x0b90467b33754c864209624bb893537c10e89c375375fea3fd0f6f007833717f' },
    ],
  },
  {
    id: 'J-2044', type: 'Rebalance', action: 'Rebalance', netuids: [1, 64, 18], network: 'finney', status: 'dry-run',
    amountTao: 16, totalSlices: 8, intervalBlocks: 25, maxSlippagePct: 0.5,
    log: [
      { slice: 1, block: 4812465, amountTao: 2, fillPrice: 0.11254, slippagePct: 0.24, hash: null, fromNetuid: 1, toNetuid: 64 },
      { slice: 2, block: 4812490, amountTao: 2, fillPrice: 0.00934, slippagePct: 0.49, hash: null, fromNetuid: 1, toNetuid: 18 },
      { slice: 3, block: 4812515, amountTao: 2, fillPrice: 0.11221, slippagePct: 0.24, hash: null, fromNetuid: 1, toNetuid: 64 },
      { slice: 4, block: 4812540, amountTao: 2, fillPrice: 0.00935, slippagePct: 0.49, hash: null, fromNetuid: 1, toNetuid: 18 },
      { slice: 5, block: 4812565, amountTao: 2, fillPrice: 0.1125, slippagePct: 0.24, hash: null, fromNetuid: 1, toNetuid: 64 },
      { slice: 6, block: 4812590, amountTao: 2, fillPrice: 0.00934, slippagePct: 0.49, hash: null, fromNetuid: 1, toNetuid: 18 },
      { slice: 7, block: 4812615, amountTao: 2, fillPrice: 0.11226, slippagePct: 0.24, hash: null, fromNetuid: 1, toNetuid: 64 },
      { slice: 8, block: 4812640, amountTao: 2, fillPrice: 0.00936, slippagePct: 0.49, hash: null, fromNetuid: 1, toNetuid: 18 },
    ],
  },
  {
    id: 'J-2041', type: 'TWAP', action: 'Unstake', netuids: [8], network: 'testnet', status: 'completed',
    amountTao: 35, totalSlices: 10, intervalBlocks: 25, maxSlippagePct: 0.5,
    log: [
      { slice: 1, block: 4811165, amountTao: 3.5, fillPrice: 0.04146, slippagePct: 0.24, hash: '0xfc92d163506e468a764f379a96c1d75ce6b0421a17fbc6265e56ee845bd0445d' },
      { slice: 2, block: 4811190, amountTao: 3.5, fillPrice: 0.04138, slippagePct: 0.24, hash: '0xaca747cea7935832ddfd00cc0f4db5eec071128cfdcf7052c97caa0746ef73fb' },
      { slice: 3, block: 4811215, amountTao: 3.5, fillPrice: 0.04135, slippagePct: 0.23, hash: '0x7ccc7708ae5ddcef4520ef203e1b29e91b31b36feabb942d469a869e752909d3' },
      { slice: 4, block: 4811240, amountTao: 3.5, fillPrice: 0.04143, slippagePct: 0.25, hash: '0x0c11e674fbc918162a929365ca0e72648c10318ef4fc2b8ce1ade4eda6059186' },
      { slice: 5, block: 4811265, amountTao: 3.5, fillPrice: 0.04145, slippagePct: 0.24, hash: '0x0c52f57884ed185f0d34eab984652d3f43e36b28f37fb637f9a5a67f63705a70' },
      { slice: 6, block: 4811290, amountTao: 3.5, fillPrice: 0.04136, slippagePct: 0.24, hash: '0xe876eb5eed3f566d8677563f7f35ecf99980502c03e5903fe76d2766e9e8a1ff' },
      { slice: 7, block: 4811315, amountTao: 3.5, fillPrice: 0.04136, slippagePct: 0.24, hash: '0x6ff9a53b2f333422657d75a743685a4dde61ce80f00972c896773e9e07bf79ae' },
      { slice: 8, block: 4811340, amountTao: 3.5, fillPrice: 0.04146, slippagePct: 0.23, hash: '0xf540628c353c537137b6ea4cc41d3aa64d0690cfaa2f9bec06eb68e3413f3b53' },
      { slice: 9, block: 4811365, amountTao: 3.5, fillPrice: 0.04142, slippagePct: 0.25, hash: '0x08ecacf95f96e8148ffb435884127b6d5c18264081f2cc6c38ff703f064f18f2' },
      { slice: 10, block: 4811390, amountTao: 3.5, fillPrice: 0.04134, slippagePct: 0.24, hash: '0xc1a03c954ecfbbea7232a313e73e022d9212c929fa1475d29bb9f9e986a161b2' },
    ],
  },
  {
    id: 'J-2039', type: 'TWAP', action: 'Stake', netuids: [4], network: 'finney', status: 'dry-run',
    amountTao: 80, totalSlices: 10, intervalBlocks: 10, maxSlippagePct: 0.5,
    log: [
      { slice: 1, block: 4810662, amountTao: 8, fillPrice: 0.06949, slippagePct: 0.42, hash: null },
      { slice: 2, block: 4810672, amountTao: 8, fillPrice: 0.06936, slippagePct: 0.42, hash: null },
      { slice: 3, block: 4810682, amountTao: 8, fillPrice: 0.0693, slippagePct: 0.43, hash: null },
      { slice: 4, block: 4810692, amountTao: 8, fillPrice: 0.06943, slippagePct: 0.41, hash: null },
      { slice: 5, block: 4810702, amountTao: 8, fillPrice: 0.06947, slippagePct: 0.42, hash: null },
      { slice: 6, block: 4810712, amountTao: 8, fillPrice: 0.06932, slippagePct: 0.42, hash: null },
      { slice: 7, block: 4810722, amountTao: 8, fillPrice: 0.06933, slippagePct: 0.42, hash: null },
      { slice: 8, block: 4810732, amountTao: 8, fillPrice: 0.06949, slippagePct: 0.43, hash: null },
      { slice: 9, block: 4810742, amountTao: 8, fillPrice: 0.06942, slippagePct: 0.41, hash: null },
      { slice: 10, block: 4810752, amountTao: 8, fillPrice: 0.06929, slippagePct: 0.42, hash: null },
    ],
  },
  {
    id: 'J-2036', type: 'Limit', action: 'Take-profit', netuids: [64], network: 'testnet', status: 'completed',
    amountTao: 40, totalSlices: 10, intervalBlocks: 5, maxSlippagePct: 0.5,
    log: [
      { slice: 1, block: 4809825, amountTao: 4, fillPrice: 0.11311, slippagePct: 0.14, hash: '0x7bb497a7630a3958a2b1066fbd1142702084d12368c388ae0a2f320a02c37fd1' },
      { slice: 2, block: 4809830, amountTao: 4, fillPrice: 0.11291, slippagePct: 0.13, hash: '0xbf2a4717033274245398549b81f2685baf776b5b6b6f922800cb62aa014ff853' },
      { slice: 3, block: 4809835, amountTao: 4, fillPrice: 0.11278, slippagePct: 0.14, hash: '0x57dda28c75715150b307c73862db28adaede1e69822d55fb062b2368b0df6391' },
      { slice: 4, block: 4809840, amountTao: 4, fillPrice: 0.11303, slippagePct: 0.14, hash: '0x46e88d48ed46d46f1146589432db4a1b9a1e62b1842672628819073c6fbb87d6' },
      { slice: 5, block: 4809845, amountTao: 4, fillPrice: 0.11307, slippagePct: 0.15, hash: '0x1c72a433d1dcf032aa864fe49cbf4e2450da779fb1fcd8399a52018e36e4ffcf' },
      { slice: 6, block: 4809850, amountTao: 4, fillPrice: 0.11282, slippagePct: 0.14, hash: '0x9d61e235b3008ef33ca03170f1073cbac096e7876fff240538d32af7c8ab96f2' },
      { slice: 7, block: 4809855, amountTao: 4, fillPrice: 0.11285, slippagePct: 0.13, hash: '0x7b1b5b99fbc181a721336306256cf816aa200d0bb60bd54cb6d3ba0721fba8d6' },
      { slice: 8, block: 4809860, amountTao: 4, fillPrice: 0.11309, slippagePct: 0.14, hash: '0x61df22715799da6f9e624fc4802e9f8e39dd44970b0add74ef0ff3ecd8c74ce4' },
      { slice: 9, block: 4809865, amountTao: 4, fillPrice: 0.11301, slippagePct: 0.14, hash: '0x69846caac01df81b56cbfd656ea0f876eef012df13406fdf85a97489e15178f3' },
      { slice: 10, block: 4809870, amountTao: 4, fillPrice: 0.11277, slippagePct: 0.15, hash: '0x7efdb779991fc00ea299291b2a0b87a03e79252fa150279dc27e2ac73bef4f1f' },
    ],
  },
]
