import React, { useEffect, useState } from 'react'

import { AppShell } from '../../components/layout/AppShell'
import { Button } from '../../components/ui/Button'
import { LoadingState } from '../../components/ui/LogoLoader'
import { EmptyState } from '../../components/ui/Section'
import { Segmented } from '../../components/ui/Segmented'
import { useTaoRoute } from '../../context/TaoRouteContext'
import type { JobStatus } from '../../data/mockData'
import type { AppScreenProps } from '../../types/routes'

import { JobRow } from './components/JobRow'

type Filter = 'all' | JobStatus

type Props = AppScreenProps & Partial<typeof args>

/** Route: /app/jobs */
export default function JobsLogs(props: Props) {
  const { network, onNetworkChange, onNavigate, filter: filterArg } = { ...args, ...props }
  const { loading, jobs, updateJobStatus, needsUnlock, setWalletOpen } = useTaoRoute()
  const [filter, setFilter] = useState<Filter>(filterArg as Filter)
  const [openId, setOpenId] = useState<string | null>(null)

  useEffect(() => setFilter(filterArg as Filter), [filterArg])

  const count = (value: Filter) => jobs.filter((job) => value === 'all' || job.status === value).length
  const active = count('running') + count('paused')
  const visible = jobs.filter((job) => filter === 'all' || job.status === filter)

  const label = filters.find((option) => option.value === filter)?.label ?? ''

  const setStatus = (id: string, status: JobStatus) => {
    // Resuming with a locked wallet would only pause it again.
    if (needsUnlock && status === 'running') return setWalletOpen(true)
    void updateJobStatus(id, status)
  }

  return (
    <AppShell
      route="/app/jobs"
      title="Jobs"
      description={active > 0 ? `${active} active. Open a job to see each slice it has sent.` : 'Everything Lexeme has traded or simulated for this wallet. Open a job to see its slices.'}
      network={network}
      onNetworkChange={onNetworkChange}
      onNavigate={onNavigate}
      actions={
        <Segmented<Filter>
          label="Filter jobs by status"
          className="w-full sm:w-auto"
          value={filter}
          onChange={setFilter}
          options={filters.filter(({ value }) => !hiddenWhenEmpty.includes(value) || filter === value || count(value) > 0).map(({ value, label }) => ({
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
        <ul className="divide-y divide-line border-y border-line">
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
      ) : loading && jobs.length === 0 ? (
        <LoadingState>Loading your jobs</LoadingState>
      ) : (
        <EmptyState
          title={filter === 'all' ? 'No jobs yet' : `No ${label.toLowerCase()} jobs`}
          action={
            filter === 'all' ? (
              <Button variant="primary" onClick={() => onNavigate?.('/app/twap')}>
                Start a TWAP
              </Button>
            ) : (
              <Button onClick={() => setFilter('all')}>Show all jobs</Button>
            )
          }
        >
          {filter === 'all'
            ? 'Every order you run or simulate is recorded here, slice by slice.'
            : 'Jobs move between these lists as their status changes.'}
        </EmptyState>
      )}
    </AppShell>
  )
}

export const args = {
  filter: 'all',
}

export const argTypes = {
  filter: { control: 'select', options: ['all', 'running', 'paused', 'completed', 'expired', 'aborted', 'dry-run'] },
}

/** Outcomes many wallets never have, so their tab shows up with the first one. */
const hiddenWhenEmpty: Filter[] = ['expired', 'dry-run']

const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'running', label: 'Running' },
  { value: 'paused', label: 'Paused' },
  { value: 'completed', label: 'Completed' },
  { value: 'expired', label: 'Time ran out' },
  { value: 'aborted', label: 'Aborted' },
  { value: 'dry-run', label: 'Dry run' },
]
