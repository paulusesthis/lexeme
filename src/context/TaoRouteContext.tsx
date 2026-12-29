import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import {
  wallet as fallbackWallet,
  type Job,
  type JobStatus,
  type NetworkId,
  type OnExpiry,
  type Subnet,
  type TargetWeight,
  type Watcher,
  type WatcherKind,
} from '../data/mockData'
import { api, type WalletResponse } from '../lib/api'

type CachedSnapshot = {
  savedAt: number
  chainConnected: boolean
  mainnetLive?: boolean
  currentBlock: number
  subnets: Subnet[]
  wallet: WalletResponse
  jobs: Job[]
  watchers: Watcher[]
}

/** A saved copy older than this would visibly rearrange itself once fresh data lands, so the loader is shown instead. */
const CACHE_MAX_AGE_MS = 60_000

const cacheKey = (network: NetworkId) => `taoroute:live:${network}`
const LAST_WALLET_KEY = 'lexeme:lastWallet'

type SavedWalletHint = {
  mode: 'sandbox' | 'local'
  walletName: string
  address: string
  fullAddress: string
  custody: string
}

function readWalletHint(): SavedWalletHint | null {
  try {
    const raw = localStorage.getItem(LAST_WALLET_KEY)
    return raw ? (JSON.parse(raw) as SavedWalletHint) : null
  } catch {
    return null
  }
}

function writeWalletHint(w: WalletResponse) {
  try {
    localStorage.setItem(
      LAST_WALLET_KEY,
      JSON.stringify({
        mode: w.mode,
        walletName: w.walletName,
        address: w.address,
        fullAddress: w.fullAddress,
        custody: w.custody,
      })
    )
  } catch {
    // Ignore storage errors
  }
}

function readCache(network: NetworkId): CachedSnapshot | null {
  try {
    const raw = sessionStorage.getItem(cacheKey(network))
    const saved = raw ? (JSON.parse(raw) as CachedSnapshot) : null
    return saved && Date.now() - saved.savedAt < CACHE_MAX_AGE_MS ? saved : null
  } catch {
    return null
  }
}

function writeCache(network: NetworkId, snap: CachedSnapshot) {
  try {
    sessionStorage.setItem(cacheKey(network), JSON.stringify(snap))
  } catch {
    // Ignore storage quota errors
  }
}

type TaoRouteContextValue = {
  network: NetworkId
  setNetwork: (n: NetworkId) => void
  /** Nothing has been read for this network yet. Empty lists and zeros mean nothing until this is false. */
  loading: boolean
  backendOnline: boolean
  /** The last attempt to reach the backend failed. Retried every couple of seconds. */
  offline: boolean
  chainConnected: boolean
  currentBlock: number
  /** Every subnet that can be traded. */
  subnets: Subnet[]
  /** Subnets not open for staking. For looking up, never for trading. */
  lockedSubnets: Subnet[]
  getSubnet: (netuid: number) => Subnet
  wallet: WalletResponse
  /** Mainnet orders were allowed when the backend was started. */
  mainnetLive: boolean
  /** Why orders here can only be dry runs. Empty when they can be placed, with play money or for real. */
  dryRunReason: string
  /** Orders here spend real TAO, so they are confirmed first. */
  realTao: boolean
  /** The wallet could place orders here once its passphrase is entered. Order buttons open the wallet window instead. */
  needsUnlock: boolean
  walletOpen: boolean
  setWalletOpen: (open: boolean) => void
  jobs: Job[]
  watchers: Watcher[]
  /** False while the backend is only able to show sample prices. */
  pricesLive: boolean
  /** The last action that failed, in words the user can act on. */
  actionError: string | null
  clearActionError: () => void
  refreshAll: () => Promise<boolean>
  selectWallet: (mode: 'sandbox' | 'local', walletName?: string) => Promise<void>
  /** Rejects with the reason, so the form can show it. */
  unlockWallet: (walletName: string, passphrase: string) => Promise<void>
  resetSandbox: (seedPortfolio?: boolean) => Promise<void>
  topupSandbox: (amount?: number) => Promise<void>
  submitTwap: (params: {
    direction: 'stake' | 'unstake'
    netuid: number
    amountTao: number
    maxSlippagePct: number
    intervalBlocks: number
    autoPause: boolean
    dryRun: boolean
    hotkeySs58?: string
    priceLimitPct?: number
    expireBlocks?: number
    onExpiry?: OnExpiry
  }) => Promise<Job | null>
  /** Rejects with the reason, so the dialog can show it. */
  changeValidator: (params: { netuid: number; fromHotkey: string; toHotkey: string; dryRun: boolean }) => Promise<void>
  updateJobStatus: (id: string, status: JobStatus) => Promise<void>
  createWatcher: (params: {
    kind: WatcherKind
    netuid: number
    targetPrice: number
    amountTao: number
    maxSlippagePct: number
    executionMode?: 'twap' | 'instant'
    hotkeySs58?: string
    /** Left out, it is a dry run wherever orders can only be that. */
    dryRun?: boolean
  }) => Promise<boolean>
  toggleWatcher: (id: string, nextStatus: 'watching' | 'paused') => Promise<void>
  deleteWatcher: (id: string) => Promise<void>
  submitRebalance: (params: {
    targets: TargetWeight[]
    maxSlippagePct: number
    intervalBlocks: number
    dryRun: boolean
  }) => Promise<Job | null>
}

const TaoRouteContext = createContext<TaoRouteContextValue | null>(null)

/** How often to refresh, and how soon to try again when something could not be read. */
const REFRESH_MS = 10_000
const RETRY_MS = 2_000
/** Yields and 24h changes take the backend longer than prices. Until they are in, look every RETRY_MS, this many times. */
const STATS_CHECKS = 30
/** While a slice is going out, ask this often whether it has filled, for at most this many times. */
const FILL_CHECK_MS = 700
const FILL_CHECKS = 45

/** Changes whenever a slice starts, lands or fails, or the job is stopped. */
const progress = (job: Job) => `${job.status} ${job.log.length} ${job.inFlight ?? 0}`

/** The same wallet on another network, where its balances are not known yet. */
function withoutBalances(wallet: WalletResponse, network: NetworkId): WalletResponse {
  return { ...wallet, network, freeTao: 0, stakedTao: 0, otherStakedTao: 0, stakedByNetuid: {}, balancesKnown: false }
}

/** Why this wallet cannot send mainnet orders, or '' if it can. The backend checks the same. */
function mainnetBlock({ keyStatus }: WalletResponse) {
  if (keyStatus === 'unlocked') return ''
  if (keyStatus === 'locked') return 'Unlock your wallet to trade on mainnet. Until then, you can only do a dry run.'
  if (keyStatus === 'plaintext') return 'This key is not encrypted, so it can only do dry runs on mainnet.'
  return 'Lexeme has no key for this wallet, so it can only do dry runs.'
}

/** If the chain could not be read this time, keep the last balances that were, rather than dropping to zero. */
function keepKnownBalances(next: WalletResponse, last: WalletResponse): WalletResponse {
  if (next.balancesLive) return { ...next, balancesKnown: true }
  const same = next.mode === last.mode && next.walletName === last.walletName && next.network === last.network
  if (!same || !last.balancesKnown) return { ...next, balancesKnown: false }
  const { freeTao, stakedTao, otherStakedTao, stakedByNetuid } = last
  return { ...next, freeTao, stakedTao, otherStakedTao, stakedByNetuid, balancesKnown: true }
}

const NO_SUBNETS: Subnet[] = []
const NO_JOBS: Job[] = []
const NO_WATCHERS: Watcher[] = []

export function TaoRouteProvider({
  network,
  setNetwork,
  children,
}: {
  network: NetworkId
  setNetwork: (n: NetworkId) => void
  children: React.ReactNode
}) {
  const initialCache = readCache(network)
  const walletHint = readWalletHint()

  const [loadingData, setLoading] = useState(!initialCache)
  // Which network the data below belongs to. It lags `network` for a moment after switching.
  const [dataNetwork, setDataNetwork] = useState(network)
  const [hasData, setHasData] = useState(Boolean(initialCache))
  const [backendOnline, setBackendOnline] = useState(Boolean(initialCache))
  const [offline, setOffline] = useState(false)
  const [chainConnected, setChainConnected] = useState(initialCache?.chainConnected ?? false)
  const [currentBlock, setCurrentBlock] = useState(initialCache?.currentBlock ?? 0)
  const [mainnetLive, setMainnetLive] = useState(initialCache?.mainnetLive ?? false)
  const [subnetData, setSubnets] = useState<Subnet[]>(initialCache?.subnets ?? [])
  const [walletData, setWallet] = useState<WalletResponse>(
    initialCache?.wallet ?? {
      mode: walletHint?.mode ?? 'sandbox',
      walletName: walletHint?.walletName ?? 'sandbox',
      address: walletHint?.address ?? fallbackWallet.address,
      fullAddress: walletHint?.fullAddress ?? '5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY',
      freeTao: 0,
      stakedTao: 0,
      custody: walletHint?.custody ?? 'Sandbox',
      stakedByNetuid: {},
      walletReady: false,
      keyStatus: 'none',
      balancesLive: true,
      balancesKnown: false,
      otherStakedTao: 0,
      network,
      availableLocalWallets: [],
    }
  )
  const [walletOpen, setWalletOpen] = useState(false)
  const [jobData, setJobs] = useState<Job[]>(initialCache?.jobs ?? [])
  const [watcherData, setWatchers] = useState<Watcher[]>(initialCache?.watchers ?? [])
  const [actionError, setActionError] = useState<string | null>(null)
  const requestIdRef = useRef(0)
  const activeNetworkRef = useRef<NetworkId>(network)
  activeNetworkRef.current = network
  const walletRef = useRef(walletData)
  walletRef.current = walletData
  const statsChecks = useRef(0)

  /** Resolves to whether everything was read, so the caller knows how soon to try again. */
  const refreshAll = useCallback(async (): Promise<boolean> => {
    const reqId = ++requestIdRef.current
    const targetNetwork = network
    // Stale responses are discarded if the user switched networks while this request was in flight
    const stale = () => reqId !== requestIdRef.current || activeNetworkRef.current !== targetNetwork
    try {
      // Balances can take longer to read than everything else, so the rest is shown without waiting for them.
      const walletRead = api.getWallet(targetNetwork)
      walletRead.catch(() => undefined) // Handled below, unless something else fails first
      const [health, liveSubnets, liveJobs, liveWatchers] = await Promise.all([
        api.getHealth(targetNetwork),
        api.getSubnets(targetNetwork),
        api.getJobs(targetNetwork),
        api.getWatchers(targetNetwork),
      ])
      if (stale()) return true

      setHasData(true)
      setOffline(false)
      setDataNetwork(targetNetwork)
      setBackendOnline(true)
      setChainConnected(health.connected)
      if (targetNetwork === 'finney') setMainnetLive(health.mode === 'Live')
      setCurrentBlock(health.currentBlock)
      setSubnets(liveSubnets)
      setJobs(liveJobs)
      setWatchers(liveWatchers)
      setLoading(false)

      const liveWallet = await walletRead
      if (stale()) return true
      const nextWallet = keepKnownBalances(liveWallet, walletRef.current)
      setWallet(nextWallet)
      writeWalletHint(liveWallet)

      writeCache(targetNetwork, {
        savedAt: Date.now(),
        chainConnected: health.connected,
        mainnetLive: targetNetwork === 'finney' && health.mode === 'Live',
        currentBlock: health.currentBlock,
        subnets: liveSubnets,
        wallet: nextWallet,
        jobs: liveJobs,
        watchers: liveWatchers,
      })
      const statsIn = liveSubnets.some((s) => s.change24h != null) && liveSubnets.some((s) => s.netApy != null)
      return liveWallet.balancesLive && (statsIn || ++statsChecks.current > STATS_CHECKS)
    } catch {
      if (stale()) return true
      setBackendOnline(false)
      setOffline(true)
      setChainConnected(false)
      setLoading(false)
      return false
    }
  }, [network])

  // Before the screen is drawn, so what is saved for the new network shows at once, without a blank moment.
  useLayoutEffect(() => {
    // Immediately enter loading state on network switch so old network balances/stats never linger
    setLoading(true)
    statsChecks.current = 0
    setDataNetwork(network)
    const cached = readCache(network)
    setHasData(Boolean(cached))
    if (cached) {
      setChainConnected(cached.chainConnected)
      setCurrentBlock(cached.currentBlock)
      setSubnets(cached.subnets)
      setJobs(cached.jobs)
      setWatchers(cached.watchers)
      setWallet((prev) =>
        cached.wallet && cached.wallet.mode === prev.mode && cached.wallet.walletName === prev.walletName
          ? cached.wallet
          : withoutBalances(prev, network)
      )
    } else {
      // Nothing saved for this network yet. Show it as loading, not the last network's pools and jobs.
      setSubnets([])
      setJobs([])
      setWatchers([])
      setWallet((prev) => withoutBalances(prev, network))
    }
    // Each refresh is scheduled after the last one ends. On a fixed interval, a slow one was thrown away by the next.
    let stopped = false
    let timer = 0
    const loop = async () => {
      const complete = await refreshAll()
      if (!stopped) timer = window.setTimeout(() => void loop(), complete ? REFRESH_MS : RETRY_MS)
    }
    void loop()
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [network, refreshAll])

  // Right after switching, the last network's data is still here. Never show it under the new network's name.
  const current = dataNetwork === network
  const loading = loadingData || !current || !hasData
  const allSubnets = current ? subnetData : NO_SUBNETS
  const [subnets, lockedSubnets] = useMemo(
    () => [allSubnets.filter((s) => s.stakingOpen !== false), allSubnets.filter((s) => s.stakingOpen === false)],
    [allSubnets]
  )
  const jobs = current ? jobData : NO_JOBS
  const watchers = current ? watcherData : NO_WATCHERS
  // Jobs with a slice going out now, and how far each has come. One that was stopped mid-send still has a result to wait for.
  const sending = jobs
    .filter((job) => {
      const last = job.log[job.log.length - 1]
      if (job.inFlight) return true
      return job.status === 'running' && !job.waitingForPrice && (!last || currentBlock >= last.block + job.intervalBlocks)
    })
    .map((job) => `${job.id}:${progress(job)}`)
    .join()
  useEffect(() => {
    if (!sending) return
    const before = new Map(sending.split(',').map((entry) => entry.split(':') as [string, string]))
    let checks = 0
    let stopped = false
    let timer = 0
    const check = async () => {
      const live = await api.getJobs(network).catch(() => [])
      if (stopped) return
      const moved = live.some((job) => before.has(job.id) && progress(job) !== before.get(job.id))
      if (moved) void refreshAll()
      else if (++checks < FILL_CHECKS) timer = window.setTimeout(() => void check(), FILL_CHECK_MS)
    }
    timer = window.setTimeout(() => void check(), FILL_CHECK_MS)
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [sending, network, refreshAll])

  const wallet = useMemo(
    () => (current ? walletData : withoutBalances(walletData, network)),
    [current, walletData, network]
  )

  const getSubnet = useCallback(
    (netuid: number): Subnet => {
      const found = allSubnets.find((s) => s.netuid === netuid)
      // Not loaded, or not open for trading. Zeros and blanks, never made-up figures.
      return found ?? { netuid, name: '', alphaPrice: 0, change24h: null, liquidityTao: 0, rawApy: null, netApy: null }
    },
    [allSubnets]
  )

  /** Say what went wrong, then reload so nothing on screen claims a change that did not happen. */
  const reportFailure = (error: unknown) => {
    // fetch rejects with a TypeError when the server cannot be reached at all.
    const unreachable = error instanceof TypeError || !(error instanceof Error)
    setActionError(unreachable ? 'Could not reach the Lexeme backend. Nothing was changed.' : error.message)
    void refreshAll()
  }

  const submitTwap: TaoRouteContextValue['submitTwap'] = async (params) => {
    try {
      const created = await api.submitTwap({ network, wallet: walletKey, ...params })
      setJobs((prev) => [created, ...prev.filter((j) => j.id !== created.id)])
      void refreshAll()
      return created
    } catch (error) {
      reportFailure(error)
      return null
    }
  }

  const changeValidator: TaoRouteContextValue['changeValidator'] = async (params) => {
    const created = await api.changeValidator({ network, wallet: walletKey, ...params })
    setJobs((prev) => [created, ...prev.filter((j) => j.id !== created.id)])
    void refreshAll()
  }

  const updateJobStatus: TaoRouteContextValue['updateJobStatus'] = async (id, status) => {
    setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, status, pauseReason: undefined } : j)))
    try {
      if (status === 'paused') await api.pauseJob(id)
      else if (status === 'running') await api.resumeJob(id)
      else if (status === 'aborted') await api.abortJob(id)
      await refreshAll()
    } catch (error) {
      reportFailure(error)
    }
  }

  const createWatcher: TaoRouteContextValue['createWatcher'] = async (params) => {
    try {
      const created = await api.createWatcher({
        network,
        wallet: walletKey,
        ...params,
        dryRun: params.dryRun || dryRunReason !== '',
      })
      setWatchers((prev) => [created, ...prev])
      return true
    } catch (error) {
      reportFailure(error)
      return false
    }
  }

  const toggleWatcher: TaoRouteContextValue['toggleWatcher'] = async (id, nextStatus) => {
    setWatchers((prev) => prev.map((w) => (w.id === id ? { ...w, status: nextStatus } : w)))
    try {
      if (nextStatus === 'paused') await api.pauseWatcher(id)
      else await api.resumeWatcher(id)
    } catch (error) {
      reportFailure(error)
    }
  }

  const deleteWatcher: TaoRouteContextValue['deleteWatcher'] = async (id) => {
    setWatchers((prev) => prev.filter((w) => w.id !== id))
    try {
      await api.deleteWatcher(id)
    } catch (error) {
      reportFailure(error)
    }
  }

  const submitRebalance: TaoRouteContextValue['submitRebalance'] = async (params) => {
    try {
      const created = await api.submitRebalance({ network, wallet: walletKey, ...params })
      setJobs((prev) => [created, ...prev.filter((j) => j.id !== created.id)])
      void refreshAll()
      return created
    } catch (error) {
      reportFailure(error)
      return null
    }
  }

  const selectWallet: TaoRouteContextValue['selectWallet'] = async (mode, walletName) => {
    try {
      const updated = await api.selectWallet({ mode, walletName }, network)
      setWallet({ ...updated, balancesKnown: updated.balancesLive })
      writeWalletHint(updated)
      // Clear stale network caches so switching networks never flashes the old wallet mode
      try {
        sessionStorage.removeItem(cacheKey('finney'))
        sessionStorage.removeItem(cacheKey('testnet'))
      } catch {
        // Ignore
      }
      await refreshAll()
    } catch (error) {
      reportFailure(error)
    }
  }

  const unlockWallet: TaoRouteContextValue['unlockWallet'] = async (walletName, passphrase) => {
    setWallet(keepKnownBalances(await api.unlockWallet({ walletName, passphrase }, network), walletRef.current))
  }

  const resetSandbox: TaoRouteContextValue['resetSandbox'] = async (seedPortfolio = false) => {
    try {
      const updated = await api.resetSandbox(seedPortfolio, network)
      setWallet({ ...updated, balancesKnown: updated.balancesLive })
      await refreshAll()
    } catch (error) {
      reportFailure(error)
    }
  }

  const topupSandbox: TaoRouteContextValue['topupSandbox'] = async (amount = 100) => {
    try {
      const updated = await api.topupSandbox(amount, network)
      setWallet({ ...updated, balancesKnown: updated.balancesLive })
      await refreshAll()
    } catch (error) {
      reportFailure(error)
    }
  }

  // The sandbox trades play money at live prices, so it works on both networks. Only real TAO is held back.
  const ownOnMainnet = network === 'finney' && wallet.mode === 'local'
  const dryRunReason = !ownOnMainnet ? '' : mainnetLive ? mainnetBlock(wallet) : 'Real orders are locked on mainnet, so you can only do a dry run.'
  const realTao = ownOnMainnet && !dryRunReason
  const needsUnlock = wallet.mode === 'local' && wallet.keyStatus === 'locked' && (network === 'testnet' || mainnetLive)
  /** Sent with every order, so it is refused if another wallet was selected in the meantime. */
  const walletKey = wallet.mode === 'local' ? `local:${wallet.walletName}` : 'sandbox'

  const pricesLive = !subnets.some((s) => s.source === 'fallback')

  return (
    <TaoRouteContext.Provider
      value={{
        network,
        setNetwork,
        loading,
        backendOnline,
        offline,
        chainConnected,
        currentBlock,
        subnets,
        lockedSubnets,
        getSubnet,
        wallet,
        mainnetLive,
        dryRunReason,
        realTao,
        needsUnlock,
        walletOpen,
        setWalletOpen,
        jobs,
        watchers,
        pricesLive,
        actionError,
        clearActionError: () => setActionError(null),
        refreshAll,
        selectWallet,
        unlockWallet,
        resetSandbox,
        topupSandbox,
        submitTwap,
        changeValidator,
        updateJobStatus,
        createWatcher,
        toggleWatcher,
        deleteWatcher,
        submitRebalance,
      }}
    >
      {children}
    </TaoRouteContext.Provider>
  )
}

export function useTaoRoute() {
  const ctx = useContext(TaoRouteContext)
  if (!ctx) throw new Error('useTaoRoute must be used inside TaoRouteProvider')
  return ctx
}
