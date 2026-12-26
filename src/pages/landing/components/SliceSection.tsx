import React, { useRef } from 'react'
import { motion, useInView, useReducedMotion } from 'framer-motion'

import { exampleTrade } from '../../../data/mockData'
import { formatNumber } from '../../../lib/format'
import { priceMovePct, quoteTrade } from '../../../lib/trade'

/** One example order: what it costs, and how it goes out, over the price it walks up. */
export function SliceSection() {
  const chart = useRef<HTMLDivElement>(null)
  const inView = useInView(chart, { once: true, amount: 0.6 })
  const reducedMotion = useReducedMotion()

  return (
    <section className="border-t border-white/[0.06] px-4 py-20 sm:px-6 sm:py-28 lg:py-32">
      <div className="mx-auto max-w-[1200px]">
        <h2 className="text-balance text-[26px] font-semibold leading-[1.1] sm:leading-[1.06] tracking-[-0.035em] text-ink sm:text-5xl lg:text-[60px]">
          Know the cost before you stake.
        </h2>

        <div className="mt-9 overflow-hidden rounded-xl border border-line sm:mt-12">
          <div className="grid gap-x-10 gap-y-8 px-5 pt-5 sm:px-7 sm:pt-7 md:grid-cols-2">
            <Fact title={`Staking ${STAKE_TAO} TAO`} value={`${formatNumber(quote.costTao, 2)} TAO lost`}>
              Your own order moves the price {formatNumber(priceMovePct(POOL_TAO, STAKE_TAO), 1)}%.
            </Fact>
            <Fact title={`Sent in ${quote.slices} slices`} value={`${exampleTrade.maxSlippagePct}% cap on each`}>
              The order pauses before any slice that would pass it.
            </Fact>
          </div>

          <div ref={chart} className="mt-8 h-36 pb-7 sm:mt-10 sm:h-64 sm:pb-10" aria-hidden="true">
            {/* Drawn from left to right, the way the price moves. */}
            <motion.div
              className="h-full"
              initial={false}
              animate={{ clipPath: inView || reducedMotion ? 'inset(-2px 0% -2px 0)' : 'inset(-2px 100% -2px 0)' }}
              transition={{ duration: reducedMotion ? 0 : 1.6, ease: [0.4, 0, 0.2, 1] }}
            >
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="size-full overflow-visible" fill="none">
                <path
                  d={PRICE_PATH}
                  className="stroke-accent"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            </motion.div>
          </div>
        </div>

        <p className="mt-5 text-pretty text-[13px] leading-relaxed text-faint">
          Example pool holding {formatNumber(POOL_TAO)} TAO, if nobody else trades while the order runs.
        </p>
      </div>
    </section>
  )
}

function Fact({ title, value, children }: { title: string; value: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-[15px] font-medium text-muted">{title}</h3>
      <p className="mt-3 text-2xl font-semibold leading-none tracking-[-0.035em] tabular-nums text-ink sm:text-[44px]">
        {value}
      </p>
      <p className="mt-3 text-pretty text-sm text-muted">{children}</p>
    </div>
  )
}

const STAKE_TAO = 75
const POOL_TAO = 1146
const quote = quoteTrade(POOL_TAO, STAKE_TAO, { maxSlippagePct: exampleTrade.maxSlippagePct })

/** The pool price over the whole order: one step up per slice, which stays. */
const PRICE_PATH = (() => {
  const end = priceMovePct(POOL_TAO, STAKE_TAO)
  const steps = Array.from({ length: quote.slices }, (_, i) => {
    const x = ((i + 1) / (quote.slices + 1)) * 100
    const y = 100 - (priceMovePct(POOL_TAO, quote.sliceTao * (i + 1)) / end) * 100
    return `H${x.toFixed(2)}V${y.toFixed(2)}`
  })
  return `M0 100${steps.join('')}H100`
})()
