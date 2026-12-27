import React, { useId } from 'react'

import { InfoTip } from '../../../components/ui/InfoTip'
import { cn } from '../../../lib/cn'

type Props = {
  label: string
  description: string
  /** A longer explanation, behind an info icon beside the label. */
  info?: React.ReactNode
  checked: boolean
  onChange: (checked: boolean) => void
}

export function Toggle({ label, description, info, checked, onChange }: Props) {
  const id = useId()
  return (
    <div className="relative flex w-full items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          {/* Stretched over the whole row, so all of it can be clicked. */}
          <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-describedby={id}
            onClick={() => onChange(!checked)}
            className="text-left text-sm font-medium text-ink after:absolute after:inset-0"
          >
            {label}
          </button>
          {info && <InfoTip about={label.toLowerCase()}>{info}</InfoTip>}
        </div>
        <p id={id} className="mt-0.5 text-[13px] text-muted">
          {description}
        </p>
      </div>
      <span
        className={cn(
          'flex h-6 w-10 shrink-0 items-center rounded-full p-0.75 transition-[background-color] duration-150 ease-out',
          checked ? 'bg-ink' : 'bg-line-strong'
        )}
        aria-hidden="true"
      >
        <span
          className={cn(
            'size-4.5 rounded-full transition-[transform,background-color] duration-150 ease-out',
            checked ? 'translate-x-4 bg-canvas' : 'bg-muted'
          )}
        />
      </span>
    </div>
  )
}
