import React from 'react'

import { Button } from '../../../components/ui/Button'
import { SavePill } from '../../../components/ui/Pill'
import { SubnetName } from '../../../components/ui/SubnetName'
import { Table, Td, Th, Tr } from '../../../components/ui/Table'
import { formatNumber, formatPct, formatSigned } from '../../../lib/format'
import type { TradeQuote } from '../../../lib/trade'
import type { Subnet } from '../../../data/mockData'

export type Pool = { subnet: Subnet; quote: TradeQuote }

export type PoolsProps = {
  pools: Pool[]
  onRoute: (netuid: number) => void
  className?: string
}

export function PoolTable({ pools, onRoute, className }: PoolsProps) {
  return (
    <div className={className}>
      <Table>
        <thead>
          <tr>
            <Th>Subnet</Th>
            <Th numeric>Alpha Price</Th>
            <Th numeric>Liquidity Depth</Th>
            <Th numeric>Raw APY</Th>
            <Th numeric>Net APY</Th>
            <Th numeric>Instant</Th>
            <Th numeric>TWAP</Th>
            <Th numeric>TAO Saved</Th>
            <Th>
              <span className="sr-only">Action</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {pools.map(({ subnet, quote }) => (
            <Tr key={subnet.netuid}>
              <Td>
                <span className="flex items-center gap-3">
                  <SubnetName netuid={subnet.netuid} />
                  <SavePill pct={quote.savedPct} />
                </span>
              </Td>
              <Td numeric>{subnet.alphaPrice.toFixed(4)}</Td>
              <Td numeric>{formatNumber(subnet.liquidityTao)}</Td>
              <Td numeric className="text-muted">
                {formatPct(subnet.rawApy)}
              </Td>
              <Td numeric>{formatPct(subnet.netApy)}</Td>
              <Td numeric className={quote.instantPct > 0 ? 'text-negative' : 'text-muted'}>
                {formatSigned(0 - quote.instantPct)}%
              </Td>
              <Td numeric>{formatSigned(0 - quote.twapPct)}%</Td>
              <Td numeric className={quote.savedTao >= 0.005 ? 'text-positive' : 'text-muted'}>
                {formatSigned(quote.savedTao)}
              </Td>
              <Td className="text-right">
                <Button size="sm" aria-label={`Route TWAP for ${subnet.name}`} onClick={() => onRoute(subnet.netuid)}>
                  Route TWAP
                </Button>
              </Td>
            </Tr>
          ))}
        </tbody>
      </Table>
    </div>
  )
}
