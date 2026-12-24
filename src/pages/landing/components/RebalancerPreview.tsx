import React from 'react'

import { Button } from '../../../components/ui/Button'
import { Pill } from '../../../components/ui/Pill'
import { SubnetName } from '../../../components/ui/SubnetName'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { formatSigned, formatTao } from '../../../lib/format'
import { targetsFromHoldings, topLiquidity } from '../../rebalancer/components/basket'
import type { Navigate } from '../../../types/routes'

import { WeightBars, WeightKey } from './WeightBars'

export function RebalancerPreview({ onNavigate }: { onNavigate?: Navigate }) {
  const { wallet, subnets } = useTaoRoute()
  const hasStake = wallet.stakedTao >= 0.005
  const baseTargets = hasStake ? targetsFromHoldings(wallet.stakedByNetuid) : topLiquidity(subnets)
  const rows = baseTargets.slice(0, 3).map(({ netuid, pct }) => {
    const currentPct = hasStake ? Math.round(((wallet.stakedByNetuid[netuid] ?? 0) / wallet.stakedTao) * 1000) / 10 : 0
    const driftPct = hasStake ? currentPct - pct : 0
    return { netuid, currentPct, targetPct: pct, driftPct }
  })

  const open = () => onNavigate?.('/app/rebalancer')
  return (
    <div onClick={open} className="flex flex-1 cursor-pointer flex-col">
      <ul className="flex flex-1 flex-col">
        {rows.map((row) => {
          const over = row.driftPct > 0
          const drifted = hasStake && Math.abs(row.driftPct) >= 0.05
          return (
            <li
              key={row.netuid}
              className="grid flex-1 grid-cols-2 items-center gap-x-6 gap-y-2 border-b border-line px-5 py-3 transition-[background-color] duration-150 ease-out hover:bg-raised md:grid-cols-[120px_minmax(0,1fr)_150px_170px]"
            >
              <SubnetName netuid={row.netuid} className="text-sm" />
              <div className="col-span-2 row-start-2 md:col-span-1 md:row-start-auto">
                <WeightBars currentPct={row.currentPct} targetPct={row.targetPct} />
              </div>
              {!hasStake ? (
                <Pill className="justify-self-end">No stake</Pill>
              ) : !drifted ? (
                <Pill className="justify-self-end">On target</Pill>
              ) : (
                <Pill tone={over ? 'negative' : 'neutral'} className={over ? 'justify-self-end' : 'justify-self-end text-ink'}>
                  {over ? 'Overweight' : 'Underweight'} {formatSigned(row.driftPct, 1)}
                </Pill>
              )}
              <span className="hidden text-right font-mono text-[13px] md:block">
                {drifted ? (
                  <>
                    <span className="text-muted">{over ? 'Unstake' : 'Stake'}</span>{' '}
                    {formatTao((Math.abs(row.driftPct) / 100) * wallet.stakedTao)}
                  </>
                ) : (
                  <span className="text-muted">{hasStake ? 'Balanced' : '0.00 TAO'}</span>
                )}
              </span>
            </li>
          )
        })}
      </ul>
      <div className="flex h-16 shrink-0 items-center justify-between gap-4 px-5">
        <WeightKey />
        <Button
          size="sm"
          onClick={(event) => {
            event.stopPropagation()
            open()
          }}
        >
          Rebalance
        </Button>
      </div>
    </div>
  )
}
