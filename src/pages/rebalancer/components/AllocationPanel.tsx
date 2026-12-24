import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Plus } from 'lucide-react'

import { Button } from '../../../components/ui/Button'
import { Card, CardHeader } from '../../../components/ui/Card'
import { Pill } from '../../../components/ui/Pill'
import { SubnetName } from '../../../components/ui/SubnetName'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { cn } from '../../../lib/cn'
import type { TargetWeight } from '../../../data/mockData'
import { TargetSlider } from './TargetSlider'
import { equalWeight, sameTargets, scaleToFull, topLiquidity, totalPct } from './basket'

export function AllocationPanel({
  targets,
  currentTargets,
  onChange,
}: {
  targets: TargetWeight[]
  currentTargets: TargetWeight[]
  onChange: (targets: TargetWeight[]) => void
}) {
  const { subnets } = useTaoRoute()
  const [adding, setAdding] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)
  const total = totalPct(targets)

  useEffect(() => {
    if (!adding) return
    const onDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) setAdding(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAdding(false)
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [adding])
  const available = subnets.filter(({ netuid }) => !targets.some((target) => target.netuid === netuid))
  const presets = [
    { label: 'Equal Weight', targets: equalWeight(targets) },
    { label: 'Top 3 Liquidity', targets: topLiquidity(subnets) },
  ]

  return (
    <Card className="flex flex-col overflow-visible">
      <CardHeader title="Target Allocation">
        <span role="status">
          <Pill tone={total === 100 ? 'positive' : 'negative'}>Total: {total}%</Pill>
        </span>
      </CardHeader>

      <div className="flex flex-wrap items-center gap-2 px-4 pt-4 sm:px-5">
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
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => onChange(currentTargets)}>
            Match Current
          </Button>
        )}
      </div>

      <ul className="flex flex-col gap-4 px-4 py-4 sm:px-5 sm:py-5">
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

      <div className="mt-auto border-t border-line px-4 py-4 sm:px-5">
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
        <div ref={pickerRef} className="relative">
          <Button
            className="w-full"
            aria-expanded={adding}
            disabled={available.length === 0}
            onClick={() => setAdding(!adding)}
          >
            <Plus className="size-4" aria-hidden="true" />
            Add Subnet
          </Button>
          <AnimatePresence>
            {adding && available.length > 0 && (
              <motion.div
                role="group"
                aria-label="Subnets to add"
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="absolute bottom-full left-0 right-0 z-30 mb-2 max-h-56 overflow-y-auto rounded-xl border border-line-strong bg-card p-2.5 shadow-2xl"
              >
                <p className="mb-2 px-1 text-[11px] font-medium text-muted">Select a subnet to add</p>
                <div className="flex flex-wrap gap-1.5">
                  {available.map(({ netuid }) => (
                    <button
                      key={netuid}
                      type="button"
                      onClick={() => {
                        onChange([...targets, { netuid, pct: 0 }])
                        setAdding(false)
                      }}
                      className="h-8 rounded-md border border-line bg-raised px-2.5 text-[13px] transition-[border-color,background-color] duration-150 ease-out hover:border-line-strong hover:bg-control"
                    >
                      <SubnetName netuid={netuid} />
                    </button>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </Card>
  )
}
