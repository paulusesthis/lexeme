import React from 'react'

import { cn } from '../../lib/cn'

/** Where something is now (hollow) and where it is headed (blue), as positions from 0 to 100 on a line. */
export function MoveTrack({ from, to, muted, className }: { from: number; to: number; muted?: boolean; className?: string }) {
  const clamp = (value: number) => Math.min(100, Math.max(0, value))
  const [a, b] = [clamp(from), clamp(to)]
  return (
    <div className={cn('relative h-px bg-white/15', className)} aria-hidden="true">
      <span
        className={cn('absolute -top-px h-[3px] transition-[left,width] duration-150 ease-out', muted ? 'bg-faint' : 'bg-accent')}
        style={{ left: `${Math.min(a, b)}%`, width: `${Math.abs(b - a)}%` }}
      />
      <span
        className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/60 bg-canvas"
        style={{ left: `${a}%` }}
      />
      <span
        className={cn(
          'absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-[left] duration-150 ease-out',
          muted ? 'bg-faint' : 'bg-accent'
        )}
        style={{ left: `${b}%` }}
      />
    </div>
  )
}
