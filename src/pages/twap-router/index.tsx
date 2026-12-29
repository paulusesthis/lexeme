import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { AppShell } from '../../components/layout/AppShell'
import { ConfirmOrder, type OrderToConfirm } from '../../components/trade/ConfirmOrder'
import { readValidators, shortKey } from '../../components/trade/ValidatorPicker'
import { LoadingState } from '../../components/ui/LogoLoader'
import { useTaoRoute } from '../../context/TaoRouteContext'
import { formatBalance, roundDown, stakeableInSlices } from '../../lib/balance'
import { blocksToMinutes, formatAlpha, formatMinutes, formatTao, subnetLabel } from '../../lib/format'
import { amountReceived, capUnderLimit, quoteTrade, slicesWithinLimit } from '../../lib/trade'
import { useOnChange } from '../../lib/useOnChange'
import { confirmBlocks, exampleTrade, startingAmount, twapDefaults, type Job } from '../../data/mockData'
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
  const { loading, offline, subnets, getSubnet, wallet, currentBlock, submitTwap, dryRunReason } = useTaoRoute()
  const [status, setStatus] = useState(state as OrderState)
  const [confirming, setConfirming] = useState<OrderToConfirm | null>(null)
  const [dryRunJob, setDryRunJob] = useState<Job | null>(null)
  const [pending, setPending] = useState<OrderState | null>(null)
  const sending = useRef(false)
  const initialNetuid = subnetFromUrl() ?? readLastNetuid() ?? trade?.netuid ?? exampleTrade.netuid
  const initialSide = (trade?.side ?? side) as Order['side']
  const mostStakeable = (netuid: number, maxSlippagePct: number) => {
    const pool = subnets.find((s) => s.netuid === netuid)
    return pool ? stakeableInSlices(wallet.freeTao, pool.liquidityTao, maxSlippagePct, wallet) : 0
  }
  // Staking starts at the size carried from the last page, never the whole balance. Unstaking starts at the full position.
  // Blank until the balance is known, since any number before that would be a guess.
  const suggested = (orderSide: Order['side'], netuid: number) => {
    if (!wallet.balancesKnown) return ''
    const start = startingAmount(trade?.amountTao)
    const affordable =
      orderSide === 'stake'
        ? Math.min(start, mostStakeable(netuid, exampleTrade.maxSlippagePct))
        : roundDown(wallet.stakedByNetuid[netuid] ?? 0)
    // An empty wallet can still try a dry run, so give it a size to start from.
    return String(affordable || (dryRunReason ? start : 0))
  }
  const userEditedAmount = useRef(false)

  const [order, setOrder] = useState<Order>(() => ({
    side: initialSide,
    netuid: initialNetuid,
    amount: suggested(initialSide, initialNetuid),
    maxSlippagePct: exampleTrade.maxSlippagePct,
    ...twapDefaults,
  }))

  useEffect(() => setStatus(state as OrderState), [state])
  useEffect(() => {
    saveLastNetuid(order.netuid)
  }, [order.netuid])

  // An amount, validator or result belongs to one wallet on one network. Never quote it against another.
  const contextKey = `${wallet.mode}:${wallet.walletName}:${network}`
  useOnChange(contextKey, () => {
    userEditedAmount.current = false
    setOrder((current) => ({ ...current, amount: '', validator: null }))
    setStatus('draft')
    setConfirming(null)
  })

  // Suggest an amount as soon as the balance and the pool are known, unless the user typed one.
  useLayoutEffect(() => {
    if (subnets.length === 0 || !wallet.balancesKnown || userEditedAmount.current) return
    setOrder((current) => ({ ...current, amount: suggested(current.side, current.netuid) }))
  }, [contextKey, wallet.balancesKnown, wallet.freeTao, wallet.stakedByNetuid, dryRunReason, order.side, order.netuid, subnets.length > 0])

  // The remembered subnet may have no pool on this network. Move to one that does, rather than quote the wrong pool.
  useLayoutEffect(() => {
    if (subnets.length > 0 && !subnets.some((s) => s.netuid === order.netuid)) {
      setOrder((current) => ({ ...current, netuid: subnets[0].netuid, validator: null }))
    }
  }, [subnets, order.netuid])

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

  const runOrder = async (dryRun: boolean, validator = order.validator) => {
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
      hotkeySs58: order.side === 'stake' ? (validator ?? undefined) : undefined,
      ...(priceLimitPct && { priceLimitPct, expireBlocks: order.expireBlocks, onExpiry: order.onExpiry }),
    })
    sending.current = false
    setPending(null)
    if (!job) return
    if (dryRun) setDryRunJob(job)
    setStatus(dryRun ? 'dry-run' : 'started')
  }

  /** Every order asks first, and goes to the validator named there even if the recommendation changes meanwhile. */
  const start = async () => {
    const staking = order.side === 'stake'
    if (staking) setPending('started') // The list is nearly always here already, but it can still be on its way
    const list = staking ? await readValidators(order.netuid, network).catch(() => null) : null
    if (staking) setPending(null)
    const validator = order.validator ? list?.find(({ hotkey }) => hotkey === order.validator) : list?.[0]
    const hotkey = order.validator ?? validator?.hotkey ?? null
    const waits = goesNow < quote.slices
    const nowTao = waits ? goesNow * quote.sliceTao : amountTao
    const { costTao, costPct } = quoteTrade(liquidityTao, nowTao)
    const received = amountReceived(liquidityTao, alphaPrice, nowTao, order.side)

    const rows: OrderToConfirm['rows'] = [['Subnet', subnetLabel(getSubnet(order.netuid))]]
    if (staking) {
      const none = list ? 'None is paying stakers now' : 'Could not be read'
      rows.push(['Validator', hotkey ? `${validator?.name || 'Unnamed'} (${shortKey(hotkey)})` : none])
    }
    rows.push([
      'Slices',
      goesNow > 1 ? `${quote.slices}, over ${formatMinutes(blocksToMinutes((quote.slices - 1) * paced.intervalBlocks))} or more` : String(quote.slices),
    ])
    if (priceLimitPct) rows.push(['Price limit', `${priceLimitPct}% ${staking ? 'above' : 'below'} the price now`])
    // The rest may never go out, so the figures below are only for the part that does.
    if (waits) rows.push(['Fits the limit now', formatBalance(nowTao)])
    if (nowTao > 0) {
      rows.push(['Costs about', `${formatTao(costTao, costTao < 0.1 ? 4 : 2)} (${costPct.toFixed(2)}%)`])
      rows.push(['You get about', staking ? formatAlpha(received) : formatTao(received, received < 1 ? 4 : 2)])
    }
    const verb = staking ? 'Stake' : 'Unstake'
    setConfirming({
      title: `${verb} ${formatBalance(amountTao)}?`,
      rows,
      note: [
        staking && `Alpha is SN${order.netuid}’s own token.`,
        quote.slices > 1 && 'You can stop the slices that are still waiting in Jobs.',
      ]
        .filter(Boolean)
        .join(' '),
      action: verb,
      send: () => void runOrder(false, hotkey),
    })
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
          alphaPrice={alphaPrice}
          status={status}
          dryRun={dryRunJob}
          pending={pending}
          network={network}
          onChange={(change) => {
            if ('amount' in change) {
              userEditedAmount.current = true
            }
            if ('side' in change && change.side) {
              if (change.side === order.side) return
              userEditedAmount.current = false
              const amount = suggested(change.side, change.netuid ?? order.netuid)
              setOrder((current) => ({ ...current, ...change, amount }))
            } else if ('netuid' in change && change.netuid !== undefined) {
              saveLastNetuid(change.netuid)
              if (order.side === 'unstake') {
                userEditedAmount.current = false
                const amount = suggested('unstake', change.netuid)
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
          onStart={() => void start()}
          onViewJobs={() => onNavigate?.('/app/jobs')}
        />
        <div className="grid min-w-0 grid-cols-1 gap-5">
          {loading && subnets.length === 0 ? (
            <LoadingState>Reading pools from {network === 'finney' ? 'Finney' : 'testnet'}</LoadingState>
          ) : order.amount === '' && !wallet.balancesKnown && !offline ? (
            <LoadingState>Reading your balance</LoadingState>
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
      <ConfirmOrder order={confirming} onClose={() => setConfirming(null)} />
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
