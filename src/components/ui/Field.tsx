import React from 'react'
import { ChevronDown } from 'lucide-react'

import { cn } from '../../lib/cn'

/** Label above a control. `aside` sits at the right of the label. */
export function Field({
  label,
  htmlFor,
  aside,
  className,
  children,
}: {
  label: string
  htmlFor?: string
  aside?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-2', className)}>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <label htmlFor={htmlFor} className="text-muted">
          {label}
        </label>
        {aside && <span className="text-muted">{aside}</span>}
      </div>
      {children}
    </div>
  )
}

/** Text or number input. `suffix` is a unit such as "%" or <TaoUnit />. Add font-mono for numbers. */
export function Input({
  suffix,
  className,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { suffix?: React.ReactNode }) {
  return (
    <div className="relative min-w-0">
      <input className={cn(control, Boolean(suffix) && (typeof suffix === 'string' ? 'pr-14' : 'pr-18'), className)} {...rest} />
      {suffix && (
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-xs text-muted">
          {suffix}
        </span>
      )}
    </div>
  )
}

export function Select({ className, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative min-w-0">
      <select className={cn(control, 'appearance-none truncate pr-9', className)} {...rest} />
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted"
        aria-hidden="true"
      />
    </div>
  )
}

const control =
  'h-10 w-full min-w-0 rounded-lg border border-line bg-raised px-3 text-sm text-ink placeholder:text-faint transition-[border-color] duration-150 ease-out hover:border-line-strong focus:border-line-strong'
