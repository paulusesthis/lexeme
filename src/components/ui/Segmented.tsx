import React, { useId } from 'react'
import { motion } from 'framer-motion'

import { cn } from '../../lib/cn'

type Props<T extends string> = {
  /** What is being chosen, for screen readers. */
  label: string
  options: { value: T; label: React.ReactNode }[]
  value: T
  onChange?: (value: T) => void
  /** Stretch the options to fill the width. */
  fill?: boolean
  className?: string
}

/** One choice from a few: Stake / Unstake, job filters, network. */
export function Segmented<T extends string>({ label, options, value, onChange, fill, className }: Props<T>) {
  const id = useId()
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-line bg-card p-0.75',
        fill ? 'w-full' : 'w-fit',
        className
      )}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange?.(option.value)}
            className={cn(
              'relative z-10 inline-flex h-7 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-medium sm:px-3 sm:text-[13px]',
              '-outline-offset-2 transition-[color] duration-150 ease-out',
              fill && 'flex-1',
              active ? 'text-ink' : 'text-muted hover:text-ink'
            )}
          >
            {active && (
              <motion.span
                layoutId={`segmented-${id}`}
                transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                className="absolute inset-0 -z-10 rounded-md bg-control-hover"
                aria-hidden="true"
              />
            )}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
