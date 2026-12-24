import React from 'react'

import { Button } from '../../../components/ui/Button'
import { SavePill } from '../../../components/ui/Pill'
import { SubnetName } from '../../../components/ui/SubnetName'
import { formatNumber, formatSigned } from '../../../lib/format'
import type { PoolsProps } from './PoolTable'

/** The pools table on narrow screens: one stacked row per subnet, nothing scrolls sideways. */
export function PoolList({ pools, onRoute, className }: PoolsProps) {
  return (
    <ul className={className}>
      {pools.map(({ subnet, quote }) => (
        <li key={subnet.netuid} className="border-b border-line px-4 py-4 last:border-0 sm:px-5">
          <div className="flex items-center justify-between gap-2.5">
            <SubnetName netuid={subnet.netuid} />
            <SavePill pct={quote.savedPct} />
          </div>

          <dl className="mt-3.5 grid grid-cols-3 gap-x-2.5 gap-y-3 sm:mt-4 sm:grid-cols-6 sm:gap-x-3">
            <Figure label="Alpha Price" value={subnet.alphaPrice.toFixed(4)} />
            <Figure label="Liquidity" value={formatNumber(subnet.liquidityTao)} />
            <Figure label="Raw APY" value={`${subnet.rawApy.toFixed(1)}%`} />
            <Figure label="Net APY" value={`${subnet.netApy.toFixed(1)}%`} />
            <Figure
              label="Instant"
              value={`${formatSigned(0 - quote.instantPct)}%`}
              tone={quote.instantPct > 0 ? 'text-negative' : undefined}
            />
            <Figure label="TWAP" value={`${formatSigned(0 - quote.twapPct)}%`} />
          </dl>

          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="whitespace-nowrap text-[13px] text-muted">
              Saves{' '}
              <span className={quote.savedTao >= 0.005 ? 'font-mono text-positive' : 'font-mono'}>
                {formatNumber(quote.savedTao, 2)} TAO
              </span>
            </span>
            <Button aria-label={`Route TWAP for ${subnet.name}`} onClick={() => onRoute(subnet.netuid)}>
              Route TWAP
            </Button>
          </div>
        </li>
      ))}
    </ul>
  )
}

function Figure({ label, value, tone = 'text-ink' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[11px] text-muted sm:text-xs">{label}</dt>
      <dd className={`mt-1 truncate font-mono text-[12.5px] sm:text-[13px] ${tone}`}>{value}</dd>
    </div>
  )
}
