import React, { useEffect, useRef, useState } from 'react'
import { animate, useInView, useReducedMotion, type AnimationPlaybackControls } from 'framer-motion'

import { CostSentence } from '../../../components/trade/CostSentence'
import { PushChart } from '../../../components/trade/PushChart'
import { Range } from '../../../components/ui/Range'
import { exampleTrade, twapDefaults } from '../../../data/mockData'
import { formatNumber } from '../../../lib/format'
import { quoteTrade } from '../../../lib/trade'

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
          <Range
            id="landing-order-size"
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
            className="mt-2"
          />
        </div>

        <CostSentence quote={quote} amountTao={amount} />
      </div>

      <div ref={chart} className="mt-8 lg:mt-6">
        {/* Fixed axes, so a bigger order visibly means a taller spike but only more slices. */}
        <PushChart
          liquidityTao={POOL_TAO}
          amountTao={amount}
          sliceTao={quote.sliceTao}
          slices={quote.slices}
          intervalBlocks={twapDefaults.intervalBlocks}
          topPct={19}
          lastBlock={196}
          className="h-[260px] sm:h-[340px] lg:h-[380px]"
        />
      </div>

      <p className="mt-5 max-w-[68ch] text-pretty text-[13px] leading-relaxed text-faint">
        Example pool holding {formatNumber(POOL_TAO)} TAO, with a {exampleTrade.maxSlippagePct}% slippage cap and{' '}
        {twapDefaults.intervalBlocks} blocks between slices. Assumes the pool recovers between slices, as Lexeme’s quotes do.
      </p>
    </div>
  )
}

/** Depth behind exampleTrade's numbers. */
const POOL_TAO = 1146
const MIN_TAO = 5
const MAX_TAO = 100
const START_TAO = 75
