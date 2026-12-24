import React, { useState } from 'react'

import { cn } from '../../../lib/cn'
import { formatBlock } from '../../../lib/format'
import type { TradeQuote } from '../../../lib/trade'
import { formatImpact } from './schedule'
import type { Slice } from './types'

type Props = { quote: TradeQuote; slices: Slice[]; maxSlippagePct: number }

/**
 * Pool price impact over the order's life. One swap drops the price and leaves
 * it to recover; each slice dips a little and recovers before the next.
 */
export function PriceImpactChart({ quote, slices, maxSlippagePct }: Props) {
  const [hovered, setHovered] = useState<number | null>(null)
  const count = quote.slices
  const depth = axisDepth(Math.max(quote.instantPct, maxSlippagePct))
  const y = (pct: number) => (pct / depth) * 100
  // One slot per slice, with half a slot of undisturbed price before the first.
  const x = (slot: number) => ((slot + 0.5) / (count + 0.5)) * 100
  const instantAt = (slot: number) => quote.instantPct * Math.exp((-1.6 * slot) / count)
  const active = slices[Math.min(hovered ?? 0, slices.length - 1)]

  const instantLine = path([
    [0, 0],
    [x(0), 0],
    ...steps(40).map((t): Point => [x(t * count), y(instantAt(t * count))]),
  ])
  const slicedLine = path([
    [0, 0],
    ...slices.flatMap((slice, i): Point[] => [
      [x(i), y(slice.impactPct * (i === 0 ? 0 : 0.015))],
      ...steps(6).map((t): Point => [x(i + t), y(slice.impactPct * Math.exp(-4.2 * t))]),
    ]),
    [100, 0],
  ])

  return (
    <figure className="m-0">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h3 className="text-sm font-medium text-ink">
          Price Impact
          {hovered !== null && active && (
            <span className="ml-2 font-mono text-xs font-normal text-muted">
              Slice {active.index} · {formatBlock(active.block)}
            </span>
          )}
        </h3>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          <Legend swatch="bg-negative" value={hovered !== null ? formatImpact(instantAt(hovered)) : undefined}>
            Instant
          </Legend>
          <Legend
            swatch="bg-positive"
            value={hovered !== null && active ? formatImpact(active.impactPct) : undefined}
          >
            Sliced
          </Legend>
          <Legend swatch="border-t border-dashed border-muted">Max {maxSlippagePct.toFixed(1)}%</Legend>
        </div>
      </figcaption>

      <div className="mt-5 flex gap-3">
        <div className="relative h-52 w-10 shrink-0 font-mono text-[11px] text-muted sm:h-60" aria-hidden="true">
          {[0, 0.5, 1].map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${t * 100}%` }}>
              {t === 0 ? '0%' : `-${Number((depth * t).toFixed(2))}%`}
            </span>
          ))}
        </div>

        <div
          className="relative h-52 min-w-0 flex-1 sm:h-60"
          onPointerMove={(event) => {
            if (!slices.length) return
            const box = event.currentTarget.getBoundingClientRect()
            const slot = Math.round(((event.clientX - box.left) / box.width) * (count + 0.5) - 0.5)
            setHovered(Math.max(0, Math.min(count - 1, slot)))
          }}
          onPointerLeave={() => setHovered(null)}
        >
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
            fill="none"
            role="img"
            aria-label={`One swap moves the price ${formatImpact(quote.instantPct)}. ${count} slices move it ${formatImpact(quote.twapPct)} each.`}
          >
            {[0, 50, 100].map((line) => (
              <path key={line} d={`M0 ${line}H100`} className="stroke-line" vectorEffect="non-scaling-stroke" />
            ))}
            {slices.length > 0 && (
              <>
                <path d={`${instantLine}L100 0Z`} className="fill-negative/8" />
                <path d={`${slicedLine}Z`} className="fill-positive/20" />
                <path
                  d={`M0 ${y(maxSlippagePct)}H100`}
                  className="stroke-muted"
                  strokeDasharray="4 4"
                  vectorEffect="non-scaling-stroke"
                />
                <path
                  d={instantLine}
                  className="stroke-negative"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
                <path
                  d={slicedLine}
                  className="stroke-positive"
                  strokeWidth={count > 40 ? 1 : 1.5}
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </>
            )}
          </svg>

          {slices.length > 0 && (
            <div
              className="pointer-events-none absolute flex -translate-x-1 -translate-y-1/2 items-center gap-2"
              style={{ left: `${x(0)}%`, top: `${y(quote.instantPct)}%` }}
              aria-hidden="true"
            >
              <span className="size-2 rounded-full bg-negative ring-3 ring-card" />
              <span className="translate-y-2.5 whitespace-nowrap font-mono text-xs text-negative">
                {formatImpact(quote.instantPct)}
              </span>
            </div>
          )}
          {hovered !== null && active && (
            <span
              className="pointer-events-none absolute inset-y-0 border-l border-dashed border-line-strong"
              style={{ left: `${x(active.index - 1)}%` }}
              aria-hidden="true"
            />
          )}
          {slices.length === 0 && (
            <p className="absolute inset-0 grid place-items-center text-sm text-muted">
              Enter an amount to compare.
            </p>
          )}
        </div>
      </div>

      {slices.length > 0 && (
        <div className="mt-3 flex justify-between pl-13 font-mono text-[11px] text-muted">
          <span>{formatBlock(slices[0].block)}</span>
          <span>{formatBlock(slices[slices.length - 1].block)}</span>
        </div>
      )}
    </figure>
  )
}

function Legend({ swatch, value, children }: { swatch: string; value?: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span className={cn('w-3', swatch.startsWith('bg') && 'h-0.5', swatch)} aria-hidden="true" />
      {children}
      {value && <span className="font-mono text-ink">{value}</span>}
    </span>
  )
}

type Point = [number, number]

/** 0 to 1 in n equal steps, both ends included. */
function steps(n: number) {
  return Array.from({ length: n + 1 }, (_, i) => i / n)
}

function path(points: Point[]) {
  return points.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(3)} ${py.toFixed(3)}`).join('')
}

/** A round axis limit with room under the deepest point for its label. */
function axisDepth(pct: number) {
  return [1, 2, 3, 5, 8, 10, 15, 20, 30, 50, 75].find((limit) => limit >= pct * 1.15) ?? 100
}
