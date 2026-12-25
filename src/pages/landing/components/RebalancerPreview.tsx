import React from 'react'

import { useTaoRoute } from '../../../context/TaoRouteContext'
import type { Navigate } from '../../../types/routes'
import { ChangeList } from '../../rebalancer/components/ChangeList'
import { buildDrift, buildPlan, equalWeight, targetsFromHoldings } from '../../rebalancer/components/basket'

import { PreviewEmpty } from './PreviewEmpty'

/** The wallet's own stake, shown moving to an equal split. */
export function RebalancerPreview({ onNavigate }: { onNavigate?: Navigate }) {
  const { wallet, subnets } = useTaoRoute()
  const open = () => onNavigate?.('/app/rebalancer')
  if (wallet.stakedTao < 0.005) {
    return (
      <PreviewEmpty action="Open rebalancer" onClick={open}>
        Once you have stake in a few subnets, set target weights here and Lexeme works out the trades.
      </PreviewEmpty>
    )
  }
  const rows = buildDrift(equalWeight(targetsFromHoldings(wallet.stakedByNetuid)), wallet.stakedByNetuid, wallet.stakedTao)
  return (
    <div onClick={open} className="cursor-pointer">
      <ChangeList rows={rows.slice(0, 5)} steps={buildPlan(rows, wallet.stakedTao, subnets)} className="px-4 sm:px-5" />
    </div>
  )
}
