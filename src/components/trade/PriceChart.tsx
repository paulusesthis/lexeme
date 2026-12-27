import React from 'react'

import { cn } from '../../lib/cn'
import { blocksToMinutes, formatMinutes } from '../../lib/format'
import { MAX_SLICES, priceMovePct } from '../../lib/trade'

type Props = {
  liquidityTao: number
  amountTao: number
  slices: number
  intervalBlocks: number
  /** Percent the price may move before slices wait, and how many slices go out before that. */
  limitPct?: number
  goesNow?: number
  side?: 'stake' | 'unstake'
  className?: string
}

/** The pool price while an order runs: one step per slice, up for a stake and down for an unstake. */
export function PriceChart({ liquidityTao, amountTao, intervalBlocks, side = 'stake', limitPct, ...props }: Props) {
  // Never draw more than an order can have, whatever is typed.
  const slices = Math.min(props.slices, MAX_SLICES)
  const sent = Math.min(props.goesNow ?? slices, slices)
  const waits = sent < slices
  const end = priceMovePct(liquidityTao, (amountTao * sent) / slices, side)
  const top = Math.max(Math.max(end, limitPct ?? 0) * 1.14, 0.1)
  // When slices wait, leave room after the last one to show the price staying there.
  const last = Math.max(sent, 3) * intervalBlocks * (waits ? 1.5 : 1.05)
  const first = -last / 24

  const across = (block: number) => ((block - first) / (last - first)) * 100
  // A stake climbs from the bottom edge, an unstake falls from the top one.
  const down = (pct: number) => (side === 'stake' ? 100 - (pct / top) * 100 : (pct / top) * 100)

  const steps = Array.from({ length: sent }, (_, i) => {
    const after = priceMovePct(liquidityTao, (amountTao * (i + 1)) / slices, side)
    return `H${across(i * intervalBlocks).toFixed(3)}V${down(after).toFixed(3)}`
  }).join('')
  const line = `M0 ${down(0)}${steps}H100`
  const minutes = blocksToMinutes(last)
  const sign = side === 'stake' ? '+' : '-'

  return (
    <div>
      <div
        role="img"
        aria-label={`Pool price while the order runs. It ${side === 'stake' ? 'rises' : 'falls'} ${end.toFixed(1)}% over ${sent} ${sent === 1 ? 'slice' : 'slices'}.${waits ? ` The other ${slices - sent} wait at your ${limitPct}% limit.` : ''}`}
        className={cn('relative', side === 'stake' ? 'border-b border-white/25' : 'border-t border-white/25', props.className)}
      >
        {ticks(top, [0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 5000]).filter((pct) => pct !== limitPct).map((pct) => (
          <div key={pct} className="absolute inset-x-0 border-t border-white/[0.06]" style={{ top: `${down(pct)}%` }}>
            <span
              className={cn(
                'absolute text-[11px] tabular-nums leading-none text-faint',
                // Beside the empty side of the line, so the two never cross.
                side === 'stake' ? 'left-0 bottom-1.5' : 'left-0 top-1.5'
              )}
            >
              {sign}
              {pct}%
            </span>
          </div>
        ))}

        {limitPct !== undefined && (
          <div className="absolute inset-x-0 border-t border-dashed border-white/40" style={{ top: `${down(limitPct)}%` }}>
            <span
              className={cn(
                'absolute right-0 text-[11px] tabular-nums leading-none text-ink',
                side === 'stake' ? 'bottom-1.5' : 'top-1.5'
              )}
            >
              Your limit {sign}
              {limitPct}%
            </span>
          </div>
        )}

        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" fill="none">
          <path d={`${line}V${down(0)}Z`} className="fill-accent/[0.07]" />
          <path
            d={line}
            className="stroke-accent"
            strokeWidth="1.5"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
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

/** Up to four round values below `limit`. */
function ticks(limit: number, steps: number[]) {
  const step = steps.find((size) => limit / size <= 4.5) ?? steps[steps.length - 1]
  return Array.from({ length: Math.min(6, Math.floor(limit / step)) }, (_, i) => Number(((i + 1) * step).toFixed(2))).filter(
    (value) => value < limit
  )
}
