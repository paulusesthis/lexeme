import React from 'react'

import { CostSentence } from '../../../components/trade/CostSentence'
import { PushChart } from '../../../components/trade/PushChart'
import { Button } from '../../../components/ui/Button'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { exampleTrade, twapDefaults } from '../../../data/mockData'
import { quoteTrade } from '../../../lib/trade'
import type { Navigate } from '../../../types/routes'

/** The example order, priced against the live pool. */
export function TwapPreview({ onNavigate }: { onNavigate?: Navigate }) {
  const { subnets } = useTaoRoute()
  const { netuid, amountTao, maxSlippagePct } = exampleTrade
  const liquidityTao = subnets.find((s) => s.netuid === netuid)?.liquidityTao ?? EXAMPLE_POOL_TAO
  const quote = quoteTrade(liquidityTao, amountTao, { maxSlippagePct })
  return (
    <div className="px-4 py-6 sm:px-5">
      <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
        <CostSentence quote={quote} amountTao={amountTao} className="max-w-[44ch]" />
        <Button onClick={() => onNavigate?.('/app/twap', { netuid })}>Try this order</Button>
      </div>
      <div className="mt-6">
        <PushChart
          liquidityTao={liquidityTao}
          amountTao={amountTao}
          sliceTao={quote.sliceTao}
          slices={quote.slices}
          intervalBlocks={twapDefaults.intervalBlocks}
          className="h-[180px] sm:h-[200px]"
        />
      </div>
    </div>
  )
}

/** Used until the live pool loads. */
const EXAMPLE_POOL_TAO = 1146
