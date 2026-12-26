import React, { useState } from 'react'
import { ChevronDown } from 'lucide-react'

import { PushChart } from '../../../components/trade/PushChart'
import { Button } from '../../../components/ui/Button'
import { Table, Td, Th, Tr } from '../../../components/ui/Table'
import { cn } from '../../../lib/cn'
import { blocksToMinutes, formatBlock, formatMinutes, formatTao } from '../../../lib/format'
import { MAX_SLICES, type TradeQuote } from '../../../lib/trade'
import { formatImpact } from './schedule'
import type { Order, Slice } from './types'

const PAGE = 20
const SAVED = 'You save'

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
          : 'Enter an amount to see what it costs to send at once, and what slicing saves.'}
      </p>
    )
  }

  const sliced = quote.slices > 1
  const facts = [
    [SAVED, formatTao(quote.savedTao)],
    ['Slices', String(quote.slices)],
    ['Each slice', formatTao(quote.sliceTao)],
    // The first slice goes out immediately, so one interval fewer than the slice count.
    ['Takes about', sliced ? formatMinutes(blocksToMinutes((quote.slices - 1) * order.intervalBlocks)) : 'One block'],
  ]

  return (
    <div className="min-w-0">
      {sliced ? (
        <div className="grid grid-cols-2 divide-x divide-line">
          <Approach label="Sent at once" pct={quote.instantPct} amountTao={amountTao} className="pr-4 text-negative sm:pr-8" />
          <Approach
            label={`In ${quote.slices} slices`}
            pct={quote.twapPct}
            amountTao={amountTao}
            className="pl-4 text-positive sm:pl-8"
          />
        </div>
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
          <Approach label="Sent at once" pct={quote.instantPct} amountTao={amountTao} className="text-ink" />
          <p className="max-w-[34ch] text-pretty text-[15px] leading-relaxed text-muted">
            Already under your {order.maxSlippagePct.toFixed(1)}% cap, so there is nothing to gain from slicing it.
          </p>
        </div>
      )}

      <div className="mt-10">
        <PushChart
          liquidityTao={liquidityTao}
          amountTao={amountTao}
          sliceTao={quote.sliceTao}
          slices={quote.slices}
          intervalBlocks={order.intervalBlocks}
          side={order.side}
          className="h-[240px] sm:h-[300px]"
        />
      </div>

      <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-6 border-t border-line pt-6 sm:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[13px] text-muted">{label}</dt>
            <dd
              className={cn(
                'mt-1 text-[17px] font-medium tabular-nums',
                label === SAVED && quote.savedTao >= 0.005 ? 'text-positive' : 'text-ink'
              )}
            >
              {value}
            </dd>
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

/** One way of sending the order: the slippage it pays, and what that comes to in TAO. */
function Approach({
  label,
  pct,
  amountTao,
  className,
}: {
  label: string
  pct: number
  amountTao: number
  className: string
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <p className="text-sm text-muted">{label}</p>
      <p className="-ml-[0.05em] mt-2 text-[28px] font-semibold leading-none tracking-[-0.035em] sm:text-[60px]">
        {formatImpact(pct)}
      </p>
      <p className="mt-3 text-sm text-muted">
        <span className="whitespace-nowrap font-medium tabular-nums text-ink">{formatTao((amountTao * pct) / 100)}</span>{' '}
        lost to slippage
      </p>
    </div>
  )
}
