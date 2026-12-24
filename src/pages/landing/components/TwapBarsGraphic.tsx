import React from 'react'

import { exampleTrade } from '../../../data/mockData'

/** Minimal obsidian + cobalt comparison of one instant fill vs. sliced TWAP fills. */
export function TwapBarsGraphic() {
  const savedPct = (exampleTrade.instantPct - exampleTrade.twapPct).toFixed(2)
  const capPct = exampleTrade.maxSlippagePct

  return (
    <div
      className="flex h-full w-full flex-col justify-between rounded-xl border border-white/[0.06] bg-black/40 p-4 sm:p-5"
      role="img"
      aria-label={`Instant swap slips ${exampleTrade.instantPct}%, ${exampleTrade.slices} TWAP slices slip ${exampleTrade.twapPct}%`}
    >
      {/* Top metric row */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-muted">Price Impact · 50 TAO</span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#60a5fa]/25 bg-[#60a5fa]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#93c5fd]">
          <span className="size-1 rounded-full bg-[#60a5fa]" aria-hidden="true" />
          -{savedPct}% saved
        </span>
      </div>

      {/* Bars stage */}
      <div className="relative mt-4 flex h-[122px] items-end gap-4 border-b border-white/[0.08] pb-0 sm:h-[132px] sm:gap-6">
        {/* Subtle horizontal slippage cap line */}
        <div
          className="pointer-events-none absolute inset-x-0 flex items-center"
          style={{ bottom: `${(capPct / 4.6) * 100}%` }}
          aria-hidden="true"
        >
          <span className="w-full border-t border-dashed border-[#60a5fa]/40" />
          <span className="ml-2 shrink-0 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-medium text-[#93c5fd]/80">
            {capPct}% cap
          </span>
        </div>

        {/* Instant single bar */}
        <div className="flex h-full w-14 shrink-0 flex-col items-center justify-end gap-1.5 sm:w-20">
          <span className="text-[11px] font-medium tabular-nums text-white/70">-{exampleTrade.instantPct}%</span>
          <div
            className="w-full rounded-t-md border border-white/[0.12] border-b-0 bg-gradient-to-t from-white/[0.04] to-white/[0.20]"
            style={{ height: `${(exampleTrade.instantPct / 4.6) * 100}%` }}
          />
        </div>

        {/* Sliced TWAP bars */}
        <div className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1.5">
          <span className="text-[11px] font-medium tabular-nums text-[#93c5fd]">
            -{exampleTrade.twapPct}% per slice
          </span>
          <div className="grid w-full grid-cols-10 items-end gap-1 sm:gap-1.5">
            {Array.from({ length: exampleTrade.slices }, (_, i) => (
              <div
                key={i}
                className="rounded-t-[3px] bg-gradient-to-t from-[#3b82f6]/50 to-[#93c5fd] shadow-[0_0_12px_rgba(96,165,250,0.28)]"
                style={{ height: `${Math.max(18, (exampleTrade.twapPct / 4.6) * 132)}px` }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Bottom axis captions */}
      <div className="mt-2.5 flex items-center gap-4 text-[11px] text-muted sm:gap-6">
        <span className="w-14 shrink-0 text-center sm:w-20">Instant</span>
        <span className="flex-1">TWAP · {exampleTrade.slices} blocks</span>
      </div>
    </div>
  )
}
