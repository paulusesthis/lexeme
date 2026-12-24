import React from 'react'
import { ArrowRight } from 'lucide-react'

import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { Pill } from '../../../components/ui/Pill'
import { SubnetName } from '../../../components/ui/SubnetName'
import { Table, Td, Th, Tr } from '../../../components/ui/Table'
import { formatNumber, formatTao } from '../../../lib/format'
import type { NetworkId } from '../../../data/mockData'
import { DEFAULT_REBALANCE_SLIPPAGE_PCT, type PlanState, type PlanStep } from './basket'

type Props = {
  steps: PlanStep[]
  total: number
  hasStake: boolean
  status: PlanState
  network: NetworkId
  onDryRun: () => void
  onExecute: () => void
  onUseTestnet: () => void
  onViewJobs: () => void
  className?: string
}

export function RebalancePlan({ steps, total, hasStake, status, network, className, ...on }: Props) {
  const ready = hasStake && total === 100 && steps.length > 0
  const dryRunOnly = network === 'finney'
  const cost = steps.reduce((sum, step) => sum + step.costTao, 0)
  const saved = steps.reduce((sum, step) => sum + step.savedTao, 0)

  return (
    <Card className={className}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold">Rebalance Plan</h2>
          <p role="status" className="mt-1 text-[13px] leading-5 text-muted">
            {!hasStake ? (
              'Stake TAO into at least one subnet to build a rebalance plan.'
            ) : total !== 100 ? (
              <span className="text-negative">Targets add up to {total}%. Bring them to 100% to run this plan.</span>
            ) : steps.length === 0 ? (
              'Your holdings already match these targets.'
            ) : status === 'queued' ? (
              <>
                <span className="text-positive">
                  {steps.length} {steps.length === 1 ? 'step' : 'steps'} queued.
                </span>{' '}
                <TextButton onClick={on.onViewJobs}>
                  View in Jobs & Logs <ArrowRight className="size-3.5" aria-hidden="true" />
                </TextButton>
              </>
            ) : status === 'dry-run' ? (
              <>
                <span className="text-positive">Dry-run passed.</span> Every slice stays under{' '}
                {DEFAULT_REBALANCE_SLIPPAGE_PCT}%. Nothing was signed.
              </>
            ) : dryRunOnly ? (
              <>
                Finney Mainnet is dry-run only. <TextButton onClick={on.onUseTestnet}>Switch to Testnet</TextButton>
              </>
            ) : (
              'Unstakes run first to free the TAO for the stakes.'
            )}
          </p>
        </div>
        <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto">
          <Button className="w-full sm:w-auto sm:px-4" disabled={!ready || status === 'queued'} onClick={on.onDryRun}>
            Dry-Run Rebalance
          </Button>
          <Button
            variant="primary"
            className="w-full sm:w-auto sm:px-4"
            disabled={!ready || dryRunOnly || status === 'queued'}
            onClick={on.onExecute}
          >
            {status === 'queued' ? 'Rebalance Queued' : 'Execute Rebalance'}
          </Button>
        </div>
      </div>

      {steps.length > 0 && (
        <>
          <Table className="min-w-[680px]">
            <thead>
              <tr>
                <Th>Step</Th>
                <Th>Action</Th>
                <Th>Subnet</Th>
                <Th numeric>Amount</Th>
                <Th numeric>TWAP Slices</Th>
                <Th numeric>Est. Slippage</Th>
                <Th numeric>Status</Th>
              </tr>
            </thead>
            <tbody>
              {steps.map((step, i) => (
                <Tr key={step.netuid}>
                  <Td className="font-mono text-[13px] text-muted">{i + 1}</Td>
                  <Td>{step.action}</Td>
                  <Td>
                    <SubnetName netuid={step.netuid} />
                  </Td>
                  <Td numeric>{formatTao(step.amountTao)}</Td>
                  <Td numeric>
                    {step.slices} <span className="text-muted">× {formatNumber(step.amountTao / step.slices, 2)}</span>
                  </Td>
                  <Td numeric>-{step.slippagePct.toFixed(2)}%</Td>
                  <Td numeric>
                    <Pill tone={status === 'dry-run' ? 'positive' : 'neutral'}>{statusLabels[status]}</Pill>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line px-4 py-3 text-[13px] text-muted sm:px-5">
            <span>
              Est. slippage cost <span className="font-mono text-ink">{formatTao(cost)}</span>
            </span>
            <span className="flex items-center gap-2">
              Saved vs instant
              <Pill tone="positive">+{formatTao(saved)}</Pill>
            </span>
          </div>
        </>
      )}
    </Card>
  )
}

const statusLabels: Record<PlanState, string> = {
  draft: 'Planned',
  'dry-run': 'Verified',
  queued: 'Queued',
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
