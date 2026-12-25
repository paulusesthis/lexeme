import React from 'react'

import { useTaoRoute } from '../../../context/TaoRouteContext'
import { exampleTrade } from '../../../data/mockData'
import { quoteTrade } from '../../../lib/trade'
import type { Navigate } from '../../../types/routes'
import { bestSavingFirst, PoolTable } from '../../pool-explorer/components/PoolTable'

export function PoolsPreview({ onNavigate }: { onNavigate?: Navigate }) {
  const { subnets } = useTaoRoute()
  const amountTao = exampleTrade.amountTao
  return (
    <PoolTable
      pools={subnets
        .map((subnet) => ({ subnet, quote: quoteTrade(subnet.liquidityTao, amountTao) }))
        .sort(bestSavingFirst)
        .slice(0, 5)}
      amountTao={amountTao}
      onTrade={(netuid) => onNavigate?.('/app/twap', { netuid, amountTao })}
    />
  )
}
