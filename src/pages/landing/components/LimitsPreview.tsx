import React from 'react'

import { Pill } from '../../../components/ui/Pill'
import { SubnetName } from '../../../components/ui/SubnetName'
import { Table, Td, Th, Tr } from '../../../components/ui/Table'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { cn } from '../../../lib/cn'
import { formatNumber } from '../../../lib/format'
import type { Watcher, WatcherKind } from '../../../data/mockData'
import type { Navigate } from '../../../types/routes'

import { RowLink } from './RowLink'

export function LimitsPreview({ onNavigate }: { onNavigate?: Navigate }) {
  const { watchers, getSubnet } = useTaoRoute()
  const distancePct = ({ netuid, targetPrice }: Watcher) =>
    Math.abs(targetPrice / Math.max(getSubnet(netuid).alphaPrice, 1e-8) - 1) * 100
  const activeWatchers = watchers.filter((w) => w.status === 'watching' || w.status === 'paused')
  const nearestFirst = [...activeWatchers].sort((a, b) => distancePct(a) - distancePct(b)).slice(0, 5)

  if (nearestFirst.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-5 py-14 text-center">
        <p className="text-sm text-muted">No active price watchers yet.</p>
        <RowLink label="Create watcher" onClick={() => onNavigate?.('/app/limits')}>
          Create watcher
        </RowLink>
      </div>
    )
  }

  return (
    <Table>
      <thead>
        <tr>
          <Th>Subnet</Th>
          <Th>Order</Th>
          <Th numeric className="hidden md:table-cell">
            Alpha Price
          </Th>
          <Th numeric className="hidden md:table-cell">
            Target Price
          </Th>
          <Th className="w-[30%] md:pl-10">Distance</Th>
          <Th className="hidden sm:table-cell">
            <span className="sr-only">Action</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {nearestFirst.map((watcher) => {
          const open = () => onNavigate?.('/app/limits', { netuid: watcher.netuid, amountTao: watcher.amountTao })
          const { label, tone, bar } = kinds[watcher.kind]
          const pct = distancePct(watcher)
          const paused = watcher.status === 'paused'
          return (
            <Tr key={watcher.id} onClick={open}>
              <Td className="h-15">
                <SubnetName netuid={watcher.netuid} className="max-sm:flex-col max-sm:gap-0" />
              </Td>
              <Td>
                <Pill tone={tone}>{label}</Pill>
              </Td>
              <Td numeric className="hidden text-muted md:table-cell">
                {formatNumber(getSubnet(watcher.netuid).alphaPrice, 4)}
              </Td>
              <Td numeric className="hidden md:table-cell">
                {formatNumber(watcher.targetPrice, 4)}
              </Td>
              <Td className="md:pl-10">
                <div className="flex items-center gap-3">
                  <span className="hidden h-1 flex-1 overflow-hidden rounded-full bg-control-hover sm:block">
                    <span
                      className={cn('block h-full rounded-full', paused ? 'bg-faint' : bar)}
                      style={{ width: `${Math.max(0, 100 - pct * 4)}%` }}
                    />
                  </span>
                  <span className={cn('w-12 text-right font-mono text-[13px] max-sm:ml-auto', paused && 'text-muted')}>
                    {pct.toFixed(1)}%
                  </span>
                </div>
              </Td>
              <Td className="hidden text-right sm:table-cell">
                <RowLink label={`Watcher ${watcher.label}`} onClick={open}>
                  {paused ? 'Resume' : 'Manage'}
                </RowLink>
              </Td>
            </Tr>
          )
        })}
      </tbody>
    </Table>
  )
}

const kinds: Record<WatcherKind, { label: string; tone: 'neutral' | 'positive' | 'negative'; bar: string }> = {
  'limit-stake': { label: 'Limit Stake', tone: 'neutral', bar: 'bg-ink' },
  'take-profit': { label: 'Take-Profit', tone: 'positive', bar: 'bg-positive' },
  'stop-loss': { label: 'Stop-Loss', tone: 'negative', bar: 'bg-negative' },
}
