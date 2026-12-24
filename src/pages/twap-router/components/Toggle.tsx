import React from 'react'

import { cn } from '../../../lib/cn'

type Props = {
  label: string
  description: string
  checked: boolean
  onChange: (checked: boolean) => void
}

export function Toggle({ label, description, checked, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-md text-left"
    >
      <span className="min-w-0">
        <span className="block text-sm font-medium text-ink">{label}</span>
        <span className="mt-0.5 block text-[13px] text-muted">{description}</span>
      </span>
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
    </button>
  )
}
