import React from 'react'

import { cn } from '../../lib/cn'
import { formatTao } from '../../lib/format'
import type { TradeQuote } from '../../lib/trade'

/** The answer to "is slicing worth it?", in words. */
export function CostSentence({ quote, amountTao, className }: { quote: TradeQuote; amountTao: number; className?: string }) {
  const sliced = quote.slices > 1
  const atOnce = <Figure className={sliced ? 'text-negative' : 'text-ink'}>{formatTao((amountTao * quote.instantPct) / 100)}</Figure>
  return (
    <p
      className={cn(
        'min-h-[4.2em] text-pretty text-[19px] leading-[1.4] tracking-[-0.015em] text-muted sm:min-h-[2.8em] sm:text-[22px]',
        className
      )}
    >
      {sliced ? (
        <>
          Sent at once, this order loses {atOnce} to slippage. In {quote.slices} slices, it loses{' '}
          <Figure className="text-positive">{formatTao((amountTao * quote.twapPct) / 100)}</Figure>.
        </>
      ) : (
        <>This order is small enough to send at once. It loses {atOnce} to slippage.</>
      )}
    </p>
  )
}

function Figure({ children, className }: { children: React.ReactNode; className: string }) {
  return <span className={cn('whitespace-nowrap font-medium tabular-nums', className)}>{children}</span>
}
