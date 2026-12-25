import React from 'react'

import { cn } from '../../lib/cn'
import { blocksToMinutes, formatMinutes } from '../../lib/format'
import { CARRY, MAX_SLICES, priceMovePct } from '../../lib/trade'

type Props = {
  liquidityTao: number
  amountTao: number
  sliceTao: number
  slices: number
  intervalBlocks: number
  side?: 'stake' | 'unstake'
  /** Fix the axes to compare order sizes on one scale. Otherwise they fit the order. */
  topPct?: number
  lastBlock?: number
  className?: string
}

/** How an order pushes the pool price: one tall spike sent at once (red), or many small ones in slices (green). */
export function PushChart({ liquidityTao, amountTao, sliceTao, intervalBlocks, side = 'stake', ...props }: Props) {
  // Never draw more than an order can have, whatever is typed.
  const slices = Math.min(props.slices, MAX_SLICES)
  const peak = priceMovePct(liquidityTao, amountTao, side)
  const slicePeak = priceMovePct(liquidityTao, sliceTao, side)
  const sliced = slices > 1
  const top = props.topPct ?? Math.max(peak * 1.14, 0.1)
  const last = props.lastBlock ?? Math.max(slices, 3) * intervalBlocks * 1.05
  const first = -last / 196

  const across = (block: number) => ((block - first) / (last - first)) * 100
  const up = (pct: number) => (pct / top) * 100

  /** One rise and fade per push. Only CARRY of a push is left one interval later, matching quoteTrade. */
  const spikes = (count: number, height: number) => {
    const detail = count > 60 ? 4 : 20
    const points = [`${across(0)} 100`]
    for (let i = 0; i < count; i++) {
      for (let step = 0; step <= detail; step++) {
        const pct = height * CARRY ** (step / detail)
        points.push(`${across((i + step / detail) * intervalBlocks).toFixed(3)} ${(100 - up(pct)).toFixed(3)}`)
      }
    }
    return `M${points.join('L')}`
  }

  const moves = side === 'stake' ? 'jumps' : 'drops'
  const minutes = blocksToMinutes(last)

  return (
    <div>
      <div
        role="img"
        aria-label={`Pool price over time. Sent at once, ${amountTao} TAO moves the price ${peak.toFixed(1)}%. ${sliced ? `Each of ${slices} slices moves it ${slicePeak.toFixed(1)}%.` : ''}`}
        className={cn('relative border-b border-white/25', props.className)}
      >
        {ticks(top, [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 5000]).map((pct) => (
          <div key={pct} className="absolute inset-x-0 border-t border-white/[0.06]" style={{ bottom: `${up(pct)}%` }}>
            <span className="absolute right-0 top-1.5 text-[11px] tabular-nums leading-none text-faint">
              {side === 'stake' ? '+' : '-'}
              {pct}%
            </span>
          </div>
        ))}

        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" fill="none">
          <path
            d={spikes(1, peak)}
            className={sliced ? 'fill-negative/10 stroke-negative' : 'fill-white/[0.07] stroke-white/70'}
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
          {sliced && (
            <path
              d={spikes(slices, slicePeak)}
              className="fill-positive/30 stroke-positive"
              strokeWidth={slices > 60 ? 1 : 1.5}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        <span
          className={cn(
            'absolute whitespace-nowrap pl-3 text-[13px] leading-none',
            sliced ? 'text-negative' : 'text-ink'
          )}
          style={{ left: `${across(0)}%`, bottom: `max(${up(peak)}% - 10px, 24px)` }}
        >
          At once, the price {moves} {pctLabel(peak)}
        </span>
        {slices > 4 && (
          <span
            className="absolute whitespace-nowrap text-[13px] leading-none text-positive"
            style={{ left: `max(${across(intervalBlocks * 1.2)}%, 14px)`, bottom: `calc(${up(slicePeak)}% + 9px)` }}
          >
            {slices} slices, {pctLabel(slicePeak)} each
          </span>
        )}
      </div>

      <div className="relative mt-2.5 h-4 text-[11px] tabular-nums text-faint" aria-hidden="true">
        <span className="absolute" style={{ left: `${across(0)}%` }}>
          Start
        </span>
        {ticks(minutes, [1, 2, 5, 10, 15, 30, 60, 120, 240, 480, 720, 1440, 2880, 10080])
          .filter((minute) => minute / minutes < 0.94 && minute / minutes > 0.12)
          .map((minute) => (
            <span
              key={minute}
              className="absolute -translate-x-1/2 whitespace-nowrap"
              style={{ left: `${across((minute / minutes) * last)}%` }}
            >
              {formatMinutes(minute)}
            </span>
          ))}
      </div>
    </div>
  )
}

const pctLabel = (pct: number) => (pct < 0.05 ? 'under 0.1%' : `${pct.toFixed(1)}%`)

/** Up to four round values below `limit`. */
function ticks(limit: number, steps: number[]) {
  const step = steps.find((size) => limit / size <= 4.5) ?? steps[steps.length - 1]
  return Array.from({ length: Math.min(6, Math.floor(limit / step)) }, (_, i) => Number(((i + 1) * step).toFixed(2))).filter(
    (value) => value < limit
  )
}
