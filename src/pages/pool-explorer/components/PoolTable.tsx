import React, { useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'

import { Button } from '../../../components/ui/Button'
import { LockedPill, SavePill } from '../../../components/ui/Pill'
import { SubnetLogo } from '../../../components/ui/SubnetLogo'
import { SubnetName } from '../../../components/ui/SubnetName'
import { Table, Td, Th, Tr } from '../../../components/ui/Table'
import { cn } from '../../../lib/cn'
import { changeTone, formatChange, formatNumber, formatPct, formatPrice, subnetLabel } from '../../../lib/format'
import { hasSaving, type TradeQuote } from '../../../lib/trade'
import type { Subnet } from '../../../data/mockData'

export type Pool = { subnet: Subnet; quote: TradeQuote }

type Props = {
  pools: Pool[]
  amountTao: number
  onTrade: (netuid: number) => void
  /** Show this many rows. Sorting still considers them all. */
  limit?: number
  /** Keep this subnet on top, because it was searched for by number. */
  pinned?: number | null
  /** Rows from this one on have just been revealed, so they ease in. */
  enterFrom?: number
  /** Line up with the page edge, for use outside a Card. */
  flush?: boolean
}

/** What one trade size costs in each pool, sent at once and in slices. Red only where slicing would help. */
export function PoolTable({ pools, amountTao, onTrade, limit, pinned, enterFrom, flush }: Props) {
  const [sort, setSort] = useState<{ key: SortKey; descending: boolean } | null>(null)
  const sorted = [...pools].sort((a, b) => {
    if ((a.subnet.netuid === pinned) !== (b.subnet.netuid === pinned)) return a.subnet.netuid === pinned ? -1 : 1
    // Locked subnets are here to be found, not compared, so they stay below the rest.
    if (isLocked(a) !== isLocked(b)) return isLocked(a) ? 1 : -1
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
    // Fixed columns, so rows never shift sideways when a longer name appears further down.
    <Table flush={flush} className="table-fixed">
      <thead>
        <tr>
          <Th>Subnet</Th>
          {header('price', 'Alpha price', 'max-sm:hidden sm:w-[18%] md:w-[13%] lg:w-[12%]')}
          {header('change', '24h', 'max-lg:hidden lg:w-[8%]')}
          {header('liquidity', 'Liquidity', 'max-md:hidden md:w-[11%] lg:w-[10%]')}
          {header('apy', 'Net APY', 'w-[24%] sm:w-[14%] md:w-[12%] lg:w-[10%]')}
          {header('atOnce', 'Slippage at once', cn('w-[35%] sm:w-[20%] md:w-[15%] lg:w-[14%]', flush && 'max-sm:pr-0'))}
          {header('sliced', 'In slices', cn('max-sm:hidden sm:w-[14%] md:w-[10%] lg:w-[9%]', flush && 'max-md:pr-0'))}
          <Th className="max-md:hidden md:w-24">
            <span className="sr-only">Action</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {sorted.slice(0, limit).map(({ subnet, quote }, i) => {
          const entering = enterFrom !== undefined && i >= enterFrom
          const locked = isLocked({ subnet, quote })
          const atOnce = lost(quote.instantPct, amountTao)
          const sliced = lost(quote.twapPct, amountTao)
          const atOnceTone = hasSaving(quote.savedPct) ? 'text-negative' : 'text-ink'
          return (
            <Tr
              key={subnet.netuid}
              onClick={locked ? undefined : () => onTrade(subnet.netuid)}
              className={cn(entering && 'lx-row-in', locked && '[&_td]:text-muted')}
              // Only the first screenful is staggered. Nobody waits on rows they cannot see.
              style={entering ? ({ '--i': Math.min(i - enterFrom, 14) } as React.CSSProperties) : undefined}
            >
              <Td className="h-14 text-[15px]">
                <span className="flex min-w-0 items-center gap-3 max-lg:flex-col max-lg:items-start max-lg:gap-1.5 max-lg:py-3">
                  <SubnetName logo netuid={subnet.netuid} className="min-w-0 max-w-full max-lg:hidden" />
                  {/* On phones and tablets the number moves down beside the badge, leaving the first line to the name. */}
                  <span className="flex max-w-full items-center gap-2.5 font-medium lg:hidden">
                    <SubnetLogo subnet={subnet} />
                    <span className="truncate">{subnet.name || subnetLabel(subnet)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    {subnet.name && <span className="text-[13px] text-muted lg:hidden">SN{subnet.netuid}</span>}
                    {locked ? <LockedPill /> : <SavePill pct={quote.savedPct} />}
                  </span>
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
                {locked ? '—' : <span className={atOnceTone}>{formatNumber(atOnce, 2)}</span>}
                {!locked && (
                  <span className="block text-[13px] text-muted sm:hidden">{formatNumber(sliced, 2)} in slices</span>
                )}
              </Td>
              <Td numeric className={cn('max-sm:hidden', flush && 'max-md:pr-0')}>
                {locked ? '—' : formatNumber(sliced, 2)}
              </Td>
              <Td className="w-24 text-right max-md:hidden">
                {!locked && (
                  <Button
                  size="sm"
                  aria-label={`Trade ${subnetLabel(subnet)}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    onTrade(subnet.netuid)
                  }}
                >
                  Trade
                  </Button>
                )}
              </Td>
            </Tr>
          )
        })}
      </tbody>
    </Table>
  )
}

/** A pool should hold this many times the order to be worth recommending. */
const COMFORTABLE_DEPTH = 10

/**
 * Default order: the biggest savings among pools deep enough for the order, then smaller pools,
 * then those with nothing to save. The smallest pools save the most, but putting a large order
 * in one is the riskiest thing to suggest, so within the last two groups deeper pools go first.
 */
export function bestSavingFirst(a: Pool, b: Pool) {
  const rank = ({ subnet, quote }: Pool) =>
    !hasSaving(quote.savedPct) ? 2 : subnet.liquidityTao < COMFORTABLE_DEPTH * quote.sliceTao * quote.slices ? 1 : 0
  return (
    rank(a) - rank(b) ||
    (rank(a) === 0 ? b.quote.savedPct - a.quote.savedPct : b.subnet.liquidityTao - a.subnet.liquidityTao)
  )
}

const isLocked = ({ subnet }: Pool) => subnet.stakingOpen === false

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
