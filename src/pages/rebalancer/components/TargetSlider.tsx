import React from 'react'
import { X } from 'lucide-react'

import { Range } from '../../../components/ui/Range'
import { SubnetName } from '../../../components/ui/SubnetName'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { subnetLabel } from '../../../lib/format'
import type { TargetWeight } from '../../../data/mockData'

export function TargetSlider({
  target: { netuid, pct },
  removable,
  onChange,
  onRemove,
}: {
  target: TargetWeight
  removable: boolean
  onChange: (pct: number) => void
  onRemove: () => void
}) {
  const { getSubnet } = useTaoRoute()
  const name = subnetLabel(getSubnet(netuid))

  return (
    <div>
      <div className="flex items-center gap-2 text-sm">
        <SubnetName logo netuid={netuid} className="mr-auto min-w-0" />
        <span className="font-medium tabular-nums">{pct}%</span>
        <button
          type="button"
          aria-label={`Remove ${name}`}
          disabled={!removable}
          onClick={onRemove}
          className="-mr-1.5 grid size-7 shrink-0 place-items-center rounded-md text-faint transition-[background-color,color] duration-150 ease-out hover:bg-control hover:text-ink disabled:pointer-events-none disabled:opacity-40"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>
      <Range
        min={0}
        max={100}
        step={1}
        value={pct}
        aria-label={`${name} target weight`}
        aria-valuetext={`${pct}%`}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  )
}
