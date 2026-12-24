import React from 'react'

import { SavePill } from '../../../components/ui/Pill'
import { SubnetName } from '../../../components/ui/SubnetName'
import { Table, Td, Th, Tr } from '../../../components/ui/Table'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { formatNumber } from '../../../lib/format'
import { quoteTrade } from '../../../lib/trade'
import { exampleTrade } from '../../../data/mockData'
import type { Navigate } from '../../../types/routes'

import { RowLink } from './RowLink'

export function PoolsPreview({ onNavigate }: { onNavigate?: Navigate }) {
  const { subnets } = useTaoRoute()
  return (
    <Table>
      <thead>
        <tr>
          <Th>Subnet</Th>
          <Th numeric className="hidden md:table-cell">
            Alpha Price
          </Th>
          <Th numeric className="hidden md:table-cell">
            Liquidity Depth
          </Th>
          <Th numeric className="hidden md:table-cell">
            Raw APY
          </Th>
          <Th numeric className="hidden md:table-cell">
            Net APY
          </Th>
          <Th className="text-right">
            <span className="sr-only">Action</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {subnets.slice(0, 5).map((subnet) => {
          const open = () => onNavigate?.('/app/pools', { netuid: subnet.netuid, amountTao: exampleTrade.amountTao })
          return (
            <Tr key={subnet.netuid} onClick={open}>
              <Td className="h-15">
                <div className="flex items-center gap-3">
                  <div className="min-w-24 md:min-w-0">
                    <SubnetName netuid={subnet.netuid} />
                    <div className="mt-0.5 font-mono text-[11px] text-muted md:hidden">
                      {formatNumber(subnet.netApy, 1)}% net APY
                    </div>
                  </div>
                  <SavePill pct={quoteTrade(subnet.liquidityTao, exampleTrade.amountTao).savedPct} />
                </div>
              </Td>
              <Td numeric className="hidden md:table-cell">
                {formatNumber(subnet.alphaPrice, 4)} <span className="text-muted">TAO</span>
              </Td>
              <Td numeric className="hidden md:table-cell">
                {formatNumber(subnet.liquidityTao)} <span className="text-muted">TAO</span>
              </Td>
              <Td numeric className="hidden text-muted md:table-cell">
                {formatNumber(subnet.rawApy, 1)}%
              </Td>
              <Td numeric className="hidden md:table-cell">
                {formatNumber(subnet.netApy, 1)}%
              </Td>
              <Td className="text-right">
                <RowLink label={`SN${subnet.netuid} ${subnet.name}`} onClick={open}>
                  Route
                </RowLink>
              </Td>
            </Tr>
          )
        })}
      </tbody>
    </Table>
  )
}
