import React from 'react'

import { SubnetName } from '../../../components/ui/SubnetName'

import { WeightBars, WeightKey, weights } from './WeightBars'

export function AllocationGraphic() {
  return (
    <div className="flex h-full w-full flex-col justify-between rounded-xl border border-white/[0.06] bg-black/40 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-muted">Basket Allocation</span>
        <WeightKey />
      </div>
      <ul className="mt-4 flex flex-col gap-4">
        {weights.map((row) => (
          <li
            key={row.netuid}
            className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[112px_minmax(0,1fr)] sm:gap-4"
          >
            <SubnetName netuid={row.netuid} className="text-[13px]" />
            <WeightBars currentPct={row.currentPct} targetPct={row.targetPct} />
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-[11px] text-muted">
        <span>Auto-routed move_stake legs</span>
        <span className="font-medium text-[#93c5fd]">0.0% drift</span>
      </div>
    </div>
  )
}
