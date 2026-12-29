import React from 'react'
import { ArrowRight } from 'lucide-react'

import { DryRunResult } from '../../../components/trade/DryRunResult'
import { SubnetPicker } from '../../../components/trade/SubnetPicker'
import { ValidatorPicker } from '../../../components/trade/ValidatorPicker'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Field, Input, Select } from '../../../components/ui/Field'
import { Segmented } from '../../../components/ui/Segmented'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { Range } from '../../../components/ui/Range'
import { TaoUnit } from '../../../components/ui/TaoLogo'
import { balanceError, formatBalance, roundDown, sliceError } from '../../../lib/balance'
import { blocksToMinutes, formatDuration, formatMinutes, formatPrice } from '../../../lib/format'
import { twapIntervals, twapTimeLimits, type Job, type NetworkId, type OnExpiry } from '../../../data/mockData'
import { Toggle } from './Toggle'
import type { Order, OrderState } from './types'

type Props = {
  order: Order
  amountTao: number
  /** Free balance when staking, position size when unstaking. */
  balanceTao: number
  /** The most of it this order can use, after network fees. */
  maxTao: number
  sliceCount: number
  alphaPrice: number
  status: OrderState
  /** What the last dry run came back with. */
  dryRun: Job | null
  /** The action being sent right now, if any. */
  pending: OrderState | null
  network: NetworkId
  onChange: (change: Partial<Order>) => void
  onDryRun: () => void
  onStart: () => void
  onViewJobs: () => void
}

export function OrderBuilder({
  order,
  amountTao,
  balanceTao,
  maxTao,
  sliceCount,
  alphaPrice,
  status,
  dryRun,
  pending,
  network,
  onChange,
  onDryRun,
  onStart,
  onViewJobs,
}: Props) {
  const { loading, wallet, dryRunReason, needsUnlock, setWalletOpen } = useTaoRoute()
  const staking = order.side === 'stake'
  // Until the balance has been read there is nothing to compare against, and nothing to send.
  const known = !loading && Boolean(wallet.balancesKnown)
  const dryRunOnly = dryRunReason !== ''
  // Where only a dry run is possible nothing is spent, so any amount can be tried.
  const overBalance = dryRunOnly ? '' : balanceError(amountTao, balanceTao, maxTao, order.side)
  const amountError = known ? overBalance || sliceError(sliceCount) : ''
  const ready = known && amountTao > 0 && !amountError
  const limitPrice = alphaPrice * (1 + ((staking ? 1 : -1) * order.priceLimitPct) / 100)
  const verb = staking ? 'Stake' : 'Unstake'
  const action = ready ? `${verb} ${roundDown(amountTao).toLocaleString('en-US', { maximumFractionDigits: 4 })} TAO` : verb
  // The sandbox is already play money, so a rehearsal there would only be a second button.
  const canDryRun = wallet.mode === 'local'

  return (
    <Card className="overflow-visible lg:sticky lg:top-20">
      <div className="flex flex-col gap-4 p-4 sm:gap-5 sm:p-5">
        <Segmented
          label="Order side"
          fill
          value={order.side}
          onChange={(side) => onChange({ side })}
          options={[
            { value: 'stake', label: 'Stake' },
            { value: 'unstake', label: 'Unstake' },
          ]}
        />

        <Field label="Subnet" htmlFor="twap-subnet">
          <SubnetPicker
            id="twap-subnet"
            value={order.netuid}
            staked={staking ? undefined : wallet.stakedByNetuid}
            onChange={(netuid) => onChange({ netuid, validator: null })}
          />
        </Field>

        {staking && (
          <Field label="Validator" htmlFor="twap-validator">
            <ValidatorPicker
              id="twap-validator"
              netuid={order.netuid}
              network={network}
              value={order.validator}
              onChange={(validator) => onChange({ validator })}
            />
          </Field>
        )}

        <Field
          label="Amount"
          htmlFor="twap-amount"
          aside={
            <span className="font-mono">
              {known ? `${formatBalance(balanceTao)} ${staking ? 'free' : 'staked'}` : 'Reading balance'}
            </span>
          }
        >
          <Input
            id="twap-amount"
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            placeholder="0.00"
            suffix={<TaoUnit />}
            value={order.amount}
            aria-invalid={Boolean(amountError)}
            aria-describedby={amountError ? 'twap-amount-error' : undefined}
            onChange={(event) => onChange({ amount: event.target.value })}
            className="h-12 font-mono text-lg [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          />
          <div className="grid grid-cols-4 gap-1.5">
            {[25, 50, 75, 100].map((share) => (
              <Button
                key={share}
                size="sm"
                disabled={maxTao === 0}
                className="px-0 font-mono text-xs"
                onClick={() => onChange({ amount: String(roundDown((maxTao * share) / 100)) })}
              >
                {share === 100 ? 'Max' : `${share}%`}
              </Button>
            ))}
          </div>
          {amountError && (
            <p id="twap-amount-error" role="alert" className="text-pretty text-[13px] leading-5 text-negative">
              {amountError}
            </p>
          )}
        </Field>

        <Field
          label="Slippage cap per slice"
          htmlFor="twap-slippage"
          aside={<span className="font-mono text-sm text-ink">{order.maxSlippagePct.toFixed(1)}%</span>}
        >
          <Range
            id="twap-slippage"
            min={0.2}
            max={2}
            step={0.1}
            value={order.maxSlippagePct}
            aria-valuetext={`${order.maxSlippagePct.toFixed(1)}%`}
            onChange={(event) => onChange({ maxSlippagePct: Number(event.target.value) })}
          />
        </Field>

        <Field label="Time between slices" htmlFor="twap-interval">
          <Select
            id="twap-interval"
            value={order.intervalBlocks}
            onChange={(event) => onChange({ intervalBlocks: Number(event.target.value) })}
          >
            {twapIntervals.map((blocks) => (
              <option key={blocks} value={blocks}>
                Every {blocks} blocks (about {formatMinutes(blocksToMinutes(blocks))})
              </option>
            ))}
          </Select>
        </Field>

        <Toggle
          label="Pause if slippage rises"
          description={`Stops before any slice that would pass ${order.maxSlippagePct.toFixed(1)}%.`}
          checked={order.autoPause}
          onChange={(autoPause) => onChange({ autoPause })}
        />

        <Toggle
          label="Price limit"
          description={`Slices wait while the price is too ${staking ? 'high' : 'low'}.`}
          info={
            <>
              <span className="block text-ink">
                Each slice you {staking ? 'stake pushes the price up' : 'unstake pushes the price down'}. With a limit,
                Lexeme waits when the next slice would pass it.
              </span>
              <span className="block">
                It continues if other people’s trades bring the price back. That may not happen, so a large order can
                stay partly unfilled.
              </span>
            </>
          }
          checked={order.priceLimit}
          onChange={(priceLimit) => onChange({ priceLimit })}
        />

        {order.priceLimit && (
          <>
            <Field
              label={staking ? 'Highest price' : 'Lowest price'}
              htmlFor="twap-price-limit"
              aside={
                <span className="font-mono">
                  {staking ? '+' : '-'}
                  {order.priceLimitPct}% <span className="ml-1.5 text-sm text-ink">{formatPrice(limitPrice)} TAO</span>
                </span>
              }
            >
              <Range
                id="twap-price-limit"
                min={1}
                max={10}
                step={1}
                value={order.priceLimitPct}
                aria-valuetext={`${order.priceLimitPct}% ${staking ? 'above' : 'below'} the price now`}
                onChange={(event) => onChange({ priceLimitPct: Number(event.target.value) })}
              />
            </Field>

            <Field label="Time limit" htmlFor="twap-time-limit">
              <Select
                id="twap-time-limit"
                value={order.expireBlocks}
                onChange={(event) => onChange({ expireBlocks: Number(event.target.value) })}
              >
                {twapTimeLimits.map((blocks) => (
                  <option key={blocks} value={blocks}>
                    {formatDuration(blocks)}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="When time runs out" htmlFor="twap-on-expiry">
              <Select
                id="twap-on-expiry"
                value={order.onExpiry}
                onChange={(event) => onChange({ onExpiry: event.target.value as OnExpiry })}
              >
                <option value="stop">{staking ? 'Keep the rest in my wallet' : 'Keep the rest staked'}</option>
                <option value="send">Send the rest anyway</option>
              </Select>
            </Field>
          </>
        )}
      </div>

      <div className="border-t border-line p-4 sm:p-5">
        <div className={canDryRun ? 'grid grid-cols-2 gap-2' : 'grid'}>
          {canDryRun && (
            <Button className="h-10 px-2 text-[13px] sm:text-sm" busy={pending === 'dry-run' && 'Checking'} disabled={!ready || pending !== null} onClick={onDryRun}>
              Dry run
            </Button>
          )}
          <Button
            variant="primary"
            className="h-10 px-2 text-[13px] sm:text-sm"
            busy={pending === 'started' && 'Starting'}
            disabled={!needsUnlock && (!ready || dryRunOnly || status === 'started' || pending !== null)}
            onClick={needsUnlock ? () => setWalletOpen(true) : onStart}
          >
            {needsUnlock ? 'Unlock wallet' : status === 'started' ? 'Order started' : action}
          </Button>
        </div>
        <div role="status" className="mt-3 text-[13px] leading-5 text-muted empty:mt-0">
          {status === 'started' ? (
            <>
              <span className="text-ink">Order started with {sliceCount} {sliceCount === 1 ? 'slice' : 'slices'}.</span>{' '}
              <TextButton onClick={onViewJobs}>
                View it in Jobs <ArrowRight className="size-3.5" aria-hidden="true" />
              </TextButton>
            </>
          ) : status === 'dry-run' ? (
            <>
              <DryRunResult job={dryRun} />{' '}
              {dryRun && <TextButton onClick={onViewJobs}>See it in Jobs</TextButton>}
            </>
          ) : needsUnlock ? (
            'Unlock your wallet to place orders. You only do this once each time Lexeme starts.'
          ) : dryRunOnly ? (
            `${dryRunReason} Try any amount, nothing is sent.`
          ) : canDryRun ? (
            'A dry run works out every slice at live prices, and checks your key and balance. Nothing is sent.'
          ) : null}
        </div>
      </div>
    </Card>
  )
}

function TextButton(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 whitespace-nowrap text-ink underline decoration-line-strong underline-offset-4 transition-[text-decoration-color] duration-150 ease-out hover:decoration-ink"
      {...props}
    />
  )
}
