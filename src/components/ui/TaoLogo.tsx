import React from 'react'

import { cn } from '../../lib/cn'

/**
 * The official TAO symbol, unchanged, from the Bittensor media assets (docs.learnbittensor.org/resources/media-assets).
 * Their rules: one flat black, white or grey, with clear space around it. As tall as the capitals beside it.
 */
export function TaoLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 34.44 36.91" fill="currentColor" className={cn('h-[0.76em] w-auto shrink-0', className)} aria-hidden="true">
      <path d="M20.88,28.32V13.19c0-3.78-3.12-6.86-6.9-6.86V30.51c0,4.81,4.08,6.4,6.6,6.4,2.09,0,3.27-.36,4.69-1.36-3.98-.42-4.39-2.82-4.39-7.23Z" />
      <path d="M6.29,0C2.82,0,0,2.87,0,6.34H28.15c3.47,0,6.29-2.87,6.29-6.34H6.29Z" />
    </svg>
  )
}

/** The unit at the end of an amount box. */
export function TaoUnit() {
  return (
    <span className="inline-flex items-center gap-1.5">
      <TaoLogo className="h-[0.9em] text-ink" />
      TAO
    </span>
  )
}
