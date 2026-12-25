import React from 'react'

import { MoveTrack } from '../../../components/trade/MoveTrack'
import { SubnetName } from '../../../components/ui/SubnetName'
import { cn } from '../../../lib/cn'
import { formatTao } from '../../../lib/format'
import type { DriftRow, PlanStep } from './basket'

type Props = { rows: DriftRow[]; steps: PlanStep[]; className?: string }

/** One row per subnet: its weight now, its target, and the trade that closes the gap. */
export function ChangeList({ rows, steps, className }: Props) {
  const largest = Math.max(0, ...rows.flatMap((row) => [row.currentPct, row.targetPct]))
  const scale = Math.max(10, Math.ceil((largest * 1.08) / 10) * 10)

  return (
    <ul className="divide-y divide-line">
      {rows.map((row) => {
        const step = steps.find(({ netuid }) => netuid === row.netuid)
        return (
          <li
            key={row.netuid}
            className={cn(
              'grid grid-cols-2 items-center gap-x-8 gap-y-4 py-5 md:grid-cols-[172px_minmax(0,1fr)_116px_152px]',
              className
            )}
          >
            <SubnetName logo netuid={row.netuid} className="min-w-0 text-[15px]" />
            <div className="max-md:order-3 max-md:col-span-2">
              <MoveTrack
                from={(row.currentPct / scale) * 100}
                to={((row.hasStake && !step ? row.currentPct : row.targetPct) / scale) * 100}
                muted={!step}
              />
            </div>
            <p className="text-right text-sm tabular-nums text-muted">
              {row.hasStake && (step ? <>{row.currentPct.toFixed(1)}% to </> : <>{row.currentPct.toFixed(1)}%</>)}
              {(step || !row.hasStake) && <span className="text-ink">{row.targetPct}%</span>}
            </p>
            <p className="text-sm tabular-nums max-md:order-4 max-md:col-span-2 md:text-right">
              {step ? (
                <>
                  <span className="text-ink">
                    {step.action} {formatTao(step.amountTao)}
                  </span>
                  <span className="block text-[13px] text-muted max-md:ml-2 max-md:inline">
                    in {step.slices} {step.slices === 1 ? 'slice' : 'slices'}
                  </span>
                </>
              ) : (
                <span className="text-muted">{row.hasStake ? 'No change' : 'Nothing staked'}</span>
              )}
            </p>
          </li>
        )
      })}
    </ul>
  )
}
