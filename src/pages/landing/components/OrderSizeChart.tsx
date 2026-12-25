import React, { useEffect, useRef, useState } from 'react'
import { animate, useInView, useReducedMotion, type AnimationPlaybackControls } from 'framer-motion'

import { blockSeconds, exampleTrade, twapDefaults } from '../../../data/mockData'
import { formatNumber } from '../../../lib/format'
import { CARRY, quoteTrade } from '../../../lib/trade'

/** The landing page's claim, made testable: drag the order size and compare what each way does to the price. */
export function OrderSizeChart() {
  const [amount, setAmount] = useState(START_TAO)
  const chart = useRef<HTMLDivElement>(null)
  const intro = useRef<AnimationPlaybackControls | null>(null)
  const touched = useRef(false)
  const inView = useInView(chart, { once: true, amount: 0.5 })
  const reducedMotion = useReducedMotion()

  // Drag the slider once by itself on arrival, to show what it does. Any input takes over.
  useEffect(() => {
    if (!inView || reducedMotion || touched.current) return
    intro.current = animate(MIN_TAO, START_TAO, {
      duration: 1.4,
      ease: [0.3, 0, 0.1, 1],
      onUpdate: (value) => setAmount(Math.round(value)),
    })
    return () => intro.current?.stop()
  }, [inView, reducedMotion])

  const quote = quoteTrade(POOL_TAO, amount, { maxSlippagePct: exampleTrade.maxSlippagePct })
  const sliced = quote.slices > 1
  const atOnceCost = formatNumber((amount * quote.instantPct) / 100, 2)
  const slicedCost = formatNumber((amount * quote.twapPct) / 100, 2)
  const peak = priceMovePct(amount)
  const slicePeak = priceMovePct(quote.sliceTao)

  return (
    <div>
      <div className="grid gap-x-12 gap-y-7 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-end">
        <div>
          <div className="flex items-baseline justify-between gap-4">
            <label htmlFor="landing-order-size" className="text-sm text-muted">
              Order size
            </label>
            <span className="font-mono text-sm font-medium text-ink">{amount} TAO</span>
          </div>
          <input
            id="landing-order-size"
            type="range"
            min={MIN_TAO}
            max={MAX_TAO}
            value={amount}
            aria-valuetext={
              sliced
                ? `${amount} TAO: ${atOnceCost} TAO lost at once, ${slicedCost} TAO in ${quote.slices} slices`
                : `${amount} TAO: ${atOnceCost} TAO lost, no slicing needed`
            }
            onChange={(event) => {
              touched.current = true
              intro.current?.stop()
              setAmount(Number(event.target.value))
            }}
            className="lx-range mt-2 block w-full"
            style={{ '--fill': `${((amount - MIN_TAO) / (MAX_TAO - MIN_TAO)) * 100}%` } as React.CSSProperties}
          />
        </div>

        <p className="min-h-[4.2em] text-pretty text-[19px] leading-[1.4] tracking-[-0.015em] text-muted sm:min-h-[2.8em] sm:text-[22px]">
          {sliced ? (
            <>
              Sent at once, this order loses <Figure>{atOnceCost} TAO</Figure> to slippage. In {quote.slices} slices, it
              loses <Figure className="text-[#93c5fd]">{slicedCost} TAO</Figure>.
            </>
          ) : (
            <>
              This order is small enough to send at once. It loses <Figure>{atOnceCost} TAO</Figure> to slippage.
            </>
          )}
        </p>
      </div>

      <div
        ref={chart}
        role="img"
        aria-label={`Pool price over time. Sent at once, ${amount} TAO moves the price ${peak.toFixed(1)}%. ${sliced ? `Each of ${quote.slices} slices moves it ${slicePeak.toFixed(1)}%.` : ''}`}
        className="relative mt-8 h-[260px] border-b border-white/25 sm:h-[340px] lg:mt-6 lg:h-[380px]"
      >
        {[5, 10, 15].map((pct) => (
          <div
            key={pct}
            className="absolute inset-x-0 border-t border-white/[0.06]"
            style={{ bottom: `${up(pct)}%` }}
          >
            <span className="absolute right-0 top-1.5 font-mono text-[11px] leading-none text-faint">+{pct}%</span>
          </div>
        ))}

        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" fill="none">
          <path
            d={spikes([peak])}
            className="fill-white/[0.07] stroke-white/70"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
          {sliced && (
            <path
              d={spikes(Array.from({ length: quote.slices }, () => slicePeak))}
              className="fill-[#60a5fa]/30 stroke-[#60a5fa]"
              strokeWidth="1.5"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        <span
          className="absolute whitespace-nowrap pl-3 text-[13px] leading-none text-ink"
          style={{ left: `${across(0)}%`, bottom: `max(${up(peak)}% - 10px, 24px)` }}
        >
          At once, the price jumps {peak.toFixed(1)}%
        </span>
        {quote.slices > 4 && (
          <span
            className="absolute whitespace-nowrap text-[13px] leading-none text-[#93c5fd]"
            style={{ left: `${across(INTERVAL * 1.2)}%`, bottom: `calc(${up(slicePeak)}% + 9px)` }}
          >
            {quote.slices} slices, {slicePeak.toFixed(1)}% each
          </span>
        )}
      </div>

      <div className="relative mt-2.5 h-4 font-mono text-[11px] text-faint" aria-hidden="true">
        {[0, 60, 120, 180].map((block) => (
          <span
            key={block}
            className={block ? 'absolute -translate-x-1/2 whitespace-nowrap' : 'absolute whitespace-nowrap'}
            style={{ left: `${across(block)}%` }}
          >
            {block ? `${(block * blockSeconds) / 60} min` : 'Start'}
          </span>
        ))}
      </div>

      <p className="mt-5 max-w-[68ch] text-pretty text-[13px] leading-relaxed text-faint">
        Example pool holding {formatNumber(POOL_TAO)} TAO, with a {exampleTrade.maxSlippagePct}% slippage cap and{' '}
        {INTERVAL} blocks between slices. Assumes the pool recovers between slices, as Lexeme’s quotes do.
      </p>
    </div>
  )
}

function Figure({ children, className = 'text-ink' }: { children: React.ReactNode; className?: string }) {
  return <span className={`whitespace-nowrap font-medium tabular-nums ${className}`}>{children}</span>
}

/** Depth behind exampleTrade's numbers. */
const POOL_TAO = 1146
const MIN_TAO = 5
const MAX_TAO = 100
const START_TAO = 75
const INTERVAL = twapDefaults.intervalBlocks

/** Both axes are fixed, so a bigger order visibly means a taller spike but only more slices. */
const FIRST_BLOCK = -1
const LAST_BLOCK = 196
const TOP_PCT = 19

const across = (block: number) => ((block - FIRST_BLOCK) / (LAST_BLOCK - FIRST_BLOCK)) * 100
const up = (pct: number) => (pct / TOP_PCT) * 100

/** How far a stake pushes a constant-product pool's price, in percent. */
const priceMovePct = (tao: number) => ((1 + tao / POOL_TAO) ** 2 - 1) * 100

/** Each push fades so that only CARRY of it is left one interval later, matching quoteTrade. */
const fade = (blocks: number) => CARRY ** (blocks / INTERVAL)

/** One rise and fade per push, an interval apart. */
function spikes(peaks: number[]) {
  const points: string[] = [`${across(0)} 100`]
  peaks.forEach((peak, i) => {
    for (let step = 0; step <= 20; step++) {
      const blocks = (step / 20) * INTERVAL
      points.push(`${across(i * INTERVAL + blocks).toFixed(3)} ${(100 - up(peak * fade(blocks))).toFixed(3)}`)
    }
  })
  return `M${points.join('L')}`
}
