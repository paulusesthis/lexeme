import React from 'react'

import { Pill } from '../../../components/ui/Pill'
import { Table, Td, Th, Tr } from '../../../components/ui/Table'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { cn } from '../../../lib/cn'
import { networks, type Job, type JobStatus } from '../../../data/mockData'
import type { Navigate } from '../../../types/routes'

import { RowLink } from './RowLink'

export function JobsPreview({ onNavigate }: { onNavigate?: Navigate }) {
  const { jobs } = useTaoRoute()
  const open = () => onNavigate?.('/app/jobs')

  if (jobs.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-5 py-14 text-center">
        <p className="text-sm text-muted">No execution jobs recorded yet.</p>
        <RowLink label="Open TWAP router" onClick={() => onNavigate?.('/app/twap')}>
          Start a TWAP
        </RowLink>
      </div>
    )
  }

  return (
    <Table>
      <thead>
        <tr>
          <Th>Job</Th>
          <Th>Type</Th>
          <Th className="hidden md:table-cell">Subnets</Th>
          <Th className="hidden lg:table-cell">Network</Th>
          <Th className="text-right sm:w-[26%] sm:text-left">Slices</Th>
          <Th numeric className="hidden md:table-cell">
            Avg Slippage
          </Th>
          <Th className="hidden sm:table-cell">
            <span className="sr-only">Action</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {jobs.slice(0, 5).map((job) => (
          <Tr key={job.id} onClick={open}>
            <Td className="h-15">
              <span className="block font-mono text-[13px] font-medium">{job.label}</span>
              <span className={cn('text-xs', job.status === 'running' ? 'text-positive' : 'text-muted')}>
                {statusLabels[job.status]}
              </span>
            </Td>
            <Td>
              <Pill className="text-ink">{job.type}</Pill>
            </Td>
            <Td className="hidden font-mono text-[13px] md:table-cell">
              {job.netuids.map((netuid) => `SN${netuid}`).join(' · ')}
            </Td>
            <Td className="hidden text-muted lg:table-cell">{networks[job.network].name}</Td>
            <Td>
              <div className="flex items-center justify-end gap-3">
                <span className="hidden h-1.5 flex-1 gap-0.5 sm:flex" aria-hidden="true">
                  {Array.from({ length: Math.min(job.totalSlices, 20) }, (_, i) => {
                    const segCount = Math.min(job.totalSlices, 20)
                    const filledSegs = Math.round((job.log.length / Math.max(1, job.totalSlices)) * segCount)
                    return (
                      <span
                        key={i}
                        className={cn(
                          'min-w-0 flex-1 rounded-[1px]',
                          i >= filledSegs ? 'bg-control-hover' : job.status === 'running' ? 'bg-positive' : 'bg-muted'
                        )}
                      />
                    )
                  })}
                </span>
                <span className="w-14 text-right font-mono text-[13px]">
                  {job.log.length} / {job.totalSlices}
                </span>
              </div>
            </Td>
            <Td numeric className="hidden md:table-cell">
              -{averageSlippage(job).toFixed(2)}%
            </Td>
            <Td className="hidden text-right sm:table-cell">
              <RowLink label={job.label} onClick={open}>
                View log
              </RowLink>
            </Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  )
}

/** Weighted by slice size, as the Jobs page does it. */
function averageSlippage(job: Job) {
  const filled = job.log.reduce((sum, slice) => sum + slice.amountTao, 0)
  return filled ? job.log.reduce((sum, slice) => sum + slice.slippagePct * slice.amountTao, 0) / filled : 0
}

const statusLabels: Record<JobStatus, string> = {
  running: 'Running',
  paused: 'Paused',
  completed: 'Completed',
  'dry-run': 'Dry-Run',
  aborted: 'Aborted',
}
