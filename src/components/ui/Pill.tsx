import React from 'react'
import { Lock } from 'lucide-react'

import { cn } from '../../lib/cn'
import { hasSaving } from '../../lib/trade'

type Props = {
  /** positive: savings, live. negative: losses, failures. neutral: everything else. */
  tone?: 'positive' | 'negative' | 'neutral'
  /** Leading status dot, for live states. */
  dot?: boolean
  className?: string
  children: React.ReactNode
}

export function Pill({ tone = 'neutral', dot, className, children }: Props) {
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 font-mono text-xs font-medium',
        tones[tone],
        className
      )}
    >
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  )
}

/** Green "Save 3.7%". Takes the savedPct of a quote. */
export function SavePill({ pct, className }: { pct: number; className?: string }) {
  return (
    <Pill tone={hasSaving(pct) ? 'positive' : 'neutral'} className={className}>
      Save {pct.toFixed(1)}%
    </Pill>
  )
}

/** Marks a subnet that is not open for staking. */
export function LockedPill() {
  return (
    <Pill>
      <Lock className="size-3" aria-hidden="true" />
      Staking locked
    </Pill>
  )
}

const tones = {
  positive: 'bg-positive-soft text-positive',
  negative: 'bg-negative-soft text-negative',
  neutral: 'bg-control text-muted',
}
