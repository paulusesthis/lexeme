import React from 'react'

import { useTaoRoute } from '../../../context/TaoRouteContext'
import { cn } from '../../../lib/cn'
import { formatTao, subnetLabel } from '../../../lib/format'
import type { Job, JobStatus } from '../../../data/mockData'

export const statuses: Record<JobStatus, { label: string; text: string; fill: string }> = {
  running: { label: 'Running', text: 'text-accent-soft', fill: 'bg-accent' },
  paused: { label: 'Paused', text: 'text-amber-300', fill: 'bg-amber-400' },
  completed: { label: 'Completed', text: 'text-positive', fill: 'bg-positive' },
  'dry-run': { label: 'Dry run', text: 'text-muted', fill: 'bg-white/30' },
  aborted: { label: 'Aborted', text: 'text-negative', fill: 'bg-negative' },
  expired: { label: 'Time ran out', text: 'text-ink', fill: 'bg-white/60' },
}

/** A job's status in words. A running job can also be waiting for its price. */
export const statusLabel = (job: Job) => (job.waitingForPrice ? 'Waiting for price' : statuses[job.status].label)

/** "Stake 12.00 TAO into SN64 Chutes" */
export function JobTitle({ job }: { job: Job }) {
  const { getSubnet } = useTaoRoute()
  const [first] = job.netuids
  const amount = <span className="tabular-nums">{formatTao(job.amountTao)}</span>
  if (job.type === 'Rebalance') {
    return (
      <>
        Rebalance {amount} across {job.netuids.length} subnets
      </>
    )
  }
  if (job.type === 'Validator') {
    return (
      <>
        Move {amount} on {subnetLabel(getSubnet(first))} to {job.validatorName || 'another validator'}
      </>
    )
  }
  // Older watcher jobs carry the watcher's name as their action, such as "Take profit (TWAP)".
  const staking = /^(stake|limit stake)/i.test(job.action)
  return (
    <>
      {staking ? 'Stake' : 'Unstake'} {amount} {staking ? 'into' : 'from'} {subnetLabel(getSubnet(first))}
    </>
  )
}

/** One mark per slice, filled as slices land. Long jobs use a plain bar. */
export function SliceMarks({ job, className }: { job: Job; className?: string }) {
  const done = job.log.length
  const { fill } = statuses[job.status]
  // Slices an aborted job never sent stay faintly red, so it stands out even if none filled.
  const empty = job.status === 'aborted' ? 'bg-negative/25' : 'bg-white/10'
  return (
    <div className={cn('flex h-1.5 gap-0.5', className)} aria-hidden="true">
      {job.totalSlices <= 40 ? (
        Array.from({ length: job.totalSlices }, (_, i) => (
          <span key={i} className={cn('min-w-0 flex-1', i < done ? fill : empty, i + 1 === job.inFlight && 'animate-pulse bg-white/45')} />
        ))
      ) : (
        <span className={cn('relative flex-1', empty)}>
          <span
            className={cn('absolute inset-y-0 left-0 transition-[width] duration-300 ease-out', fill)}
            style={{ width: `${(done / job.totalSlices) * 100}%` }}
          />
        </span>
      )}
    </div>
  )
}

/** "-2.07%", or "+0.30%" when other trades moved the price in the order's favour. */
export function formatCost(pct: number) {
  return Math.abs(pct) < 0.005 ? '0.00%' : `${pct > 0 ? '-' : '+'}${Math.abs(pct).toFixed(2)}%`
}

/** Average slippage weighted by slice size, or null before anything has filled. */
export function averageSlippage(job: Job) {
  const filled = job.log.reduce((sum, slice) => sum + slice.amountTao, 0)
  return filled ? job.log.reduce((sum, slice) => sum + slice.slippagePct * slice.amountTao, 0) / filled : null
}
