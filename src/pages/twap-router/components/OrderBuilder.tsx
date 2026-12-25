import React from 'react'
import { ArrowRight } from 'lucide-react'

import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Field, Input, Select } from '../../../components/ui/Field'
import { Segmented } from '../../../components/ui/Segmented'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { Range } from '../../../components/ui/Range'
import { blocksToMinutes, formatMinutes, formatTao } from '../../../lib/format'
import { twapIntervals, type NetworkId } from '../../../data/mockData'
import { Toggle } from './Toggle'
import type { Order, OrderState } from './types'

type Props = {
  order: Order
  amountTao: number
  /** Free balance when staking, position size when unstaking. */
  availableTao: number
  sliceCount: number
  status: OrderState
  network: NetworkId
  onChange: (change: Partial<Order>) => void
  onDryRun: () => void
  onStart: () => void
  onUseTestnet: () => void
  onViewJobs: () => void
}

export function OrderBuilder({
  order,
  amountTao,
  availableTao,
  sliceCount,
  status,
  network,
  onChange,
  onDryRun,
  onStart,
  onUseTestnet,
  onViewJobs,
}: Props) {
  const { subnets } = useTaoRoute()
  const staking = order.side === 'stake'
  const tooMuch = amountTao > availableTao
  const ready = amountTao > 0 && !tooMuch
  const dryRunOnly = network === 'finney'

  return (
    <Card className="lg:sticky lg:top-20">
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
          <Select
            id="twap-subnet"
            value={order.netuid}
            onChange={(event) => onChange({ netuid: Number(event.target.value) })}
          >
            {subnets.map((subnet) => (
              <option key={subnet.netuid} value={subnet.netuid}>
                SN{subnet.netuid} {subnet.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label="Amount"
          htmlFor="twap-amount"
          aside={
            <span className="font-mono">
              {formatTao(availableTao)} {staking ? 'free' : 'staked'}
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
            suffix="TAO"
            value={order.amount}
            aria-invalid={tooMuch}
            aria-describedby={tooMuch ? 'twap-amount-error' : undefined}
            onChange={(event) => onChange({ amount: event.target.value })}
            className="h-12 font-mono text-lg [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          />
          <div className="grid grid-cols-4 gap-1.5">
            {[25, 50, 75, 100].map((share) => (
              <Button
                key={share}
                size="sm"
                disabled={availableTao === 0}
                className="px-0 font-mono text-xs"
                onClick={() => onChange({ amount: String(Number(((availableTao * share) / 100).toFixed(2))) })}
              >
                {share === 100 ? 'Max' : `${share}%`}
              </Button>
            ))}
          </div>
          {tooMuch && (
            <p id="twap-amount-error" role="alert" className="text-[13px] text-negative">
              {availableTao === 0
                ? staking
                  ? 'You have no free TAO available to stake.'
                  : `You have nothing staked in SN${order.netuid}.`
                : `That is more than the ${formatTao(availableTao)} you have ${staking ? 'free' : 'staked here'}.`}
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
      </div>

      <div className="border-t border-line p-4 sm:p-5">
        <div className="grid grid-cols-2 gap-2">
          <Button className="h-10 px-2 text-[13px] sm:text-sm" disabled={!ready} onClick={onDryRun}>
            Dry run
          </Button>
          <Button
            variant="primary"
            className="h-10 px-2 text-[13px] sm:text-sm"
            disabled={!ready || dryRunOnly || status === 'started'}
            onClick={onStart}
          >
            {status === 'started' ? 'TWAP started' : 'Start TWAP'}
          </Button>
        </div>
        <div role="status" className="mt-3 text-[13px] leading-5 text-muted">
          {status === 'started' ? (
            <>
              <span className="text-ink">TWAP started with {sliceCount} {sliceCount === 1 ? 'slice' : 'slices'}.</span>{' '}
              <TextButton onClick={onViewJobs}>
                View it in Jobs <ArrowRight className="size-3.5" aria-hidden="true" />
              </TextButton>
            </>
          ) : status === 'dry-run' ? (
            <>
              <span className="text-ink">Dry run passed.</span> All {sliceCount} slices stay under{' '}
              {order.maxSlippagePct.toFixed(1)}%. Nothing was signed.
            </>
          ) : dryRunOnly ? (
            <>
              Mainnet is dry run only.{' '}
              <TextButton onClick={onUseTestnet}>Switch to Testnet</TextButton>
            </>
          ) : (
            'A dry run checks every slice against live prices without sending anything.'
          )}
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
