import React from 'react'

import { Card, CardHeader } from '../../../components/ui/Card'
import { Pill } from '../../../components/ui/Pill'
import { SubnetName } from '../../../components/ui/SubnetName'
import { formatSigned } from '../../../lib/format'
import { isDrifted, type DriftRow } from './basket'

/** Two bars per subnet on one shared scale; the part above target is red. */
export function DriftChart({ rows }: { rows: DriftRow[] }) {
  const largest = Math.max(0, ...rows.flatMap((row) => [row.currentPct, row.targetPct]))
  const max = largest <= 60 ? 60 : 100
  const ticks = Array.from({ length: max / 20 + 1 }, (_, i) => i * 20)

  return (
    <Card className="flex flex-col">
      <CardHeader title="Current vs Target">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted sm:gap-4 sm:text-xs">
          <Key className="bg-faint" label="Current" />
          <Key className="bg-negative" label="Above target" />
          <Key className="bg-ink" label="Target" />
        </div>
      </CardHeader>

      <div className="flex flex-1 flex-col justify-between px-4 pb-4 pt-3 sm:px-5">
        <ul className="flex flex-col">
          {rows.map((row) => (
            <li
              key={row.netuid}
              className="grid min-h-20 grid-cols-1 sm:grid-cols-[148px_minmax(0,1fr)] sm:gap-x-4"
            >
              <div className="flex items-center justify-between gap-2 py-2 sm:flex-col sm:items-start sm:justify-center">
                <SubnetName netuid={row.netuid} className="text-sm" />
                <DriftTag row={row} />
              </div>
              <div className="relative flex flex-col justify-center gap-1.5 py-3">
                <Gridlines ticks={ticks} max={max} />
                <Bar label="Current" pct={row.currentPct} max={max} above={Math.max(0, row.driftPct)} />
                <Bar label="Target" pct={row.targetPct} max={max} />
              </div>
            </li>
          ))}
        </ul>

        <div className="sm:ml-41" aria-hidden="true">
          <div className="relative mr-13 h-5 font-mono text-[11px] text-muted">
            {ticks.map((tick) => (
              <span key={tick} className="absolute top-1 -translate-x-1/2 first:translate-x-0" style={{ left: `${(tick / max) * 100}%` }}>
                {tick}%
              </span>
            ))}
          </div>
        </div>
      </div>
    </Card>
  )
}

function Bar({ label, pct, max, above }: { label: string; pct: number; max: number; above?: number }) {
  const isCurrent = above !== undefined
  const width = (value: number) => ({ width: `${(value / max) * 100}%` })
  return (
    <div className="relative flex items-center">
      <div className="flex h-3 min-w-0 flex-1 overflow-hidden rounded-r-sm">
        <span
          className={`h-full transition-[width] duration-150 ease-out ${isCurrent ? 'bg-faint' : 'bg-ink'}`}
          style={width(pct - (above ?? 0))}
        />
        {isCurrent && (
          <span className="h-full bg-negative transition-[width] duration-150 ease-out" style={width(above)} />
        )}
      </div>
      <span className={`w-13 shrink-0 text-right font-mono text-xs ${isCurrent ? 'text-muted' : 'text-ink'}`}>
        <span className="sr-only">{label} </span>
        {pct.toFixed(1)}%
      </span>
    </div>
  )
}

function DriftTag({ row }: { row: DriftRow }) {
  if (!row.hasStake) return <Pill>No stake</Pill>
  if (!isDrifted(row)) return <Pill>{row.targetPct === 0 ? 'No target yet' : 'On target'}</Pill>
  const over = row.driftPct > 0
  return (
    <Pill tone={over ? 'negative' : 'neutral'} className={over ? undefined : 'text-ink'}>
      {over ? 'Overweight' : 'Underweight'} {formatSigned(row.driftPct, 1)}
    </Pill>
  )
}

function Gridlines({ ticks, max }: { ticks: number[]; max: number }) {
  return (
    <div className="absolute inset-y-0 left-0 right-13" aria-hidden="true">
      {ticks.map((tick) => (
        <span key={tick} className="absolute inset-y-0 w-px bg-line" style={{ left: `${(tick / max) * 100}%` }} />
      ))}
    </div>
  )
}

function Key({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={`h-2 w-3 rounded-[2px] ${className}`} aria-hidden="true" />
      {label}
    </span>
  )
}
