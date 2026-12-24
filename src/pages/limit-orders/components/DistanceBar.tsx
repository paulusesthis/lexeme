import React from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'

import { useTaoRoute } from '../../../context/TaoRouteContext'
import { cn } from '../../../lib/cn'
import type { Watcher } from '../../../data/mockData'

import { percentToTarget, watcherKinds } from './watcherKinds'

/** Fills as the price nears its trigger. Full is triggered, empty is 25% or more away. */
export function DistanceBar({ watcher }: { watcher: Watcher }) {
  const { getSubnet } = useTaoRoute()
  const { direction, tone } = watcherKinds[watcher.kind]
  const pct = Math.abs(percentToTarget(getSubnet(watcher.netuid).alphaPrice, watcher.targetPrice))
  const closeness = Math.max(0, 1 - pct / FAR_PCT)
  const paused = watcher.status === 'paused'
  const Arrow = direction === 'up' ? ArrowUp : ArrowDown

  return (
    <div className="flex w-full min-w-0 flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className={cn('flex items-center gap-1 font-mono text-[13px]', paused ? 'text-muted' : textTones[tone])}>
          <Arrow className="size-3.5" aria-hidden="true" />
          {pct.toFixed(1)}%
        </span>
        <span className="text-muted">{paused ? 'Paused' : direction === 'up' ? 'to rise' : 'to fall'}</span>
      </div>
      <div
        role="progressbar"
        aria-label={`${pct.toFixed(1)}% ${direction === 'up' ? 'rise' : 'fall'} to trigger`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(closeness * 100)}
        className="flex h-2 items-stretch gap-1"
      >
        <div className="my-0.5 flex-1 overflow-hidden rounded-full bg-control-hover">
          <div
            className={cn('h-full rounded-full', paused ? 'bg-faint' : barTones[tone])}
            style={{ width: `${closeness * 100}%` }}
          />
        </div>
        {/* The trigger itself, at the end of the track. */}
        <span className={cn('w-0.5', paused ? 'bg-faint' : barTones[tone])} />
      </div>
    </div>
  )
}

const FAR_PCT = 25

const textTones = { neutral: 'text-ink', positive: 'text-positive', negative: 'text-negative' }
const barTones = { neutral: 'bg-ink', positive: 'bg-positive', negative: 'bg-negative' }
