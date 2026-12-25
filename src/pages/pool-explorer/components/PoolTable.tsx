import React, { useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'

import { Button } from '../../../components/ui/Button'
import { SavePill } from '../../../components/ui/Pill'
import { SubnetName } from '../../../components/ui/SubnetName'
import { Table, Td, Th, Tr } from '../../../components/ui/Table'
import { cn } from '../../../lib/cn'
import { changeTone, formatChange, formatNumber, formatPct, formatPrice } from '../../../lib/format'
import { hasSaving, type TradeQuote } from '../../../lib/trade'
import type { Subnet } from '../../../data/mockData'

export type Pool = { subnet: Subnet; quote: TradeQuote }

type Props = {
  pools: Pool[]
  amountTao: number
  onTrade: (netuid: number) => void
  /** Line up with the page edge, for use outside a Card. */
  flush?: boolean
}

/** What one trade size costs in each pool, sent at once and in slices. Red only where slicing would help. */
export function PoolTable({ pools, amountTao, onTrade, flush }: Props) {
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean } | null>(null)
  const sorted = [...pools].sort((a, b) => {
    if (!sort) return bestSavingFirst(a, b)
    const [x, y] = [sortValue[sort.key](a), sortValue[sort.key](b)]
    // Unknown values stay at the bottom either way.
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
    return sort.descending ? y - x : x - y
  })

  const header = (key: SortKey, label: string, className?: string) => {
    const active = sort?.key === key
    const Arrow = sort?.descending ? ArrowDown : ArrowUp
    // Highest first, then lowest first, then back to the default order.
    const next = !active ? { key, descending: true } : sort.descending ? { key, descending: false } : null
    return (
      <Th numeric className={className} aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : 'none'}>
        <button
          type="button"
          onClick={() => setSort(next)}
          className={cn(
            'inline-flex items-center gap-1 transition-[color] duration-150 ease-out hover:text-ink',
            active && 'text-ink'
          )}
        >
          {active && <Arrow className="size-3" aria-hidden="true" />}
          {label}
        </button>
      </Th>
    )
  }

  return (
    <Table flush={flush}>
      <thead>
        <tr>
          <Th>Subnet</Th>
          {header('price', 'Alpha price', 'max-sm:hidden')}
          {header('change', '24h', 'max-lg:hidden')}
          {header('liquidity', 'Liquidity', 'max-md:hidden')}
          {header('apy', 'Net APY')}
          {header('atOnce', 'Slippage at once', flush ? 'max-sm:pr-0' : undefined)}
          {header('sliced', 'In slices', cn('max-sm:hidden', flush && 'max-md:pr-0'))}
          <Th className="max-md:hidden">
            <span className="sr-only">Action</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {sorted.map(({ subnet, quote }) => {
          const atOnce = lost(quote.instantPct, amountTao)
          const sliced = lost(quote.twapPct, amountTao)
          const atOnceTone = hasSaving(quote.savedPct) ? 'text-negative' : 'text-ink'
          return (
            <Tr key={subnet.netuid} onClick={() => onTrade(subnet.netuid)}>
              <Td className="h-14 text-[15px]">
                <span className="flex items-center gap-3 max-sm:flex-col max-sm:items-start max-sm:gap-1.5 max-sm:py-3">
                  <SubnetName netuid={subnet.netuid} />
                  <SavePill pct={quote.savedPct} />
                </span>
              </Td>
              <Td numeric className="max-sm:hidden">
                {formatPrice(subnet.alphaPrice)}
              </Td>
              <Td numeric className={cn('max-lg:hidden', changeTone(subnet.change24h))}>
                {formatChange(subnet.change24h)}
              </Td>
              <Td numeric className="max-md:hidden">
                {formatNumber(subnet.liquidityTao)}
              </Td>
              <Td numeric>{formatPct(subnet.netApy)}</Td>
              <Td numeric className={cn(flush && 'max-sm:pr-0')}>
                <span className={atOnceTone}>{formatNumber(atOnce, 2)}</span>
                <span className="block text-[13px] text-muted sm:hidden">
                  {formatNumber(sliced, 2)} in slices
                </span>
              </Td>
              <Td numeric className={cn('max-sm:hidden', flush && 'max-md:pr-0')}>
                {formatNumber(sliced, 2)}
              </Td>
              <Td className="w-24 text-right max-md:hidden">
                <Button
                  size="sm"
                  aria-label={`Trade ${subnet.name}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    onTrade(subnet.netuid)
                  }}
                >
                  Trade
                </Button>
              </Td>
            </Tr>
          )
        })}
      </tbody>
    </Table>
  )
}

/**
 * Default order: the pools where slicing saves the most, then the rest from deepest to shallowest.
 * A pool holding less than the order comes after the other savings. Its percentage is huge,
 * but nobody should put that trade there.
 */
export function bestSavingFirst(a: Pool, b: Pool) {
  const rank = ({ subnet, quote }: Pool) =>
    !hasSaving(quote.savedPct) ? 2 : quote.sliceTao * quote.slices > subnet.liquidityTao ? 1 : 0
  return (
    rank(a) - rank(b) ||
    (rank(a) === 2 ? b.subnet.liquidityTao - a.subnet.liquidityTao : b.quote.savedPct - a.quote.savedPct)
  )
}

const lost = (pct: number, amountTao: number) => (amountTao * pct) / 100

type SortKey = 'price' | 'change' | 'liquidity' | 'apy' | 'atOnce' | 'sliced'

const sortValue: Record<SortKey, (pool: Pool) => number | null> = {
  price: ({ subnet }) => subnet.alphaPrice,
  change: ({ subnet }) => subnet.change24h,
  liquidity: ({ subnet }) => subnet.liquidityTao,
  apy: ({ subnet }) => subnet.netApy,
  atOnce: ({ quote }) => quote.instantPct,
  sliced: ({ quote }) => quote.twapPct,
}
