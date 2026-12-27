import React from 'react'

import { cn } from '../../lib/cn'
import { formatTao } from '../../lib/format'
import type { TradeQuote } from '../../lib/trade'

type Props = { quote: TradeQuote; maxSlippagePct: number; className?: string }

/** What an order costs and how it is sent, in words. */
export function CostSentence({ quote, maxSlippagePct, className }: Props) {
  return (
    <p
      className={cn(
        'min-h-[4.2em] text-pretty text-[17px] leading-[1.4] tracking-[-0.015em] text-muted sm:min-h-[2.8em] sm:text-[22px]',
        className
      )}
    >
      This order loses{' '}
      <span className="whitespace-nowrap font-medium tabular-nums text-ink">{formatTao(quote.costTao)}</span> to slippage and
      the swap fee.{' '}
      {quote.slices > 1
        ? `Lexeme sends it in ${quote.slices} slices, each under ${maxSlippagePct}%.`
        : 'It is small enough to send at once.'}
    </p>
  )
}
