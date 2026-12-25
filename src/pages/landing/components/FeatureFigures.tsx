import React from 'react'

import { MoveTrack } from '../../../components/trade/MoveTrack'
import { SubnetName } from '../../../components/ui/SubnetName'

/** A price stepping down block by block until it reaches a limit-stake target. */
export function TriggerFigure() {
  return (
    <div
      role="img"
      aria-label="The price falls block by block until it reaches the target, and the order is sent"
      className="relative h-full"
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" fill="none">
        <path
          d={`M0 ${TARGET_Y}H100`}
          className="stroke-white/30"
          strokeDasharray="3 4"
          vectorEffect="non-scaling-stroke"
        />
        <path d={pricePath} className="stroke-ink" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <span
        className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
        style={{ left: `${HIT_X}%`, top: `${TARGET_Y}%` }}
      />
      <span className="absolute left-0 text-[13px] leading-none text-muted" style={{ top: `calc(${TARGET_Y}% + 14px)` }}>
        Your target
      </span>
      <span
        className="absolute -translate-x-1/2 whitespace-nowrap text-[13px] leading-none text-accent-soft"
        style={{ left: `${HIT_X}%`, top: `calc(${TARGET_Y}% + 14px)` }}
      >
        Order sent
      </span>
    </div>
  )
}

/** Each subnet's weight sliding from where it is to its target. */
export function RebalanceFigure() {
  return (
    <ul className="flex h-full flex-col justify-between py-1">
      {weights.map(({ netuid, name, currentPct, targetPct }) => (
          <li key={netuid}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <SubnetName netuid={netuid} name={name} />
              <span className="font-mono text-muted">
                {currentPct}% to <span className="text-ink">{targetPct}%</span>
              </span>
            </div>
            <MoveTrack from={(currentPct / SCALE_PCT) * 100} to={(targetPct / SCALE_PCT) * 100} className="mt-2.5" />
          </li>
      ))}
    </ul>
  )
}

/** What stays on the user's machine, and the one thing that leaves it. */
export function LocalKeyFigure() {
  return (
    <div
      role="img"
      aria-label="Your coldkey and Lexeme stay on your machine. Only signed orders go to Bittensor."
      className="flex h-full items-stretch text-[13px] leading-none"
    >
      <div className="flex w-[46%] flex-col justify-between rounded-lg border border-white/25 p-4">
        <span className="text-muted">Your machine</span>
        <span className="flex flex-col gap-3 text-ink">
          <span>Coldkey</span>
          <span>Lexeme</span>
        </span>
      </div>
      <div className="relative min-w-0 flex-1">
        <span className="absolute inset-x-0 top-1/2 h-px bg-accent" />
        <span className="absolute right-0 top-1/2 size-2 -translate-y-1/2 rotate-45 border-r border-t border-accent" />
        <span className="absolute inset-x-0 bottom-[calc(50%+10px)] text-center leading-[1.3] text-accent-soft">
          Signed
          <br />
          orders only
        </span>
      </div>
      <span className="self-center pl-3 text-ink">Bittensor</span>
    </div>
  )
}

const weights = [
  { netuid: 1, name: 'Apex', currentPct: 52, targetPct: 40 },
  { netuid: 64, name: 'Chutes', currentPct: 26, targetPct: 35 },
  { netuid: 18, name: 'Zeus', currentPct: 22, targetPct: 25 },
]
const SCALE_PCT = 60
const TARGET_Y = 68
/** Price height per block, ending on the target. */
const prices = [22, 14, 26, 20, 34, 30, 44, 38, 50, 58, 52, TARGET_Y]
const STEP = 6.4
const HIT_X = (prices.length - 1) * STEP
const pricePath = prices.map((y, i) => (i ? `H${(i * STEP).toFixed(1)}V${y}` : `M0 ${y}`)).join('')
