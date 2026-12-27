import React from 'react'

import { useTaoRoute } from '../../../context/TaoRouteContext'
import { cn } from '../../../lib/cn'
import type { Navigate } from '../../../types/routes'
import { JobTitle, SliceMarks, statuses, statusLabel } from '../../jobs-logs/components/JobSummary'

import { PreviewEmpty } from './PreviewEmpty'

export function JobsPreview({ onNavigate }: { onNavigate?: Navigate }) {
  const { jobs } = useTaoRoute()
  if (jobs.length === 0) {
    return (
      <PreviewEmpty action="Start a TWAP" onClick={() => onNavigate?.('/app/twap')}>
        No jobs yet. Every order you run or simulate is recorded here, slice by slice.
      </PreviewEmpty>
    )
  }
  return (
    <ul className="divide-y divide-line">
      {jobs.slice(0, 5).map((job) => (
        <li key={job.id}>
          <button
            type="button"
            onClick={() => onNavigate?.('/app/jobs')}
            className="grid w-full items-center gap-x-8 gap-y-3 px-4 py-4 text-left transition-[background-color] duration-150 ease-out -outline-offset-2 hover:bg-raised sm:grid-cols-[minmax(0,1fr)_240px] sm:px-5"
          >
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-medium text-ink">
                <JobTitle job={job} />
              </span>
              <span className="mt-1 flex gap-4 text-[13px] text-muted">
                <span className={cn(statuses[job.status].text)}>{statusLabel(job)}</span>
                <span className="tabular-nums">{job.label}</span>
              </span>
            </span>
            <span className="block">
              <SliceMarks job={job} />
              <span className="mt-2 block text-[13px] tabular-nums text-muted">
                {job.log.length} of {job.totalSlices} slices
              </span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
