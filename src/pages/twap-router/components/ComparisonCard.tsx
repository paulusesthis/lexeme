import React from 'react'

import { Card, CardHeader } from '../../../components/ui/Card'
import { Pill } from '../../../components/ui/Pill'
import { formatSigned, formatTao } from '../../../lib/format'
import type { TradeQuote } from '../../../lib/trade'
import { PriceImpactChart } from './PriceImpactChart'
import { formatImpact } from './schedule'
import type { Slice } from './types'

type Props = {
  quote: TradeQuote
  amountTao: number
  slices: Slice[]
  maxSlippagePct: number
}

/** The page's main answer: what slicing saves, and why. */
export function ComparisonCard({ quote, amountTao, slices, maxSlippagePct }: Props) {
  return (
    <Card>
      <CardHeader title="Instant vs TWAP">
        <Pill tone={quote.savedTao >= 0.005 ? 'positive' : 'neutral'} className="h-6 px-2 text-xs sm:h-7 sm:px-2.5 sm:text-[13px]">
          {formatSigned(quote.savedTao)} TAO Saved
        </Pill>
      </CardHeader>

      <div className="grid grid-cols-2">
        <div className="min-w-0 border-r border-line p-3.5 sm:p-6">
          <p className="text-xs text-muted sm:text-[13px]">Instant, 1 swap</p>
          <p className="mt-1.5 font-mono text-[22px] font-medium leading-none tracking-tight text-negative sm:mt-2 sm:text-5xl">
            {formatImpact(quote.instantPct)}
          </p>
          <p className="mt-2.5 text-xs text-muted sm:mt-3 sm:text-[13px]">
            <span className="whitespace-nowrap font-mono text-ink">
              {formatTao((amountTao * quote.instantPct) / 100)}
            </span>{' '}
            lost to slippage
          </p>
        </div>
        <div className="min-w-0 p-3.5 sm:p-6">
          <p className="text-xs text-muted sm:text-[13px]">TWAP, {quote.slices} slices</p>
          <p className="mt-1.5 font-mono text-[22px] font-medium leading-none tracking-tight text-positive sm:mt-2 sm:text-5xl">
            {formatImpact(quote.twapPct)}
          </p>
          <p className="mt-2.5 text-xs text-muted sm:mt-3 sm:text-[13px]">
            <span className="whitespace-nowrap font-mono text-ink">
              {formatTao((amountTao * quote.twapPct) / 100)}
            </span>{' '}
            lost to slippage
          </p>
        </div>
      </div>

      <div className="border-t border-line p-4 sm:p-6">
        <PriceImpactChart quote={quote} slices={slices} maxSlippagePct={maxSlippagePct} />
      </div>
    </Card>
  )
}
