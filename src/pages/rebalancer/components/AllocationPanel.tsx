import React, { useCallback, useState } from 'react'
import { Plus } from 'lucide-react'

import { SubnetList } from '../../../components/trade/SubnetPicker'
import { Button } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { cn } from '../../../lib/cn'
import type { TargetWeight } from '../../../data/mockData'
import { TargetSlider } from './TargetSlider'
import { equalWeight, sameTargets, scaleToFull, topLiquidity, totalPct } from './basket'

export function AllocationPanel({
  targets,
  currentTargets,
  onChange,
  children,
}: {
  targets: TargetWeight[]
  currentTargets: TargetWeight[]
  onChange: (targets: TargetWeight[]) => void
  /** Actions for the plan these targets produce. */
  children?: React.ReactNode
}) {
  const { subnets } = useTaoRoute()
  const [adding, setAdding] = useState(false)
  const total = totalPct(targets)

  const closeList = useCallback(() => setAdding(false), [])
  const available = subnets.filter(({ netuid }) => !targets.some((target) => target.netuid === netuid))
  const presets = [
    { label: 'Equal', targets: equalWeight(targets) },
    { label: 'Deepest 3 pools', targets: topLiquidity(subnets) },
  ]

  return (
    <Card className="overflow-visible lg:sticky lg:top-20">
      <div className="flex items-baseline justify-between gap-4 px-4 pt-4 text-[15px] font-medium sm:px-5 sm:pt-5">
        <h2>Target weights</h2>
        <span role="status" className={cn('tabular-nums', total === 100 ? 'text-muted' : 'text-negative')}>
          {total}%
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 px-4 pt-4 sm:px-5">
        {presets.map((preset) => {
          const active = sameTargets(targets, preset.targets)
          return (
            <Button
              key={preset.label}
              size="sm"
              disabled={preset.targets.length === 0}
              aria-pressed={active}
              className={cn(active && 'bg-control-hover')}
              onClick={() => onChange(preset.targets)}
            >
              {preset.label}
            </Button>
          )
        })}
        {currentTargets.length > 0 && !sameTargets(targets, currentTargets) && (
          <Button size="sm" variant="ghost" onClick={() => onChange(currentTargets)}>
            Reset
          </Button>
        )}
      </div>

      <ul className="flex flex-col gap-3 px-4 py-5 sm:px-5">
        {targets.map((target) => (
          <li key={target.netuid}>
            <TargetSlider
              target={target}
              removable={targets.length > 1}
              onChange={(pct) => onChange(targets.map((t) => (t.netuid === target.netuid ? { ...t, pct } : t)))}
              onRemove={() => onChange(targets.filter((t) => t.netuid !== target.netuid))}
            />
          </li>
        ))}
      </ul>

      <div className="px-4 pb-5 sm:px-5">
        {total !== 100 && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-[13px] text-negative">
            <span>
              {total > 100 ? `${total - 100}% over. Lower a target.` : `${100 - total}% left to allocate.`}
            </span>
            <Button size="sm" onClick={() => onChange(scaleToFull(targets))}>
              Scale to 100%
            </Button>
          </div>
        )}
        <div className="relative">
          <Button
            className="w-full"
            aria-expanded={adding}
            disabled={available.length === 0}
            onClick={() => setAdding(!adding)}
          >
            <Plus className="size-4" aria-hidden="true" />
            Add a subnet
          </Button>
          {adding && available.length > 0 && (
            <SubnetList
              subnets={available}
              className="bottom-full mb-1.5"
              onClose={closeList}
              onPick={(netuid) => {
                onChange([...targets, { netuid, pct: 0 }])
                setAdding(false)
              }}
            />
          )}
        </div>
      </div>
      {children}
    </Card>
  )
}
