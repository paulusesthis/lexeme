import React, { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronRight } from 'lucide-react'

import { Button } from '../../../components/ui/Button'
import { cn } from '../../../lib/cn'
import type { Job, JobStatus } from '../../../data/mockData'

import { AbortConfirm } from './AbortConfirm'
import { averageSlippage, formatCost, JobTitle, SliceMarks, statuses, statusLabel } from './JobSummary'
import { SliceLog } from './SliceLog'

type Props = {
  job: Job
  open: boolean
  onToggle: () => void
  onStatusChange: (status: JobStatus) => void
}

export function JobRow({ job, open, onToggle, onStatusChange }: Props) {
  const [confirming, setConfirming] = useState(false)
  const active = job.status === 'running' || job.status === 'paused'
  const filled = job.log.reduce((sum, slice) => sum + slice.amountTao, 0)
  // The whole order against the price it started from. A rebalance has no single starting price, so it shows its slices.
  const total = job.costPct ?? null
  const pct = total ?? averageSlippage(job)
  const cost = pct === null ? '—' : formatCost(pct)
  const measure =
    total !== null || pct === null ? (active ? 'cost so far' : 'total cost') : job.totalSlices > 1 ? 'slippage per slice' : 'slippage'

  const closeConfirm = () => {
    setConfirming(false)
    document.getElementById(`${job.id}-abort`)?.focus()
  }

  return (
    <li>
      <div className="group relative grid grid-cols-1 items-center gap-x-8 gap-y-4 py-5 md:grid-cols-[minmax(0,1fr)_280px] lg:grid-cols-[minmax(0,1fr)_220px_112px_168px]">
        <div className="flex min-w-0 items-start gap-3">
          <button
            id={`${job.id}-toggle`}
            type="button"
            aria-expanded={open}
            aria-controls={`${job.id}-log`}
            aria-label={`${open ? 'Hide' : 'Show'} the slices of ${job.label}`}
            onClick={onToggle}
            className="-ml-1 mt-px grid size-6 shrink-0 place-items-center text-faint transition-colors after:absolute after:inset-0 group-hover:text-ink"
          >
            <ChevronRight
              className={cn('size-4 transition-transform duration-200 ease-out', open && 'rotate-90')}
              aria-hidden="true"
            />
          </button>
          <div className="min-w-0">
            <p className="text-pretty text-[15px] font-medium leading-snug text-ink">
              <JobTitle job={job} />
            </p>
            <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] text-muted">
              <span className={statuses[job.status].text}>{statusLabel(job)}</span>
              <span className="tabular-nums">{job.label}</span>
              {job.createdAt && <span className="tabular-nums">{formatWhen(job.createdAt)}</span>}
            </p>
          </div>
        </div>

        <div>
          <SliceMarks job={job} />
          <p className="mt-2.5 text-[13px] tabular-nums text-muted">
            {job.type === 'Validator' ? (
              job.inFlight ? 'Being sent now' : job.log.length === 0 ? 'Not moved yet' : job.status === 'dry-run' ? 'Simulated' : 'Moved'
            ) : (
              <>
                {job.log.length} of {job.totalSlices} {job.totalSlices === 1 ? 'slice' : 'slices'}{' '}
                {job.status === 'dry-run' ? 'simulated' : 'filled'}
                {Boolean(job.inFlight) && ', 1 being sent'}
              </>
            )}
            {pct !== null && <span className="lg:hidden">, {cost} {measure}</span>}
          </p>
        </div>

        <p className="text-right text-sm tabular-nums text-ink max-lg:hidden">
          {cost}
          <span className="mt-0.5 block text-[13px] text-muted">{measure}</span>
        </p>

        <div className={cn('relative z-10 flex justify-end gap-1', !active && 'max-lg:hidden')}>
          {active && (
            <>
              {!(job.status === 'paused' && job.shortOfStake) && (
                <Button
                  size="sm"
                  className="max-lg:flex-1"
                  aria-label={`${job.status === 'running' ? 'Pause' : 'Resume'} ${job.label}`}
                  onClick={() => onStatusChange(job.status === 'running' ? 'paused' : 'running')}
                >
                  {job.status === 'running' ? 'Pause' : 'Resume'}
                </Button>
              )}
              <Button
                id={`${job.id}-abort`}
                size="sm"
                variant="danger"
                className="max-lg:flex-1"
                aria-label={`Abort ${job.label}`}
                aria-expanded={confirming}
                onClick={() => setConfirming(true)}
              >
                Abort
              </Button>
            </>
          )}
        </div>
      </div>

      {confirming && active && (
        <AbortConfirm
          job={job}
          remainingTao={job.amountTao - filled}
          onCancel={closeConfirm}
          onConfirm={() => {
            setConfirming(false)
            onStatusChange('aborted')
            document.getElementById(`${job.id}-toggle`)?.focus()
          }}
        />
      )}

      <div id={`${job.id}-log`}>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              key="log"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
            >
              <SliceLog job={job} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </li>
  )
}

/** "Dec 25, 14:47" */
function formatWhen(iso: string) {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
}
