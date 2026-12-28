import React from 'react'
import { ArrowRight } from 'lucide-react'

import { DryRunResult } from '../../../components/trade/DryRunResult'
import { Button } from '../../../components/ui/Button'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import type { Job } from '../../../data/mockData'
import type { PlanState } from './basket'

type Props = {
  stepCount: number
  total: number
  hasStake: boolean
  status: PlanState
  /** What the last dry run came back with. */
  dryRun: Job | null
  /** The action being sent right now, if any. */
  pending: PlanState | null
  onDryRun: () => void
  onExecute: () => void
  onViewJobs: () => void
}

/** Bottom of the target panel: run the plan, or say what is stopping it. */
export function PlanActions({ stepCount, total, hasStake, status, dryRun, pending, ...on }: Props) {
  const ready = hasStake && total === 100 && stepCount > 0
  const { wallet, dryRunReason, needsUnlock, setWalletOpen } = useTaoRoute()
  const dryRunOnly = dryRunReason !== ''
  // The sandbox is already play money, so a rehearsal there would only be a second button.
  const canDryRun = wallet.mode === 'local'

  return (
    <div className="border-t border-line p-4 sm:p-5">
      <div className={canDryRun ? 'grid grid-cols-2 gap-2' : 'grid'}>
        {canDryRun && (
          <Button
            className="h-10 px-2"
            busy={pending === 'dry-run' && 'Checking'}
            disabled={!ready || status === 'queued' || pending !== null}
            onClick={on.onDryRun}
          >
            Dry run
          </Button>
        )}
        <Button
          variant="primary"
          className="h-10 px-2"
          busy={pending === 'queued' && 'Starting'}
          disabled={!needsUnlock && (!ready || dryRunOnly || status === 'queued' || pending !== null)}
          onClick={needsUnlock ? () => setWalletOpen(true) : on.onExecute}
        >
          {needsUnlock ? 'Unlock wallet' : status === 'queued' ? 'Rebalance started' : 'Rebalance'}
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
            <DryRunResult job={dryRun} />{' '}
            <TextButton onClick={on.onViewJobs}>See it in Jobs</TextButton>
          </>
        ) : needsUnlock ? (
          'Unlock your wallet to place orders. You only do this once each time Lexeme starts.'
        ) : dryRunOnly ? (
          dryRunReason
        ) : canDryRun ? (
          'A dry run works out every slice at live prices, and checks your key and stake. Nothing is sent.'
        ) : (
          'You are in the sandbox, so this uses play money at live prices.'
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
