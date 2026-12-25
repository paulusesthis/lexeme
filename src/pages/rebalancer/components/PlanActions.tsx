import React from 'react'
import { ArrowRight } from 'lucide-react'

import { Button } from '../../../components/ui/Button'
import type { NetworkId } from '../../../data/mockData'
import type { PlanState } from './basket'

type Props = {
  stepCount: number
  total: number
  hasStake: boolean
  status: PlanState
  /** The action being sent right now, if any. */
  pending: PlanState | null
  network: NetworkId
  onDryRun: () => void
  onExecute: () => void
  onUseTestnet: () => void
  onViewJobs: () => void
}

/** Bottom of the target panel: run the plan, or say what is stopping it. */
export function PlanActions({ stepCount, total, hasStake, status, pending, network, ...on }: Props) {
  const ready = hasStake && total === 100 && stepCount > 0
  const dryRunOnly = network === 'finney'

  return (
    <div className="border-t border-line p-4 sm:p-5">
      <div className="grid grid-cols-2 gap-2">
        <Button
          className="h-10 px-2"
          busy={pending === 'dry-run' && 'Checking'}
          disabled={!ready || status === 'queued' || pending !== null}
          onClick={on.onDryRun}
        >
          Dry run
        </Button>
        <Button
          variant="primary"
          className="h-10 px-2"
          busy={pending === 'queued' && 'Starting'}
          disabled={!ready || dryRunOnly || status === 'queued' || pending !== null}
          onClick={on.onExecute}
        >
          {status === 'queued' ? 'Rebalance started' : 'Rebalance'}
        </Button>
      </div>
      <p role="status" className="mt-3 text-[13px] leading-5 text-muted">
        {!hasStake ? (
          'You need stake in at least one subnet before you can rebalance.'
        ) : total !== 100 ? (
          'Targets have to add up to 100% first.'
        ) : stepCount === 0 ? (
          'Your stake already matches these targets.'
        ) : status === 'queued' ? (
          <>
            <span className="text-ink">Rebalance started.</span>{' '}
            <TextButton onClick={on.onViewJobs}>
              View it in Jobs <ArrowRight className="size-3.5" aria-hidden="true" />
            </TextButton>
          </>
        ) : status === 'dry-run' ? (
          <>
            <span className="text-ink">Dry run finished.</span> Nothing was sent.{' '}
            <TextButton onClick={on.onViewJobs}>See the result in Jobs</TextButton>
          </>
        ) : dryRunOnly ? (
          <>
            Mainnet is dry run only. <TextButton onClick={on.onUseTestnet}>Switch to Testnet</TextButton>
          </>
        ) : (
          'A dry run checks every slice against live prices without sending anything.'
        )}
      </p>
    </div>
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
