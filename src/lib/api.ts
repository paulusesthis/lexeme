import type { Job, NetworkId, OnExpiry, Subnet, TargetWeight, Watcher, WatcherKind } from '../data/mockData'

export type NetworkStatusResponse = {
  network: NetworkId
  endpoint: string
  connected: boolean
  currentBlock: number
  sdkAvailable: boolean
  mode: 'Dry-Run' | 'Live'
}

export type LocalWalletInfo = {
  name: string
  address: string
  fullAddress: string
  path: string
}

/** Someone to stake with. Names are set by the validator itself, so always show the hotkey too. */
export type ValidatorResponse = {
  hotkey: string
  name: string
  /** What stakers earned over the last `apyDays`, after the validator's take. */
  netApy: number | null
  /** Days of history behind the APY, at most 7. Zero means only the latest payout. */
  apyDays: number
  /** On how many of those days stakers earned something. Null if the subnet pays less than daily. */
  daysPaid: number | null
  takePct: number
  stakedAlpha: number
  sharePct: number
  recommended: boolean
}

/** What the wallet has staked with one validator on one subnet. */
export type HoldingResponse = {
  hotkey: string
  /** Empty if the validator has not set one, or is not paying stakers. */
  name: string
  amountTao: number
  netApy: number | null
  /** Whether they paid stakers at the latest payout. */
  paying: boolean
}

export type WalletResponse = {
  mode: 'sandbox' | 'local'
  walletName: string
  address: string
  fullAddress: string
  freeTao: number
  stakedTao: number
  custody: string
  stakedByNetuid: Record<number, number>
  walletReady: boolean
  keyStatus: 'none' | 'plaintext' | 'locked' | 'unlocked'
  /** False when the chain could not be read, so balances may be missing or old. */
  balancesLive: boolean
  /** Set here, not by the backend: whether the figures were ever really read. If not, zeros mean "unknown", not "empty". */
  balancesKnown?: boolean
  /** Stake on root or on subnets Lexeme does not list. */
  otherStakedTao: number
  network: NetworkId
  availableLocalWallets: LocalWalletInfo[]
}

export type PoolStatsResponse = {
  totalStakedTao: number
  activeJobs: number
  activeSubnets: number
  currentBlock: number
  network: NetworkId
  connected: boolean
}

const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '')

const VISITOR_KEY = 'lexeme:visitor'

function newVisitorId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** A random ID kept in this browser. The hosted demo uses it to give each visitor their own sandbox. */
const visitorId = (() => {
  try {
    const saved = localStorage.getItem(VISITOR_KEY)
    if (saved) return saved
    const created = newVisitorId()
    localStorage.setItem(VISITOR_KEY, created)
    return created
  } catch {
    // Storage is blocked: the sandbox lasts until the page is reloaded.
    return newVisitorId()
  }
})()

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    // Give up on a read that hangs, so the next one can be tried. Orders are left to finish.
    signal: init?.method ? undefined : AbortSignal.timeout(30_000),
    headers: { 'Content-Type': 'application/json', 'X-Lexeme-Visitor': visitorId, ...(init?.headers ?? {}) },
    ...init,
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { detail?: unknown } | null
    throw new Error(typeof body?.detail === 'string' ? body.detail : `The Lexeme backend returned an error (${res.status}).`)
  }
  return res.json() as Promise<T>
}

export const api = {
  getHealth: (network: NetworkId) => request<NetworkStatusResponse>(`/api/health?network=${network}`),
  getStats: (network: NetworkId) => request<PoolStatsResponse>(`/api/stats?network=${network}`),
  getSubnets: (network: NetworkId) => request<Subnet[]>(`/api/subnets?network=${network}`),
  getValidators: (netuid: number, network: NetworkId) =>
    request<ValidatorResponse[]>(`/api/validators?netuid=${netuid}&network=${network}`),
  /** Who the wallet's stake on a subnet is with, largest first. */
  getHoldings: (netuid: number, network: NetworkId) =>
    request<HoldingResponse[]>(`/api/holdings?netuid=${netuid}&network=${network}`),
  /** Net APY the wallet earns on each subnet it holds, from the validators its stake is with. Null if unread. */
  getHeldApy: (network: NetworkId) => request<Record<number, number | null>>(`/api/holdings/apy?network=${network}`),
  changeValidator: (body: { network: NetworkId; netuid: number; fromHotkey: string; toHotkey: string; dryRun: boolean }) =>
    request<Job>('/api/validators/change', { method: 'POST', body: JSON.stringify(body) }),
  getWallet: (network: NetworkId) => request<WalletResponse>(`/api/wallet?network=${network}`),
  selectWallet: (body: { mode: 'sandbox' | 'local'; walletName?: string }, network: NetworkId) =>
    request<WalletResponse>(`/api/wallet/select?network=${network}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  unlockWallet: (body: { walletName: string; passphrase: string }, network: NetworkId) =>
    request<WalletResponse>(`/api/wallet/unlock?network=${network}`, { method: 'POST', body: JSON.stringify(body) }),
  resetSandbox: (seedPortfolio: boolean, network: NetworkId) =>
    request<WalletResponse>(`/api/wallet/sandbox/reset?seedPortfolio=${seedPortfolio}&network=${network}`, {
      method: 'POST',
    }),
  topupSandbox: (amount: number, network: NetworkId) =>
    request<WalletResponse>(`/api/wallet/sandbox/topup?amount=${amount}&network=${network}`, {
      method: 'POST',
    }),
  getJobs: (network: NetworkId) => request<Job[]>(`/api/jobs?network=${network}`),
  getWatchers: (network: NetworkId) => request<Watcher[]>(`/api/watchers?network=${network}`),

  submitTwap: (body: {
    network: NetworkId
    direction: 'stake' | 'unstake'
    netuid: number
    amountTao: number
    maxSlippagePct: number
    intervalBlocks: number
    autoPause: boolean
    dryRun: boolean
    hotkeySs58?: string
    /** How far the price may move from where it is now, in percent, before slices wait. */
    priceLimitPct?: number
    expireBlocks?: number
    onExpiry?: OnExpiry
  }) => request<Job>('/api/twap', { method: 'POST', body: JSON.stringify(body) }),

  pauseJob: (id: string) => request<Job>(`/api/jobs/${id}/pause`, { method: 'POST' }),
  resumeJob: (id: string) => request<Job>(`/api/jobs/${id}/resume`, { method: 'POST' }),
  abortJob: (id: string) => request<Job>(`/api/jobs/${id}/abort`, { method: 'POST' }),

  createWatcher: (body: {
    network: NetworkId
    kind: WatcherKind
    netuid: number
    targetPrice: number
    amountTao: number
    maxSlippagePct: number
    executionMode?: 'twap' | 'instant'
    dryRun: boolean
    hotkeySs58?: string
  }) => request<Watcher>('/api/watchers', { method: 'POST', body: JSON.stringify(body) }),

  pauseWatcher: (id: string) => request<Watcher>(`/api/watchers/${id}/pause`, { method: 'POST' }),
  resumeWatcher: (id: string) => request<Watcher>(`/api/watchers/${id}/resume`, { method: 'POST' }),
  deleteWatcher: (id: string) => request<{ deleted: boolean }>(`/api/watchers/${id}`, { method: 'DELETE' }),

  submitRebalance: (body: {
    network: NetworkId
    targets: TargetWeight[]
    maxSlippagePct: number
    intervalBlocks: number
    dryRun: boolean
  }) => request<Job>('/api/rebalance', { method: 'POST', body: JSON.stringify(body) }),
}
