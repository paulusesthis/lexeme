import React, { useState } from 'react'
import { ChevronDown } from 'lucide-react'

import { PriceChart } from '../../../components/trade/PriceChart'
import { Button } from '../../../components/ui/Button'
import { Table, Td, Th, Tr } from '../../../components/ui/Table'
import { cn } from '../../../lib/cn'
import { blocksToMinutes, formatBlock, formatMinutes, formatTao } from '../../../lib/format'
import { MAX_SLICES, priceMovePct, type TradeQuote } from '../../../lib/trade'
import { formatImpact } from './schedule'
import type { Order, Slice } from './types'

const PAGE = 20

type Props = { quote: TradeQuote; amountTao: number; liquidityTao: number; order: Order; slices: Slice[] }

/** What the order being built will cost, how it moves the price, and how long it takes. */
export function OrderOutcome({ quote, amountTao, liquidityTao, order, slices }: Props) {
  const [open, setOpen] = useState(false)
  const [limit, setLimit] = useState(PAGE)

  if (slices.length === 0) {
    return (
      <p className="max-w-[40ch] text-pretty text-[17px] leading-[1.4] tracking-[-0.015em] text-muted sm:text-[22px]">
        {quote.slices > MAX_SLICES
          ? 'This order is too large for this pool, even in slices. Lower the amount or raise the slippage cap.'
          : 'Enter an amount to see what it costs, and the slices it takes to stay under your cap.'}
      </p>
    )
  }

  const sliced = quote.slices > 1
  const lost = (
    <>
      <span className="whitespace-nowrap font-medium tabular-nums text-ink">{formatTao(quote.costTao)}</span> lost to slippage
    </>
  )
  const facts = [
    ['Slices', String(quote.slices)],
    ['Each slice', formatTao(quote.sliceTao)],
    // The first slice goes out immediately, so one interval fewer than the slice count.
    ['Takes about', sliced ? formatMinutes(blocksToMinutes((quote.slices - 1) * order.intervalBlocks)) : 'One block'],
    ['Price moves', `${order.side === 'stake' ? '+' : '-'}${priceMovePct(liquidityTao, amountTao, order.side).toFixed(1)}%`],
  ]

  return (
    <div className="min-w-0">
      {sliced ? (
        <div className="grid grid-cols-2 divide-x divide-line">
          <Slippage label="Whole order" pct={quote.costPct} className="pr-4 sm:pr-8">
            {lost}
          </Slippage>
          <Slippage label="Each slice" pct={quote.slicePct} className="pl-4 sm:pl-8">
            Under your {order.maxSlippagePct.toFixed(1)}% cap
          </Slippage>
        </div>
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
          <Slippage label="Whole order" pct={quote.costPct}>
            {lost}
          </Slippage>
          <p className="max-w-[34ch] text-pretty text-[15px] leading-relaxed text-muted">
            Already under your {order.maxSlippagePct.toFixed(1)}% cap, so it goes out in one transaction.
          </p>
        </div>
      )}

      <div className="mt-10">
        <PriceChart
          liquidityTao={liquidityTao}
          amountTao={amountTao}
          slices={quote.slices}
          intervalBlocks={order.intervalBlocks}
          side={order.side}
          className="mt-4 h-[220px] sm:h-[280px]"
        />
        <p className="mt-5 text-pretty text-[13px] leading-relaxed text-faint">
          Pool price if nobody else trades while the order runs. Other trades can make it cost more or less.
        </p>
      </div>

      <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-6 border-t border-line pt-6 sm:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[13px] text-muted">{label}</dt>
            <dd className="mt-1 text-[17px] font-medium tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-8 border-t border-line">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex h-14 w-full items-center justify-between text-[15px] font-medium text-ink"
        >
          Slice schedule
          <ChevronDown
            className={cn('size-4 text-muted transition-transform duration-200 ease-out', open && 'rotate-180')}
            aria-hidden="true"
          />
        </button>
        {open && (
          <>
            <Table flush>
              <thead>
                <tr>
                  <Th>Slice</Th>
                  <Th numeric>Amount</Th>
                  <Th numeric>Block</Th>
                  <Th numeric>Impact</Th>
                </tr>
              </thead>
              <tbody>
                {slices.slice(0, limit).map((slice) => (
                  <Tr key={slice.index}>
                    <Td className="h-11 tabular-nums text-muted">{slice.index}</Td>
                    <Td numeric className="h-11">
                      {formatTao(slice.amountTao)}
                    </Td>
                    <Td numeric className="h-11">
                      {formatBlock(slice.block)}
                    </Td>
                    <Td numeric className="h-11">
                      {formatImpact(slice.impactPct)}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            {slices.length > limit && (
              <Button variant="ghost" className="mt-2 w-full" onClick={() => setLimit(slices.length)}>
                Show all {slices.length} slices
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

/** One slippage figure, large, with what it means below. */
function Slippage({ label, pct, className, children }: { label: string; pct: number; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('min-w-0', className)}>
      <p className="text-sm text-muted">{label}</p>
      <p className="-ml-[0.05em] mt-2 text-[28px] font-semibold leading-none tracking-[-0.035em] text-ink sm:text-[60px]">
        {formatImpact(pct)}
      </p>
      <p className="mt-3 text-sm text-muted">{children}</p>
    </div>
  )
}
