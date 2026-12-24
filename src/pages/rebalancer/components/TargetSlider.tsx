import React from 'react'
import { X } from 'lucide-react'

import { SubnetName } from '../../../components/ui/SubnetName'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { formatTao } from '../../../lib/format'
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
  const { getSubnet, wallet } = useTaoRoute()
  const name = `SN${netuid} ${getSubnet(netuid).name}`
  const share = pct / 100

  return (
    <div>
      <div className="flex items-center gap-3 text-sm">
        <SubnetName netuid={netuid} className="mr-auto" />
        <span className="font-mono text-xs text-muted">{formatTao(share * wallet.stakedTao)}</span>
        <span className="w-11 text-right font-mono font-medium">{pct}%</span>
        <button
          type="button"
          aria-label={`Remove ${name}`}
          disabled={!removable}
          onClick={onRemove}
          className="-mr-1.5 grid size-7 shrink-0 place-items-center rounded-md text-muted transition-[background-color,color] duration-150 ease-out hover:bg-control hover:text-ink disabled:pointer-events-none disabled:opacity-40"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>
      <div className="relative mt-1 flex h-6 items-center rounded-md has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink">
        <span className="absolute inset-x-0 h-1 rounded-full bg-control-hover" aria-hidden="true" />
        <span
          className="absolute left-0 h-1 rounded-full bg-ink"
          style={{ width: `${pct}%` }}
          aria-hidden="true"
        />
        <span
          className="absolute size-4 rounded-full bg-ink"
          style={{ left: `calc(${share} * (100% - 16px))` }}
          aria-hidden="true"
        />
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={pct}
          aria-label={`${name} target weight`}
          aria-valuetext={`${pct}%`}
          onChange={(event) => onChange(Number(event.target.value))}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
    </div>
  )
}
