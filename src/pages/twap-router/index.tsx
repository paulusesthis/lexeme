import React, { useEffect, useRef, useState } from 'react'

import { AppShell } from '../../components/layout/AppShell'
import { useTaoRoute } from '../../context/TaoRouteContext'
import { quoteTrade } from '../../lib/trade'
import { exampleTrade, subnets as fallbackSubnets, twapDefaults } from '../../data/mockData'
import type { AppScreenProps } from '../../types/routes'
import { ComparisonCard } from './components/ComparisonCard'
import { OrderBuilder } from './components/OrderBuilder'
import { ScheduleCard } from './components/ScheduleCard'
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

function formatMax(val: number) {
  return val > 0 ? String(Number(val.toFixed(4))) : '0'
}

/** Route: /app/twap. Opens on the last subnet visited, or on ?subnet=<netuid>. */
export default function TwapRouter(props: Props) {
  const { state, side, network = 'testnet', trade, onNetworkChange, onNavigate } = { ...args, ...props }
  const { loading, subnets, wallet, currentBlock, submitTwap } = useTaoRoute()
  const [status, setStatus] = useState(state as OrderState)
  const initialNetuid = subnetFromUrl() ?? readLastNetuid() ?? trade?.netuid ?? exampleTrade.netuid
  const initialSide = (trade?.side ?? side) as Order['side']
  const initialMax =
    initialSide === 'stake' ? wallet.freeTao : (wallet.stakedByNetuid[initialNetuid] ?? 0)
  const userEditedAmount = useRef(false)

  const [order, setOrder] = useState<Order>(() => ({
    side: initialSide,
    netuid: initialNetuid,
    amount: formatMax(initialMax),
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

  // Sync default amount to live max balance once wallet loads (unless user manually edited it)
  useEffect(() => {
    if (loading || userEditedAmount.current) return
    const maxVal = order.side === 'stake' ? wallet.freeTao : (wallet.stakedByNetuid[order.netuid] ?? 0)
    setOrder((current) => ({ ...current, amount: formatMax(maxVal) }))
  }, [loading, wallet.freeTao, wallet.stakedByNetuid, order.side, order.netuid])

  // A dry-run on one network says nothing about the other.
  useEffect(() => {
    if (network === 'finney') setStatus((current) => (current === 'started' ? 'draft' : current))
  }, [network])

  const amountTao = Math.max(0, Number(order.amount) || 0)
  const availableTao = order.side === 'stake' ? wallet.freeTao : (wallet.stakedByNetuid[order.netuid] ?? 0)
  const activePool = subnets.find((s) => s.netuid === order.netuid) ?? subnets[0] ?? fallbackSubnets[0]
  const quote = quoteTrade(activePool.liquidityTao, amountTao, {
    maxSlippagePct: order.maxSlippagePct,
  })
  const slices = buildSchedule(quote, order, status, currentBlock)

  const runOrder = async (dryRun: boolean) => {
    const job = await submitTwap({
      direction: order.side,
      netuid: order.netuid,
      amountTao,
      maxSlippagePct: order.maxSlippagePct,
      intervalBlocks: order.intervalBlocks,
      autoPause: order.autoPause,
      dryRun,
    })
    if (job) setStatus(dryRun ? 'dry-run' : 'started')
  }

  return (
    <AppShell
      route="/app/twap"
      title="TWAP Router"
      description="Split one large order into slices that each stay under your slippage cap."
      network={network}
      onNetworkChange={onNetworkChange}
      onNavigate={onNavigate}
    >
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)] xl:grid-cols-[400px_minmax(0,1fr)]">
        <OrderBuilder
          order={order}
          amountTao={amountTao}
          availableTao={availableTao}
          sliceCount={quote.slices}
          status={status}
          network={network}
          onChange={(change) => {
            if ('amount' in change) {
              userEditedAmount.current = true
            }
            if ('side' in change && change.side) {
              if (change.side === order.side) return
              userEditedAmount.current = false
              const nextMax =
                change.side === 'stake' ? wallet.freeTao : (wallet.stakedByNetuid[change.netuid ?? order.netuid] ?? 0)
              setOrder((current) => ({ ...current, ...change, amount: formatMax(nextMax) }))
            } else if ('netuid' in change && change.netuid !== undefined) {
              saveLastNetuid(change.netuid)
              if (order.side === 'unstake') {
                userEditedAmount.current = false
                const nextMax = wallet.stakedByNetuid[change.netuid] ?? 0
                setOrder((current) => ({ ...current, ...change, amount: formatMax(nextMax) }))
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
          <ComparisonCard
            quote={quote}
            amountTao={amountTao}
            slices={slices}
            maxSlippagePct={order.maxSlippagePct}
          />
          <ScheduleCard quote={quote} slices={slices} intervalBlocks={order.intervalBlocks} />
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
  return fallbackSubnets.find((subnet) => String(subnet.netuid) === value)?.netuid
}
