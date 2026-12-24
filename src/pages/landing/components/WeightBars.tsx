import React from 'react'

import { defaultTargets, stakedByNetuid, wallet } from '../../../data/mockData'

/** The wallet's weights against the default basket. Drift above zero is overweight. */
export const weights = defaultTargets.map(({ netuid, pct }) => {
  const currentPct = Math.round(((stakedByNetuid[netuid] ?? 0) / wallet.stakedTao) * 1000) / 10
  return { netuid, currentPct, targetPct: pct, driftPct: currentPct - pct }
})

/** Current over target, on one shared scale. */
export function WeightBars({ currentPct, targetPct }: { currentPct: number; targetPct: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Bar pct={currentPct} label="Current" barClass="bg-white/20" textClass="text-muted" />
      <Bar
        pct={targetPct}
        label="Target"
        barClass="bg-gradient-to-r from-[#3b82f6] to-[#93c5fd]"
        textClass="text-ink"
      />
    </div>
  )
}

export function WeightKey() {
  return (
    <div className="flex gap-3 text-[11px] text-muted" aria-hidden="true">
      <span className="inline-flex items-center gap-1.5">
        <span className="h-1.5 w-2.5 rounded-full bg-white/25" />
        Current
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-1.5 w-2.5 rounded-full bg-[#60a5fa]" />
        Target
      </span>
    </div>
  )
}

function Bar({ pct, label, barClass, textClass }: { pct: number; label: string; barClass: string; textClass: string }) {
  const widthPct = Math.min(100, Math.max(0, (pct / SCALE_PCT) * 100))
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.04]">
        <div className={`h-full rounded-full ${barClass}`} style={{ width: `${widthPct}%` }} />
      </div>
      <span className={`w-8 shrink-0 text-right text-[11px] tabular-nums leading-none ${textClass}`}>
        <span className="sr-only">{label} </span>
        {Math.round(pct)}%
      </span>
    </div>
  )
}

const SCALE_PCT = 60
