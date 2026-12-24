import React from 'react'
import { Layers, Lock, ShieldCheck } from 'lucide-react'

import { useTaoRoute } from '../../../context/TaoRouteContext'
import { formatBlock } from '../../../lib/format'
import { exampleTrade } from '../../../data/mockData'

export function GuardrailsGraphic() {
  const { wallet, currentBlock } = useTaoRoute()
  const checks = [
    {
      icon: Lock,
      label: 'Local Coldkey Custody',
      meta: 'Keys never leave disk',
      value: wallet.mode === 'local' ? wallet.address : 'Sandbox',
    },
    {
      icon: Layers,
      label: 'Pre-Trade Dry-Run',
      meta: 'Simulated against live pool',
      value: currentBlock > 0 ? formatBlock(currentBlock) : 'Live RPC',
    },
    {
      icon: ShieldCheck,
      label: 'Hard Slippage Cap',
      meta: 'Auto-pauses on breach',
      value: `${exampleTrade.maxSlippagePct}% max`,
    },
  ]

  return (
    <div className="flex h-full w-full flex-col justify-between rounded-xl border border-white/[0.06] bg-black/40 p-2">
      <ul className="flex h-full flex-col divide-y divide-white/[0.06]">
        {checks.map(({ icon: Icon, label, meta, value }) => (
          <li key={label} className="flex flex-1 items-center gap-2.5 px-2.5 py-2.5 sm:gap-3.5 sm:px-3.5 sm:py-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-[#93c5fd]">
              <Icon className="size-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-medium text-ink sm:text-[13px]">{label}</p>
              <p className="truncate text-[11px] text-muted">{meta}</p>
            </div>
            <span className="shrink-0 rounded-md border border-white/[0.07] bg-white/[0.03] px-2 py-1 text-[10.5px] font-medium tabular-nums text-white/75 sm:text-[11px]">
              {value}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
