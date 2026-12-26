import React, { useRef } from 'react'
import { motion, useInView, useReducedMotion } from 'framer-motion'

import { exampleTrade } from '../../../data/mockData'
import { cn } from '../../../lib/cn'
import { formatNumber } from '../../../lib/format'
import { CARRY, priceMovePct, quoteTrade } from '../../../lib/trade'

/** One stake sent two ways, side by side. The hero says what Lexeme does; this only shows why. */
export function SliceSection() {
  return (
    <section className="border-t border-white/[0.06] px-4 py-20 sm:px-6 sm:py-28 lg:py-32">
      <div className="mx-auto max-w-[1200px]">
        <h2 className="text-balance text-[26px] font-semibold leading-[1.1] sm:leading-[1.06] tracking-[-0.035em] text-ink sm:text-5xl lg:text-[60px]">
          Your own order moves the price.
        </h2>

        <div className="mt-9 grid divide-y divide-line overflow-hidden rounded-xl border border-line sm:mt-12 md:grid-cols-2 md:divide-x md:divide-y-0">
          <Way title={`${STAKE_TAO} TAO sent all at once`} lostPct={quote.instantPct} pushTao={STAKE_TAO} pushes={1} />
          <Way
            title={`${STAKE_TAO} TAO sent in ${quote.slices} slices`}
            lostPct={quote.twapPct}
            pushTao={quote.sliceTao}
            pushes={quote.slices}
            lexeme
          />
        </div>

        <p className="mt-5 text-pretty text-[13px] leading-relaxed text-faint">
          Example pool holding {formatNumber(POOL_TAO)} TAO, with a {exampleTrade.maxSlippagePct}% slippage cap. Assumes the
          price recovers between slices.
        </p>
      </div>
    </section>
  )
}

type WayProps = {
  title: string
  lostPct: number
  /** Size of each order sent, and how many. */
  pushTao: number
  pushes: number
  lexeme?: boolean
}

/** What one way of sending the stake costs, over the line it draws on the pool price. */
function Way({ title, lostPct, pushTao, pushes, lexeme }: WayProps) {
  const chart = useRef<HTMLDivElement>(null)
  const inView = useInView(chart, { once: true, amount: 0.6 })
  const reducedMotion = useReducedMotion()
  const movePct = priceMovePct(POOL_TAO, pushTao)

  return (
    <div className="pt-5 sm:pt-7">
      <div className="px-5 sm:px-7">
        <h3 className={cn('text-[15px] font-medium', lexeme ? 'text-ink' : 'text-muted')}>{title}</h3>
        <p
          className={cn(
            'mt-3 text-2xl font-semibold leading-none tracking-[-0.035em] tabular-nums sm:text-[44px]',
            lexeme ? 'text-ink' : 'text-muted'
          )}
        >
          {formatNumber((STAKE_TAO * lostPct) / 100, 2)} TAO lost
        </p>
        <p className="mt-3 text-sm text-muted">
          {pushes > 1 ? `Each slice moves the price ${formatNumber(movePct, 1)}%` : `The price jumps ${formatNumber(movePct, 1)}%`}
        </p>
      </div>

      <div ref={chart} className="mt-6 h-32 pb-7 sm:h-56 sm:pb-10" aria-hidden="true">
        {/* Drawn from left to right, the way the price moves. */}
        <motion.div
          className="h-full"
          initial={false}
          animate={{ clipPath: inView || reducedMotion ? 'inset(-2px 0% -2px 0)' : 'inset(-2px 100% -2px 0)' }}
          transition={{ duration: reducedMotion ? 0 : 1.6, ease: [0.4, 0, 0.2, 1] }}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="size-full overflow-visible" fill="none">
            <path
              d={pricePath(movePct, pushes)}
              className={lexeme ? 'stroke-accent' : 'stroke-muted'}
              strokeWidth="1.5"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </motion.div>
      </div>
    </div>
  )
}

/** The pool price over the whole order: a jump per push, fading until CARRY of it is left by the next, as quoteTrade assumes. */
function pricePath(movePct: number, pushes: number) {
  const width = (100 - LEAD * 2) / quote.slices
  const height = (movePct / TOP_PCT) * 100
  const points = [`M0 100H${LEAD}`]
  for (let push = 0; push < pushes; push++) {
    // Nothing follows the last push, so it has time to settle completely.
    const steps = push === pushes - 1 ? DETAIL * SETTLE : DETAIL
    for (let step = 0; step <= steps; step++) {
      const x = LEAD + (push + step / DETAIL) * width
      points.push(`L${x.toFixed(2)} ${(100 - height * CARRY ** (step / DETAIL)).toFixed(2)}`)
    }
  }
  return `${points.join('')}H100`
}

const STAKE_TAO = 75
/** Depth behind exampleTrade's numbers. */
const POOL_TAO = 1146
const quote = quoteTrade(POOL_TAO, STAKE_TAO, { maxSlippagePct: exampleTrade.maxSlippagePct })
/** Both lines share this height, so they can be compared. */
const TOP_PCT = priceMovePct(POOL_TAO, STAKE_TAO)
/** Flat price before the first push and after the last, in percent of the width. */
const LEAD = 5
const DETAIL = 20
/** Intervals the last push fades for. */
const SETTLE = 1.7
