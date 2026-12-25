import React, { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronRight } from 'lucide-react'

import { Button } from '../../../components/ui/Button'
import { SubnetName } from '../../../components/ui/SubnetName'
import { cn } from '../../../lib/cn'
import { formatTao } from '../../../lib/format'
import { networks, type Job, type JobStatus } from '../../../data/mockData'

import { AbortConfirm } from './AbortConfirm'
import { SliceLog } from './SliceLog'
import { SliceProgress } from './SliceProgress'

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
  const average = filled ? job.log.reduce((sum, slice) => sum + slice.slippagePct * slice.amountTao, 0) / filled : 0
  const status = statuses[job.status]

  const closeConfirm = () => {
    setConfirming(false)
    document.getElementById(`${job.id}-abort`)?.focus()
  }

  return (
    <li
      className={cn(
        'overflow-hidden rounded-2xl border bg-card transition-[border-color,background-color] duration-200 ease-out',
        open ? 'border-line-strong bg-raised/70' : 'border-line hover:border-line-strong/80 hover:bg-raised/40'
      )}
    >
      <div className="relative grid grid-cols-1 items-center gap-3 px-4 py-4 sm:px-5 lg:grid-cols-[210px_minmax(0,1.2fr)_minmax(190px,1fr)_104px_156px] lg:gap-x-5">
        {/* 1. Chevron + Job ID + Type + Status badge */}
        <div className="flex items-center gap-3">
          <button
            id={`${job.id}-toggle`}
            type="button"
            aria-expanded={open}
            aria-controls={`${job.id}-log`}
            aria-label={`Toggle execution log for ${job.label}`}
            onClick={onToggle}
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-lg border transition-colors after:absolute after:inset-0',
              open
                ? 'border-line-strong bg-control text-ink'
                : 'border-white/[0.06] bg-white/[0.03] text-muted hover:text-ink'
            )}
          >
            <ChevronRight
              className={cn('size-4 transition-transform duration-200 ease-out', open && 'rotate-90')}
              aria-hidden="true"
            />
          </button>

          <div className="flex min-w-0 flex-1 items-center justify-between gap-2 lg:block">
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-semibold text-ink">{job.label}</span>
              <span className="rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-[11px] font-medium text-white/80">
                {job.type}
              </span>
            </div>
            <span
              className={cn(
                'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium lg:mt-1.5',
                status.pill
              )}
            >
              <span className={cn('size-1.5 rounded-full', status.dot)} aria-hidden="true" />
              {status.label}
            </span>
          </div>
        </div>

        {/* 2. Target Subnet(s) + Network + Action/Amount */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {job.netuids.length === 1 ? (
              <SubnetName netuid={job.netuids[0]} />
            ) : (
              <span className="truncate font-mono text-[13px] font-medium text-ink">
                {job.netuids.map((netuid) => `SN${netuid}`).join(' · ')}
              </span>
            )}
            <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 text-[11px] font-medium text-muted">
              {networks[job.network].name.split(' ')[0]}
            </span>
          </div>
          <p className="mt-1 truncate text-xs text-muted">
            {job.action}{' '}
            <span className="font-mono font-medium text-white/80">{formatTao(job.amountTao)}</span>
            <span className="mx-1.5 text-line-strong">·</span>
            <span>cap -{job.maxSlippagePct.toFixed(1)}%</span>
          </p>
        </div>

        {/* 3. Rounded Progress Bar */}
        <SliceProgress done={job.log.length} total={job.totalSlices} status={job.status} />

        {/* 4. Avg Slippage */}
        <div className="flex items-center justify-between lg:block lg:text-right">
          <span className="text-[11px] font-medium text-muted">Avg slippage</span>
          <span className="block font-mono text-sm font-semibold text-ink lg:mt-0.5">-{average.toFixed(2)}%</span>
        </div>

        {/* 5. Consistent Right Action Column */}
        <div className={cn('relative z-10 flex items-center justify-end gap-2', !active && 'hidden lg:flex')}>
          {active ? (
            <>
              <Button
                size="sm"
                className="rounded-lg max-lg:flex-1"
                aria-label={`${job.status === 'running' ? 'Pause' : 'Resume'} ${job.label}`}
                onClick={() => onStatusChange(job.status === 'running' ? 'paused' : 'running')}
              >
                {job.status === 'running' ? 'Pause' : 'Resume'}
              </Button>
              <Button
                id={`${job.id}-abort`}
                size="sm"
                variant="danger"
                className="rounded-lg max-lg:flex-1"
                aria-label={`Abort ${job.label}`}
                aria-expanded={confirming}
                onClick={() => setConfirming(true)}
              >
                Abort
              </Button>
            </>
          ) : (
            <span className="hidden rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-1 text-xs font-medium text-muted lg:inline-flex">
              {open ? 'Hide log' : 'View log'}
            </span>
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

const statuses: Record<JobStatus, { label: string; pill: string; dot: string }> = {
  running: {
    label: 'Running',
    pill: 'border-[#60a5fa]/30 bg-[#60a5fa]/10 text-[#93c5fd]',
    dot: 'bg-[#60a5fa] animate-pulse',
  },
  paused: {
    label: 'Paused',
    pill: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
    dot: 'bg-amber-400',
  },
  completed: {
    label: 'Completed',
    pill: 'border-positive/25 bg-positive/10 text-positive',
    dot: 'bg-positive',
  },
  'dry-run': {
    label: 'Dry-Run',
    pill: 'border-white/[0.09] bg-white/[0.04] text-muted',
    dot: 'bg-white/40',
  },
  aborted: {
    label: 'Aborted',
    pill: 'border-negative/30 bg-negative/10 text-negative',
    dot: 'bg-negative',
  },
}
