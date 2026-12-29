import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { SubnetPicker } from '../../../components/trade/SubnetPicker'
import { ConfirmOrder, type OrderToConfirm } from '../../../components/trade/ConfirmOrder'
import { shortKey, ValidatorPicker } from '../../../components/trade/ValidatorPicker'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Field, Input } from '../../../components/ui/Field'
import { Segmented } from '../../../components/ui/Segmented'
import { TaoUnit } from '../../../components/ui/TaoLogo'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { cn } from '../../../lib/cn'
import { balanceError, formatBalance, roundDown, sliceError, stakeable, stakeableInSlices } from '../../../lib/balance'
import { changeTone, formatAlpha, formatChange, formatPrice, formatSigned, formatTao, subnetLabel } from '../../../lib/format'
import { amountReceived, quoteTrade } from '../../../lib/trade'
import { useOnChange } from '../../../lib/useOnChange'
import { exampleTrade, startingAmount, type NetworkId, type Watcher, type WatcherExecutionMode, type WatcherKind } from '../../../data/mockData'
import type { TradeDraft } from '../../../types/routes'

import { percentToTarget, watcherKinds } from './watcherKinds'

type Props = {
  initialKind: WatcherKind
  trade?: TradeDraft
  network: NetworkId
  onCreate: (draft: Omit<Watcher, 'id' | 'label' | 'status'>) => Promise<boolean>
}

const LAST_NETUID_KEY = 'lexeme:lastNetuid'

function readLastNetuid(fallback: number): number {
  try {
    const raw = localStorage.getItem(LAST_NETUID_KEY)
    const parsed = raw ? Number(raw) : NaN
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
  } catch {
    return fallback
  }
}

export function CreateWatcher({ initialKind, trade, network, onCreate }: Props) {
  const { loading, subnets, getSubnet, wallet, dryRunReason, needsUnlock, setWalletOpen } = useTaoRoute()
  const [confirming, setConfirming] = useState<OrderToConfirm | null>(null)
  const known = !loading && Boolean(wallet.balancesKnown)
  const [kind, setKind] = useState(initialKind)
  const [netuid, setNetuid] = useState(() => readLastNetuid(trade?.netuid ?? exampleTrade.netuid))
  const [target, setTarget] = useState(() =>
    priceAt(getSubnet(readLastNetuid(trade?.netuid ?? exampleTrade.netuid)).alphaPrice, watcherKinds[initialKind].defaultPct)
  )
  const userEditedAmount = useRef(false)
  const userEditedTarget = useRef(false)
  const mostStakeable = (subnetId: number) =>
    stakeableInSlices(wallet.freeTao, getSubnet(subnetId).liquidityTao, exampleTrade.maxSlippagePct, wallet)
  // Staking starts at the size carried from the last page, never the whole balance. Unstaking starts at the full position.
  // Blank until the balance is known, since any number before that would be a guess.
  const suggested = (orderSide: 'stake' | 'unstake', subnetId: number) => {
    if (!wallet.balancesKnown) return ''
    const start = startingAmount(trade?.amountTao)
    const affordable =
      orderSide === 'stake' ? Math.min(start, mostStakeable(subnetId)) : roundDown(wallet.stakedByNetuid[subnetId] ?? 0)
    // An empty wallet can still try a dry run, so give it a size to start from.
    return String(affordable || (dryRunReason ? start : 0))
  }
  const [amount, setAmount] = useState(() => suggested(watcherKinds[initialKind].side, readLastNetuid(trade?.netuid ?? exampleTrade.netuid)))
  const [slippage, setSlippage] = useState(String(exampleTrade.maxSlippagePct))
  const [executionMode, setExecutionMode] = useState<WatcherExecutionMode>('twap')
  const [confirmation, setConfirmation] = useState('')
  const [creating, setCreating] = useState(false)
  const [validator, setValidator] = useState<string | null>(null)

  const subnet = getSubnet(netuid)
  const spot = subnet.alphaPrice
  const { label, direction, side } = watcherKinds[kind]

  useEffect(() => {
    try {
      localStorage.setItem(LAST_NETUID_KEY, String(netuid))
    } catch {
      // Ignore storage errors
    }
  }, [netuid])

  // An amount belongs to one wallet on one network, and a target price to one network.
  const contextKey = `${wallet.mode}:${wallet.walletName}:${network}`
  useOnChange(contextKey, () => {
    userEditedAmount.current = false
    setAmount('')
    setConfirmation('')
    setConfirming(null)
  })
  useOnChange(network, () => {
    userEditedTarget.current = false
  })

  // Suggest an amount as soon as the balance and the pool are known, unless the user typed one.
  useLayoutEffect(() => {
    if (subnets.length === 0 || !wallet.balancesKnown || userEditedAmount.current) return
    setAmount(suggested(side, netuid))
  }, [contextKey, wallet.balancesKnown, side, netuid, wallet.freeTao, wallet.stakedByNetuid, dryRunReason, subnets.length > 0])

  // The remembered subnet may have no pool on this network.
  useLayoutEffect(() => {
    if (subnets.length > 0 && !subnets.some((s) => s.netuid === netuid)) setNetuid(subnets[0].netuid)
  }, [subnets, netuid])

  // A validator belongs to one subnet on one network.
  useEffect(() => setValidator(null), [netuid, network])

  // Until the user picks a target, keep it a set distance from the live price, which loads after this form.
  useLayoutEffect(() => {
    if (!userEditedTarget.current) setTarget(spot > 0 ? priceAt(spot, watcherKinds[kind].defaultPct) : '')
  }, [spot, kind, network])

  const targetPrice = Number(target)
  const amountTao = Number(amount)
  const maxSlippagePct = Number(slippage)
  const movePct = percentToTarget(spot, targetPrice)
  const fits = (pct: number) => (direction === 'up' ? pct > 0 : pct < 0)

  const targetError = !known
    ? ''
    : !(targetPrice > 0)
    ? 'Enter a target price.'
    : !fits(movePct)
      ? `Choose a price ${direction === 'up' ? 'above' : 'below'} the current one.`
      : ''
  const isInstant = executionMode === 'instant'
  const balanceTao = side === 'stake' ? wallet.freeTao : (wallet.stakedByNetuid[netuid] ?? 0)
  const maxTao =
    side === 'unstake'
      ? roundDown(balanceTao)
      : isInstant
        ? stakeable(wallet.freeTao, 1, wallet)
        : stakeableInSlices(wallet.freeTao, subnet.liquidityTao, maxSlippagePct || exampleTrade.maxSlippagePct, wallet)
  const amountError = !known
    ? ''
    : !(amountTao > 0)
    ? 'Enter an amount.'
    : amountTao < 0.01
      ? 'The smallest amount is 0.01 TAO.'
      : // Where only a dry run is possible nothing is spent, so any amount can be tried.
        (dryRunReason ? '' : balanceError(amountTao, balanceTao, maxTao, side)) ||
        (executionMode === 'twap'
          ? sliceError(quoteTrade(subnet.liquidityTao, amountTao, { maxSlippagePct: maxSlippagePct || 0.5 }).slices)
          : '')
  const slippageError = isInstant || (maxSlippagePct >= 0.1 && maxSlippagePct <= 20) ? '' : 'Use 0.1% to 20%.'
  const invalid = !known || Boolean(targetError || amountError || slippageError)
  const quote = invalid ? null : quoteTrade(subnet.liquidityTao, amountTao, { maxSlippagePct: isInstant ? 20 : maxSlippagePct })
  const slices = !quote ? 0 : isInstant ? 1 : quote.slices

  const create = async () => {
    if (invalid || creating) return
    setCreating(true)
    const created = await onCreate({
      kind,
      netuid,
      targetPrice,
      amountTao,
      maxSlippagePct,
      executionMode,
      hotkeySs58: side === 'stake' ? (validator ?? undefined) : undefined,
      dryRun: dryRunReason !== '',
    })
    setCreating(false)
    if (!created) return
    setConfirmation(
      `Watching ${subnetLabel(subnet)}.${dryRunReason && ` ${dryRunReason} Nothing will be sent.`}`
    )
  }

  /** Asks first, unless it can only be a dry run. This is the only time, as the order goes out by itself later. */
  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (needsUnlock) return setWalletOpen(true)
    if (invalid || creating) return
    if (dryRunReason) return void create()
    // At the target price the same position is worth more or less, and the pool holds more or less TAO.
    const moved = targetPrice / spot
    const tradedTao = side === 'unstake' && wallet.mode === 'local' ? Math.min(amountTao, balanceTao * moved) : amountTao
    const received = amountReceived(subnet.liquidityTao * Math.sqrt(moved), targetPrice, tradedTao, side)
    const rows: OrderToConfirm['rows'] = [
      ['Order', label],
      ['Subnet', subnetLabel(subnet)],
      ['When the price', `${direction === 'up' ? 'rises' : 'falls'} to ${formatPrice(targetPrice)} TAO`],
      [side === 'stake' ? 'Stake' : 'Unstake', formatBalance(amountTao)],
    ]
    if (side === 'stake') rows.push(['Validator', validator ? shortKey(validator) : 'The recommended one at that time'])
    rows.push(['Sent', isInstant ? 'All at once' : `In slices, under ${maxSlippagePct}% slippage each`])
    rows.push(['You get about', side === 'stake' ? formatAlpha(received) : formatTao(received, received < 1 ? 4 : 2)])
    setConfirming({
      title: 'Create this watcher?',
      rows,
      note: `When the price gets there, Lexeme sends this without asking again.${
        wallet.mode === 'local' ? ' It has to be running, with your wallet unlocked.' : ''
      }`,
      action: 'Create watcher',
      send: () => void create(),
    })
  }

  const changeKind = (next: WatcherKind) => {
    if (next === kind) return
    userEditedAmount.current = false
    userEditedTarget.current = false
    setKind(next)
    setAmount(suggested(watcherKinds[next].side, netuid))
    setTarget(priceAt(spot, watcherKinds[next].defaultPct))
    setConfirmation('')
  }

  const pickTarget = (pct: number) => {
    userEditedTarget.current = true
    setTarget(priceAt(spot, pct))
    setConfirmation('')
  }

  return (
    <Card className="overflow-visible lg:sticky lg:top-20">
      <form onSubmit={submit} onChange={() => setConfirmation('')}>
        <div className="flex flex-col gap-5 p-4 sm:p-5">
          <Segmented
            label="Order type"
            fill
            value={kind}
            onChange={changeKind}
            options={(Object.keys(watcherKinds) as WatcherKind[]).map((value) => ({
              value,
              label: watcherKinds[value].label,
            }))}
          />

          <Field
            label="Subnet"
            htmlFor="watcher-subnet"
            aside={
              <span className="tabular-nums">
                Now <span className="text-ink">{formatPrice(spot)}</span>{' '}
                <span className={changeTone(subnet.change24h)}>{formatChange(subnet.change24h)}</span>
              </span>
            }
          >
            <SubnetPicker
              id="watcher-subnet"
              value={netuid}
              staked={side === 'unstake' ? wallet.stakedByNetuid : undefined}
              onChange={(next) => {
                setConfirmation('')
                // Keep the same distance from spot on the new subnet.
                const pct = targetPrice > 0 ? movePct : watcherKinds[kind].defaultPct
                setNetuid(next)
                setTarget(priceAt(getSubnet(next).alphaPrice, pct))
                if (side === 'unstake') {
                  userEditedAmount.current = false
                  setAmount(suggested(side, next))
                }
              }}
            />
          </Field>

          {side === 'stake' && (
            <Field label="Validator" htmlFor="watcher-validator">
              <ValidatorPicker
                id="watcher-validator"
                netuid={netuid}
                network={network}
                value={validator}
                onChange={(hotkey) => {
                  setValidator(hotkey)
                  setConfirmation('')
                }}
              />
            </Field>
          )}

          <Field
            label="Target price"
            htmlFor="watcher-target"
            aside={
              targetPrice > 0 && (
                <span className="tabular-nums">
                  {Math.abs(movePct).toFixed(1)}% {movePct < 0 ? 'below' : 'above'} now
                </span>
              )
            }
          >
            <Input
              id="watcher-target"
              className={cn('font-mono', targetError && INVALID)}
              suffix={<TaoUnit />}
              inputMode="decimal"
              autoComplete="off"
              value={target}
              aria-invalid={Boolean(targetError)}
              aria-describedby="watcher-target-error"
              onChange={(event) => {
                userEditedTarget.current = true
                setTarget(event.target.value)
              }}
            />
            <div className="grid grid-cols-4 gap-1.5">
              {(direction === 'up' ? [5, 10, 25, 50] : [-5, -10, -25, -50]).map((pct) => (
                <Button
                  key={pct}
                  size="sm"
                  aria-pressed={target === priceAt(spot, pct)}
                  className={cn('px-0 text-xs tabular-nums', target === priceAt(spot, pct) && 'bg-control-hover')}
                  onClick={() => pickTarget(pct)}
                >
                  {formatSigned(pct, 0)}%
                </Button>
              ))}
            </div>
            <ErrorText id="watcher-target-error">{targetError}</ErrorText>
          </Field>

          <Field
            label={side === 'stake' ? 'Amount to stake' : 'Amount to unstake'}
            htmlFor="watcher-amount"
            aside={
              <span className="tabular-nums">
                {known ? `${formatBalance(balanceTao)} ${side === 'stake' ? 'free' : 'staked'}` : 'Reading balance'}
              </span>
            }
          >
            <Input
              id="watcher-amount"
              className={cn('font-mono', amountError && INVALID)}
              suffix={<TaoUnit />}
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              aria-invalid={Boolean(amountError)}
              aria-describedby="watcher-amount-error"
              onChange={(event) => {
                userEditedAmount.current = true
                setAmount(event.target.value)
              }}
            />
            <ErrorText id="watcher-amount-error">{amountError}</ErrorText>
          </Field>

          <Field label="When it triggers" htmlFor="watcher-slippage">
            <Segmented<WatcherExecutionMode>
              label="How to send the order"
              fill
              value={executionMode}
              onChange={(mode) => {
                setExecutionMode(mode)
                setConfirmation('')
              }}
              options={[
                { value: 'twap', label: 'Send in slices' },
                { value: 'instant', label: 'Send at once' },
              ]}
            />
            {!isInstant && (
              <div className="mt-1 flex items-center justify-between gap-4">
                <label htmlFor="watcher-slippage" className="text-[13px] text-muted">
                  Slippage cap per slice
                </label>
                <div className="w-24">
                  <Input
                    id="watcher-slippage"
                    className={cn('font-mono', slippageError && INVALID)}
                    suffix="%"
                    inputMode="decimal"
                    autoComplete="off"
                    value={slippage}
                    aria-invalid={Boolean(slippageError)}
                    aria-describedby="watcher-slippage-error"
                    onChange={(event) => setSlippage(event.target.value)}
                  />
                </div>
              </div>
            )}
            <ErrorText id="watcher-slippage-error">{slippageError}</ErrorText>
          </Field>
        </div>

        <div className="border-t border-line p-4 sm:p-5">
          <p className="mb-4 text-pretty text-sm leading-relaxed text-muted" aria-live="polite">
            {confirmation ? (
              <span className="text-ink">{confirmation}</span>
            ) : !known ? (
              'Reading your balance and live prices.'
            ) : !quote ? (
              'Fix the fields marked in red to create this watcher.'
            ) : (
              <>
                {slices > 1 ? `Sent in ${slices} slices, it` : 'Sent at once, it'} would lose about{' '}
                <span className="whitespace-nowrap tabular-nums text-ink">{formatTao(quote.costTao)}</span> to slippage
                and the swap fee.
              </>
            )}
          </p>
          <Button type="submit" variant="primary" busy={creating && 'Creating'} disabled={invalid && !needsUnlock} className="h-10 w-full">
            {needsUnlock ? 'Unlock wallet' : 'Create watcher'}
          </Button>
        </div>
      </form>
      <ConfirmOrder order={confirming} onClose={() => setConfirming(null)} />
    </Card>
  )
}

function ErrorText({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} className={cn('text-[13px] text-negative', !children && 'hidden')}>
      {children}
    </p>
  )
}

const INVALID = 'border-negative hover:border-negative focus:border-negative'

function priceAt(spot: number, pct: number) {
  return formatPrice(spot * (1 + pct / 100))
}
