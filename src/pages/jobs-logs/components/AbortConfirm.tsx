import React from 'react'

import { Button } from '../../../components/ui/Button'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { formatTao } from '../../../lib/format'
import type { Job } from '../../../data/mockData'

type Props = { job: Job; remainingTao: number; onCancel: () => void; onConfirm: () => void }

/** Sits under the job it is about, so the row stays in view while deciding. */
export function AbortConfirm({ job, remainingTao, onCancel, onConfirm }: Props) {
  const { wallet } = useTaoRoute()
  const sending = Boolean(job.inFlight)
  const waiting = job.totalSlices - job.log.length
  const left = sending ? waiting - 1 : waiting
  const leftTao = waiting > 0 ? (remainingTao * left) / waiting : 0
  const rest = left === 1 ? 'slice' : `${left} slices`
  const text =
    job.type === 'Validator'
      ? sending
        ? 'The move is already being sent, so it may still go through.'
        : 'Your stake stays with its current validator.'
      : [
          sending && `Slice ${job.inFlight} is already being sent, so it may still go through.`,
          left > 0 && `The ${sending ? 'other' : 'remaining'} ${rest} (${formatTao(leftTao)}) will not be sent.`,
          job.log.length > 0 && `Filled slices stay ${wallet.mode === 'local' ? 'on chain' : 'in your sandbox'}.`,
          'This can’t be undone.',
        ]
          .filter(Boolean)
          .join(' ')
  return (
    <div
      role="alertdialog"
      aria-labelledby={`${job.id}-confirm-title`}
      aria-describedby={`${job.id}-confirm-text`}
      onKeyDown={(event) => event.key === 'Escape' && onCancel()}
      className="flex flex-col gap-4 mb-5 rounded-xl bg-negative-soft px-4 py-4 sm:px-5 md:flex-row md:items-center md:justify-between"
    >
      <div className="min-w-0 text-sm">
        <p id={`${job.id}-confirm-title`} className="font-medium text-ink">
          Abort {job.label}?
        </p>
        <p id={`${job.id}-confirm-text`} className="mt-1 text-ink/75">
          {text}
        </p>
      </div>
      <div className="flex gap-2">
        <Button size="sm" autoFocus className="max-md:flex-1" onClick={onCancel}>
          Keep job
        </Button>
        <Button
          size="sm"
          className="bg-negative text-canvas hover:bg-negative/85 max-md:flex-1"
          onClick={onConfirm}
        >
          Abort job
        </Button>
      </div>
    </div>
  )
}
