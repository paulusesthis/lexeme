import React from 'react'

import { MoveTrack } from '../../../components/trade/MoveTrack'
import { SubnetName } from '../../../components/ui/SubnetName'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { cn } from '../../../lib/cn'
import { formatPrice, formatTao } from '../../../lib/format'
import type { Watcher } from '../../../data/mockData'

import { percentToTarget, watcherKinds } from './watcherKinds'

type Props = {
  watchers: Watcher[]
  actions?: (watcher: Watcher) => React.ReactNode
  onOpen?: (watcher: Watcher) => void
  className?: string
}

/** Each watcher as a sentence, with how far the price still has to go. Nearest first. */
export function WatcherList({ watchers, actions, onOpen, className }: Props) {
  const { getSubnet } = useTaoRoute()
  const distance = (watcher: Watcher) =>
    Math.abs(percentToTarget(getSubnet(watcher.netuid).alphaPrice, watcher.targetPrice))
  // Those without a live price go last.
  const rank = (watcher: Watcher) => (Number.isFinite(distance(watcher)) ? distance(watcher) : Infinity)
  const nearestFirst = [...watchers].sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)))

  return (
    <ul className="divide-y divide-line">
      {nearestFirst.map((watcher) => {
        const { label, direction, side } = watcherKinds[watcher.kind]
        const paused = watcher.status === 'paused'
        const spot = getSubnet(watcher.netuid).alphaPrice
        // The target sits at the end the price has to reach, so distance reads the same way as the price moves.
        const gap = Math.min(100, (rank(watcher) / FAR_PCT) * 100)
        const track = direction === 'up' ? { from: 100 - gap, to: 100 } : { from: gap, to: 0 }
        return (
          <li
            key={watcher.id}
            onClick={onOpen && (() => onOpen(watcher))}
            className={cn(
              'grid gap-x-8 gap-y-5 py-6 md:grid-cols-2 md:items-center lg:grid-cols-1 xl:grid-cols-2',
              onOpen && 'cursor-pointer transition-[background-color] duration-150 ease-out hover:bg-raised',
              className
            )}
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 text-[15px]">
                <SubnetName logo netuid={watcher.netuid} />
                <span className="text-[13px] text-muted">{label}{watcher.dryRun && ', dry run'}{paused && ', paused'}</span>
              </div>
              <p className="mt-1.5 text-pretty text-sm leading-relaxed text-muted">
                {side === 'stake' ? 'Stake' : 'Unstake'}{' '}
                <span className="tabular-nums text-ink">{formatTao(watcher.amountTao)}</span> when the price{' '}
                {direction === 'up' ? 'rises' : 'falls'} to{' '}
                <span className="tabular-nums text-ink">{formatPrice(watcher.targetPrice)}</span>
              </p>
            </div>

            <div className="flex items-center gap-6 max-sm:flex-wrap">
              <div className="min-w-32 flex-1">
                <MoveTrack {...track} muted={paused || !(spot > 0)} />
                <div
                  className={cn(
                    'mt-3 flex justify-between gap-3 whitespace-nowrap text-[13px] tabular-nums',
                    direction === 'down' && 'flex-row-reverse'
                  )}
                >
                  <span className="text-muted">{spot > 0 ? `Now ${formatPrice(spot)}` : 'No live price'}</span>
                  {spot > 0 && (
                    <span className={paused ? 'text-muted' : 'text-accent-soft'}>{distance(watcher).toFixed(1)}% to go</span>
                  )}
                </div>
              </div>
              {actions && <div className="flex gap-1 max-sm:w-full">{actions(watcher)}</div>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** A target this far away, or further, fills the whole track. */
const FAR_PCT = 25
