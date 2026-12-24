import React from 'react'

import { cn } from '../../../lib/cn'
import type { JobStatus } from '../../../data/mockData'

/** Sleek continuous rounded progress bar with tabular slice count & percentage. */
export function SliceProgress({ done, total, status }: { done: number; total: number; status: JobStatus }) {
  const verb = status === 'dry-run' ? 'simulated' : 'filled'
  const pct = Math.min(100, Math.round((done / Math.max(1, total)) * 100))

  const barClass =
    status === 'running'
      ? 'bg-gradient-to-r from-[#3b82f6] to-[#93c5fd]'
      : status === 'completed'
        ? 'bg-positive'
        : status === 'paused'
          ? 'bg-amber-400/90'
          : status === 'aborted'
            ? 'bg-negative/80'
            : 'bg-white/35'

  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="whitespace-nowrap text-muted">
          <span className="font-mono font-medium text-ink">
            {done} / {total}
          </span>{' '}
          {verb}
        </span>
        <span className="font-mono text-[11px] font-medium text-muted">{pct}%</span>
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]" aria-hidden="true">
        <div
          className={cn('h-full rounded-full transition-[width] duration-300 ease-out', barClass)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
