import React, { useEffect, useRef, useState } from 'react'

import { AppShell } from '../../components/layout/AppShell'
import { LoadingState } from '../../components/ui/LogoLoader'
import { useTaoRoute } from '../../context/TaoRouteContext'
import { roundDown, stakeableInSlices } from '../../lib/balance'
import { capUnderLimit, quoteTrade, slicesWithinLimit } from '../../lib/trade'
import { confirmBlocks, exampleTrade, startingAmount, twapDefaults } from '../../data/mockData'
import type { AppScreenProps } from '../../types/routes'
import { OrderBuilder } from './components/OrderBuilder'
import { OrderOutcome } from './components/OrderOutcome'
import { buildSchedule } from './components/schedule'
import type { Order, OrderState } from './components/types'

type Props = Partial<typeof args> & AppScreenProps

const LAST_NETUID_KEY = 'lexeme:lastNetuid'

function readLastNetuid(): number | undefined {
  try {
    const raw = localStorage.getItem(LAST_NETUID_KEY)
    const parsed = raw ? Number(raw) : NaN
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
  } catch {
    return undefined
  }
}

function saveLastNetuid(netuid: number) {
  try {
    localStorage.setItem(LAST_NETUID_KEY, String(netuid))
  } catch {
    // Ignore storage errors
  }
}

/** Route: /app/twap. Opens on the last subnet visited, or on ?subnet=<netuid>. */
export default function TwapRouter(props: Props) {
  const { state, side, network = 'testnet', trade, onNetworkChange, onNavigate } = { ...args, ...props }
  const { loading, subnets, getSubnet, wallet, currentBlock, submitTwap } = useTaoRoute()
  const [status, setStatus] = useState(state as OrderState)
  const [pending, setPending] = useState<OrderState | null>(null)
  const sending = useRef(false)
  const initialNetuid = subnetFromUrl() ?? readLastNetuid() ?? trade?.netuid ?? exampleTrade.netuid
  const initialSide = (trade?.side ?? side) as Order['side']
  const mostStakeable = (netuid: number, maxSlippagePct: number) => {
    const pool = subnets.find((s) => s.netuid === netuid)
    return pool ? stakeableInSlices(wallet.freeTao, pool.liquidityTao, maxSlippagePct, wallet) : 0
  }
  // Staking starts at the size carried from the last page, never the whole balance. Unstaking starts at the full position.
  const suggested = (orderSide: Order['side'], netuid: number) =>
    orderSide === 'stake'
      ? Math.min(startingAmount(trade?.amountTao), mostStakeable(netuid, exampleTrade.maxSlippagePct))
      : roundDown(wallet.stakedByNetuid[netuid] ?? 0)
  const userEditedAmount = useRef(false)

  const [order, setOrder] = useState<Order>(() => ({
    side: initialSide,
    netuid: initialNetuid,
    amount: String(suggested(initialSide, initialNetuid)),
    maxSlippagePct: exampleTrade.maxSlippagePct,
    ...twapDefaults,
  }))

  useEffect(() => setStatus(state as OrderState), [state])
  useEffect(() => {
    saveLastNetuid(order.netuid)
  }, [order.netuid])

  // Reset manual amount edit flag when switching wallet or network so default max balance refreshes
  useEffect(() => {
    userEditedAmount.current = false
  }, [wallet.mode, wallet.walletName, network])
  // A validator belongs to one subnet on one network.
  useEffect(() => setOrder((current) => ({ ...current, validator: null })), [network])

  // Sync default amount to live max balance once wallet loads (unless user manually edited it)
  useEffect(() => {
    if (loading || !wallet.balancesKnown || userEditedAmount.current) return
    setOrder((current) => ({ ...current, amount: String(suggested(current.side, current.netuid)) }))
  }, [loading, network, wallet.balancesKnown, wallet.freeTao, wallet.stakedByNetuid, order.side, order.netuid, subnets.length > 0])

  // The remembered subnet may have no pool on this network. Move to one that does, rather than quote the wrong pool.
  useEffect(() => {
    if (!loading && subnets.length > 0 && !subnets.some((s) => s.netuid === order.netuid)) {
      setOrder((current) => ({ ...current, netuid: subnets[0].netuid, validator: null }))
    }
  }, [loading, subnets, order.netuid])

  // A dry-run on one network says nothing about the other.
  useEffect(() => {
    if (network === 'finney') setStatus((current) => (current === 'started' ? 'draft' : current))
  }, [network])

  const amountTao = Math.max(0, Number(order.amount) || 0)
  const balanceTao = order.side === 'stake' ? wallet.freeTao : (wallet.stakedByNetuid[order.netuid] ?? 0)
  const priceLimitPct = order.priceLimit ? order.priceLimitPct : undefined
  const sliceCap = capUnderLimit(order.maxSlippagePct, priceLimitPct)
  const maxTao = order.side === 'stake' ? mostStakeable(order.netuid, sliceCap) : roundDown(balanceTao)
  const { liquidityTao, alphaPrice } = getSubnet(order.netuid)
  const quote = quoteTrade(liquidityTao, amountTao, { maxSlippagePct: sliceCap })
  const goesNow = priceLimitPct ? slicesWithinLimit(quote, liquidityTao, priceLimitPct, order.side) : quote.slices
  // As the slices will really land. The sandbox fills at once, but the chain needs a moment to confirm each one.
  const paced = wallet.mode === 'local' ? { ...order, intervalBlocks: order.intervalBlocks + confirmBlocks } : order
  const slices = buildSchedule(quote, liquidityTao, paced, status, currentBlock, goesNow)

  const runOrder = async (dryRun: boolean) => {
    // A second click before the first order is placed must not place another.
    if (sending.current) return
    sending.current = true
    setPending(dryRun ? 'dry-run' : 'started')
    const job = await submitTwap({
      direction: order.side,
      netuid: order.netuid,
      amountTao,
      maxSlippagePct: order.maxSlippagePct,
      intervalBlocks: order.intervalBlocks,
      autoPause: order.autoPause,
      dryRun,
      hotkeySs58: order.side === 'stake' ? (order.validator ?? undefined) : undefined,
      ...(priceLimitPct && { priceLimitPct, expireBlocks: order.expireBlocks, onExpiry: order.onExpiry }),
    })
    sending.current = false
    setPending(null)
    if (job) setStatus(dryRun ? 'dry-run' : 'started')
  }

  return (
    <AppShell
      route="/app/twap"
      title="TWAP Router"
      description="Split one large order into slices, so each one stays under your slippage cap."
      network={network}
      onNetworkChange={onNetworkChange}
      onNavigate={onNavigate}
    >
      <div className="grid grid-cols-1 items-start gap-x-16 gap-y-12 lg:grid-cols-[360px_minmax(0,1fr)]">
        <OrderBuilder
          order={order}
          amountTao={amountTao}
          balanceTao={balanceTao}
          maxTao={maxTao}
          sliceCount={quote.slices}
          goesNow={goesNow}
          alphaPrice={alphaPrice}
          status={status}
          pending={pending}
          network={network}
          onChange={(change) => {
            if ('amount' in change) {
              userEditedAmount.current = true
            }
            if ('side' in change && change.side) {
              if (change.side === order.side) return
              userEditedAmount.current = false
              const amount = String(suggested(change.side, change.netuid ?? order.netuid))
              setOrder((current) => ({ ...current, ...change, amount }))
            } else if ('netuid' in change && change.netuid !== undefined) {
              saveLastNetuid(change.netuid)
              if (order.side === 'unstake') {
                userEditedAmount.current = false
                const amount = String(suggested('unstake', change.netuid))
                setOrder((current) => ({ ...current, ...change, amount }))
              } else {
                setOrder((current) => ({ ...current, ...change }))
              }
            } else {
              setOrder((current) => ({ ...current, ...change }))
            }
            setStatus('draft')
          }}
          onDryRun={() => void runOrder(true)}
          onStart={() => void runOrder(false)}
          onUseTestnet={() => onNetworkChange?.('testnet')}
          onViewJobs={() => onNavigate?.('/app/jobs')}
        />
        <div className="grid min-w-0 grid-cols-1 gap-5">
          {loading && subnets.length === 0 ? (
            <LoadingState>Reading pools from {network === 'finney' ? 'Finney' : 'testnet'}</LoadingState>
          ) : (
            <OrderOutcome
              quote={quote}
              amountTao={amountTao}
              liquidityTao={liquidityTao}
              order={paced}
              slices={slices}
              goesNow={goesNow}
            />
          )}
        </div>
      </div>
    </AppShell>
  )
}

export const args = {
  state: 'draft',
  side: 'stake',
}

export const argTypes = {
  state: { control: 'radio', options: ['draft', 'dry-run', 'started'] },
  side: { control: 'radio', options: ['stake', 'unstake'] },
}

function subnetFromUrl() {
  const value = new URLSearchParams(window.location.search).get('subnet')
  // If it has no pool, the page moves to one that does.
  return value && /^\d+$/.test(value) ? Number(value) : undefined
}
