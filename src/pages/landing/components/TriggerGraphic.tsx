import React from 'react'

import { formatNumber } from '../../../lib/format'
import { exampleTrade, getSubnet } from '../../../data/mockData'

/** Refined cobalt + glass area chart showing Alpha price crossing a target limit. */
export function TriggerGraphic() {
  const spot = getSubnet(exampleTrade.netuid).alphaPrice
  const prePath = 'M0 82 C12 79, 20 71, 32 73 C44 75, 52 57, 62 54 C66 53, 69 44, 72 38'
  const postPath = 'M72 38 C78 30, 82 32, 88 22 C93 15, 96 17, 100 11'
  const areaPath = `${prePath} C78 30, 82 32, 88 22 C93 15, 96 17, 100 11 L100 100 L0 100 Z`

  return (
    <div
      className="flex h-full w-full flex-col justify-between rounded-xl border border-white/[0.06] bg-black/40 p-4 sm:p-5"
      role="img"
      aria-label="Alpha price crosses its target and the order is triggered"
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-muted">SN1 Alpha / TAO</span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#60a5fa]/25 bg-[#60a5fa]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#93c5fd]">
          <span className="size-1.5 rounded-full bg-[#60a5fa] shadow-[0_0_8px_#60a5fa]" aria-hidden="true" />
          Triggered
        </span>
      </div>

      <div className="relative mt-3 h-[126px] w-full sm:h-[142px]">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" fill="none">
          <defs>
            <linearGradient id="lexemeTriggerFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#60a5fa" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Subtle horizontal guide */}
          <path
            d="M0 38H100"
            stroke="rgba(147,197,253,0.35)"
            strokeDasharray="3 4"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d="M72 38V100"
            stroke="rgba(255,255,255,0.12)"
            strokeDasharray="2 3"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />

          <path d={areaPath} fill="url(#lexemeTriggerFill)" />
          <path
            d={prePath}
            stroke="rgba(255,255,255,0.72)"
            strokeWidth="1.75"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={postPath}
            stroke="#60a5fa"
            strokeWidth="2"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {/* Glowing node at trigger intersection */}
        <span
          className="absolute left-[72%] top-[38%] size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#93c5fd] shadow-[0_0_0_4px_rgba(96,165,250,0.18),0_0_14px_#60a5fa]"
          aria-hidden="true"
        />

        <span className="absolute left-0 top-[24%] rounded bg-black/70 px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums text-muted">
          Target {formatNumber(spot * 1.1, 4)}
        </span>
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-muted">
        <span>Block watcher active</span>
        <span className="tabular-nums text-white/65">Auto-signed locally</span>
      </div>
    </div>
  )
}
