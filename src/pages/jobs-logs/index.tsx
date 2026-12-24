import React, { useEffect, useState } from 'react'

import { AppShell } from '../../components/layout/AppShell'
import { Button } from '../../components/ui/Button'
import { Segmented } from '../../components/ui/Segmented'
import { useTaoRoute } from '../../context/TaoRouteContext'
import type { JobStatus } from '../../data/mockData'
import type { AppScreenProps } from '../../types/routes'

import { JobRow } from './components/JobRow'

type Filter = 'all' | Exclude<JobStatus, 'aborted'>

type Props = AppScreenProps & Partial<typeof args>

/** Route: /app/jobs */
export default function JobsLogs(props: Props) {
  const { network, onNetworkChange, onNavigate, filter: filterArg } = { ...args, ...props }
  const { jobs, updateJobStatus } = useTaoRoute()
  const [filter, setFilter] = useState<Filter>(filterArg as Filter)
  const [openId, setOpenId] = useState<string | null>(null)

  useEffect(() => setFilter(filterArg as Filter), [filterArg])

  const count = (value: Filter) => jobs.filter((job) => value === 'all' || job.status === value).length
  const active = count('running') + count('paused')
  const visible = jobs.filter((job) => filter === 'all' || job.status === filter)

  const setStatus = (id: string, status: JobStatus) => {
    void updateJobStatus(id, status)
  }

  return (
    <AppShell
      route="/app/jobs"
      title="Jobs & Logs"
      description={`${active} active ${active === 1 ? 'job' : 'jobs'}. Expand any job to inspect slice fills and execution logs.`}
      network={network}
      onNetworkChange={onNetworkChange}
      onNavigate={onNavigate}
      actions={
        <Segmented<Filter>
          label="Filter jobs by status"
          className="w-full sm:w-auto"
          value={filter}
          onChange={setFilter}
          options={filters.map(({ value, label }) => ({
            value,
            label: (
              <>
                {label}
                <span className="hidden font-mono text-xs text-muted sm:inline">{count(value)}</span>
              </>
            ),
          }))}
        />
      }
    >
      {visible.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {visible.map((job) => (
            <JobRow
              key={job.id}
              job={job}
              open={openId === job.id}
              onToggle={() => setOpenId((current) => (current === job.id ? null : job.id))}
              onStatusChange={(status) => setStatus(job.id, status)}
            />
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-line bg-card px-6 py-16 text-center">
          <p className="text-sm text-muted">
            No {filters.find((option) => option.value === filter)?.label.toLowerCase()} jobs right now.
          </p>
          {filter !== 'all' && (
            <Button size="sm" onClick={() => setFilter('all')}>
              Show all jobs
            </Button>
          )}
        </div>
      )}
    </AppShell>
  )
}

export const args = {
  filter: 'all',
  openJob: 'J-2048',
}

export const argTypes = {
  filter: { control: 'select', options: ['all', 'running', 'paused', 'completed', 'dry-run'] },
  openJob: {
    control: 'select',
    options: ['J-2048', 'J-2047', 'J-2045', 'J-2044', 'J-2041', 'J-2039', 'J-2036'],
  },
}

const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'running', label: 'Running' },
  { value: 'paused', label: 'Paused' },
  { value: 'completed', label: 'Completed' },
  { value: 'dry-run', label: 'Dry-Run' },
]
