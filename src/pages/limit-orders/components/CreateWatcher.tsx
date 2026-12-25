import React, { useEffect, useRef, useState } from 'react'

import { Button } from '../../../components/ui/Button'
import { Card, CardHeader } from '../../../components/ui/Card'
import { Field, Input, Select } from '../../../components/ui/Field'
import { Segmented } from '../../../components/ui/Segmented'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { cn } from '../../../lib/cn'
import { changeTone, formatChange, formatSigned, formatTao } from '../../../lib/format'
import { quoteTrade } from '../../../lib/trade'
import { exampleTrade, type NetworkId, type Watcher, type WatcherExecutionMode, type WatcherKind } from '../../../data/mockData'
import type { TradeDraft } from '../../../types/routes'

import { formatPrice, percentToTarget, watcherKinds } from './watcherKinds'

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

function formatMax(val: number) {
  return val > 0 ? String(Number(val.toFixed(4))) : '0'
}

export function CreateWatcher({ initialKind, trade = exampleTrade, network, onCreate }: Props) {
  const { loading, subnets, getSubnet, wallet } = useTaoRoute()
  const [kind, setKind] = useState(initialKind)
  const [netuid, setNetuid] = useState(() => readLastNetuid(trade.netuid))
  const [target, setTarget] = useState(() =>
    priceAt(getSubnet(readLastNetuid(trade.netuid)).alphaPrice, watcherKinds[initialKind].defaultPct)
  )
  const initialSide = watcherKinds[initialKind].side
  const initialMax = initialSide === 'stake' ? wallet.freeTao : (wallet.stakedByNetuid[readLastNetuid(trade.netuid)] ?? 0)
  const userEditedAmount = useRef(false)
  const [amount, setAmount] = useState(() => formatMax(initialMax))
  const [slippage, setSlippage] = useState(String(exampleTrade.maxSlippagePct))
  const [executionMode, setExecutionMode] = useState<WatcherExecutionMode>('twap')
  const [confirmation, setConfirmation] = useState('')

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

  useEffect(() => {
    if (loading || userEditedAmount.current) return
    const maxVal = side === 'stake' ? wallet.freeTao : (wallet.stakedByNetuid[netuid] ?? 0)
    setAmount(formatMax(maxVal))
  }, [loading, side, netuid, wallet.freeTao, wallet.stakedByNetuid])
  const targetPrice = Number(target)
  const amountTao = Number(amount)
  const maxSlippagePct = Number(slippage)
  const movePct = percentToTarget(spot, targetPrice)
  const fits = (pct: number) => (direction === 'up' ? pct > 0 : pct < 0)

  const targetError = !(targetPrice > 0)
    ? 'Enter a target price.'
    : !fits(movePct)
      ? `${label} needs a target ${direction === 'up' ? 'above' : 'below'} spot.`
      : ''
  const rawStaked = wallet.stakedByNetuid[netuid] ?? 0
  const stakedOnSubnet = rawStaked >= 0.005 ? rawStaked : 0
  const amountError = !(amountTao > 0)
    ? 'Enter an amount.'
    : amountTao < 0.01
      ? 'Minimum amount is 0.01 TAO.'
      : side === 'stake' && amountTao > wallet.freeTao
        ? `Only ${formatTao(wallet.freeTao)} is free.`
        : side === 'unstake' && stakedOnSubnet <= 0
          ? `No staked TAO on SN${netuid} ${subnet.name} to unstake.`
          : side === 'unstake' && amountTao > stakedOnSubnet
            ? `Only ${formatTao(stakedOnSubnet)} staked on SN${netuid}.`
            : ''
  const isInstant = executionMode === 'instant'
  const slippageError = isInstant || (maxSlippagePct >= 0.1 && maxSlippagePct <= 20) ? '' : 'Use 0.1% to 20%.'
  const invalid = Boolean(targetError || amountError || slippageError)
  const quote = invalid ? null : quoteTrade(subnet.liquidityTao, amountTao, { maxSlippagePct: isInstant ? 20 : maxSlippagePct })
  const slices = !quote ? 0 : isInstant ? 1 : quote.slices
  const instantLossTao = quote ? (amountTao * quote.instantPct) / 100 : 0

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (invalid) return
    const created = await onCreate({ kind, netuid, targetPrice, amountTao, maxSlippagePct, executionMode })
    if (!created) return
    setConfirmation(
      `${label} watcher (${isInstant ? 'Instant' : 'TWAP'}) on SN${netuid} ${subnet.name} created${network === 'finney' ? ' in dry-run. Nothing will be signed.' : '.'}`
    )
  }

  return (
    <Card>
      <CardHeader title="Create Watcher">
        <Segmented
          label="Order type"
          className="w-full sm:w-auto"
          value={kind}
          onChange={(next) => {
            if (next === kind) return
            userEditedAmount.current = false
            setKind(next)
            const nextSide = watcherKinds[next].side
            const nextMax = nextSide === 'stake' ? wallet.freeTao : (wallet.stakedByNetuid[netuid] ?? 0)
            setAmount(formatMax(nextMax))
            setTarget(priceAt(spot, watcherKinds[next].defaultPct))
            setConfirmation('')
          }}
          options={(Object.keys(watcherKinds) as WatcherKind[]).map((value) => ({
            value,
            label: watcherKinds[value].label,
          }))}
        />
      </CardHeader>

      <form onSubmit={submit} onChange={() => setConfirmation('')}>
        <div className="grid gap-x-5 gap-y-5 p-4 sm:grid-cols-2 sm:gap-y-6 sm:p-5 lg:grid-cols-[1.15fr_1.35fr_1fr_1fr]">
          <Field label="Subnet" htmlFor="watcher-subnet">
            <Select
              id="watcher-subnet"
              value={netuid}
              onChange={(event) => {
                const next = Number(event.target.value)
                // Keep the same distance from spot on the new subnet.
                const pct = targetPrice > 0 ? movePct : watcherKinds[kind].defaultPct
                setNetuid(next)
                setTarget(priceAt(getSubnet(next).alphaPrice, pct))
                if (side === 'unstake') {
                  userEditedAmount.current = false
                  setAmount(formatMax(wallet.stakedByNetuid[next] ?? 0))
                }
              }}
            >
              {subnets.map((option) => (
                <option key={option.netuid} value={option.netuid}>
                  SN{option.netuid} {option.name}
                </option>
              ))}
            </Select>
            <p className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-muted sm:h-8 sm:text-[13px]">
              Spot
              <span className="font-mono text-ink">{formatPrice(spot)} TAO</span>
              <span className={cn('font-mono text-xs', changeTone(subnet.change24h))}>
                {formatChange(subnet.change24h)}
              </span>
            </p>
          </Field>

          <Field
            label="Target price"
            htmlFor="watcher-target"
            aside={
              targetPrice > 0 && <span className="font-mono text-xs text-ink">{formatSigned(movePct, 1)}% from spot</span>
            }
          >
            <Input
              id="watcher-target"
              className={cn('font-mono', targetError && INVALID)}
              suffix="TAO"
              inputMode="decimal"
              autoComplete="off"
              value={target}
              aria-invalid={Boolean(targetError)}
              aria-describedby="watcher-target-error"
              onChange={(event) => setTarget(event.target.value)}
            />
            <div className="grid grid-cols-4 gap-1.5">
              {QUICK_PCTS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  disabled={!fits(pct)}
                  aria-pressed={target === priceAt(spot, pct)}
                  title={fits(pct) ? undefined : `${label} triggers ${direction === 'up' ? 'above' : 'below'} spot`}
                  onClick={() => {
                    setTarget(priceAt(spot, pct))
                    setConfirmation('')
                  }}
                  className={cn(
                    'h-8 rounded-md border font-mono text-xs transition-[background-color,color,border-color] duration-150 ease-out disabled:cursor-not-allowed disabled:opacity-45',
                    target === priceAt(spot, pct)
                      ? 'border-line-strong bg-control-hover text-ink'
                      : 'border-line text-muted enabled:hover:bg-control enabled:hover:text-ink'
                  )}
                >
                  {formatSigned(pct, 0)}%
                </button>
              ))}
            </div>
            <ErrorText id="watcher-target-error">{targetError}</ErrorText>
          </Field>

          <Field
            label={side === 'stake' ? 'Amount' : 'Amount to unstake'}
            htmlFor="watcher-amount"
            aside={
              side === 'unstake' ? (
                <span className="font-mono text-xs">{formatTao(stakedOnSubnet)} staked</span>
              ) : undefined
            }
          >
            <Input
              id="watcher-amount"
              className={cn('font-mono', amountError && INVALID)}
              suffix="TAO"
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
            <p className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-muted sm:h-8 sm:text-[13px]">
              {side === 'stake' ? (
                <>
                  Free <span className="font-mono text-ink">{formatTao(wallet.freeTao)}</span>
                </>
              ) : (
                <>
                  Sells{' '}
                  <span className="font-mono text-ink">
                    {targetError || amountError ? '0' : Math.round(amountTao / targetPrice).toLocaleString('en-US')} α
                  </span>{' '}
                  at target
                </>
              )}
            </p>
            <ErrorText id="watcher-amount-error">{amountError}</ErrorText>
          </Field>

          <Field
            label="Execution"
            htmlFor="watcher-slippage"
            aside={
              <div className="inline-flex rounded-md border border-line bg-canvas p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setExecutionMode('twap')}
                  className={cn(
                    'rounded px-2 py-0.5 font-medium transition-colors',
                    !isInstant ? 'bg-control text-ink' : 'text-muted hover:text-ink'
                  )}
                >
                  TWAP
                </button>
                <button
                  type="button"
                  onClick={() => setExecutionMode('instant')}
                  className={cn(
                    'rounded px-2 py-0.5 font-medium transition-colors',
                    isInstant ? 'bg-control text-ink' : 'text-muted hover:text-ink'
                  )}
                >
                  Instant
                </button>
              </div>
            }
          >
            <Input
              id="watcher-slippage"
              className={cn('font-mono', slippageError && INVALID, isInstant && 'opacity-50')}
              suffix="%"
              inputMode="decimal"
              autoComplete="off"
              disabled={isInstant}
              placeholder={isInstant ? 'Market' : '0.5'}
              value={isInstant ? '' : slippage}
              aria-invalid={Boolean(slippageError)}
              aria-describedby="watcher-slippage-error"
              onChange={(event) => setSlippage(event.target.value)}
            />
            <p className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-muted sm:h-8 sm:text-[13px]">
              {!quote ? (
                <>Sent in <span className="font-mono text-ink">-</span> slices</>
              ) : isInstant ? (
                <span className="font-mono text-negative">
                  1 tx · -{quote.instantPct.toFixed(2)}% (-{formatTao(instantLossTao)} loss)
                </span>
              ) : (
                <>
                  <span>
                    <span className="font-mono text-ink">{slices}</span> {slices === 1 ? 'slice' : 'slices'}
                  </span>
                  {quote.savedTao > 0.005 && (
                    <span className="font-mono text-positive">· saves +{formatTao(quote.savedTao)}</span>
                  )}
                </>
              )}
            </p>
            <ErrorText id="watcher-slippage-error">{slippageError}</ErrorText>
          </Field>
        </div>

        <div className="flex flex-col gap-3.5 border-t border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5">
          <p className="text-sm text-muted" aria-live="polite">
            {confirmation ? (
              <span className="text-positive">{confirmation}</span>
            ) : invalid ? (
              'Check the fields marked in red to create this watcher.'
            ) : (
              <>
                When <span className="text-ink">SN{netuid}</span> {direction === 'up' ? 'rises' : 'falls'} to{' '}
                <span className="font-mono text-[13px] text-ink">{formatPrice(targetPrice)}</span>, {side}{' '}
                <span className="font-mono text-[13px] text-ink">{formatTao(amountTao)}</span>.
              </>
            )}
          </p>
          <Button type="submit" variant="primary" disabled={invalid} className="w-full sm:w-auto">
            Create Watcher
          </Button>
        </div>
      </form>
    </Card>
  )
}

function ErrorText({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} className={cn('text-xs text-negative', !children && 'hidden')}>
      {children}
    </p>
  )
}

const INVALID = 'border-negative hover:border-negative focus:border-negative'
const QUICK_PCTS = [-10, -5, 10, 25]

function priceAt(spot: number, pct: number) {
  return formatPrice(spot * (1 + pct / 100))
}
