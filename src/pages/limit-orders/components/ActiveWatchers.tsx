import React, { useState } from 'react'

import { Button } from '../../../components/ui/Button'
import { Card, CardHeader } from '../../../components/ui/Card'
import { Pill } from '../../../components/ui/Pill'
import { SubnetName } from '../../../components/ui/SubnetName'
import { Table, Td, Th, Tr } from '../../../components/ui/Table'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { formatTao } from '../../../lib/format'
import type { Watcher } from '../../../data/mockData'

import { DistanceBar } from './DistanceBar'
import { formatPrice, percentToTarget, watcherKinds } from './watcherKinds'

type Props = {
  watchers: Watcher[]
  onChange: React.Dispatch<React.SetStateAction<Watcher[]>>
}

export function ActiveWatchers({ watchers, onChange }: Props) {
  const { getSubnet } = useTaoRoute()
  const [cancelled, setCancelled] = useState<Watcher | null>(null)
  const distance = (watcher: Watcher) =>
    Math.abs(percentToTarget(getSubnet(watcher.netuid).alphaPrice, watcher.targetPrice))
  const nearestFirst = [...watchers].sort((a, b) => distance(a) - distance(b))
  const paused = watchers.filter((watcher) => watcher.status === 'paused').length

  const togglePause = (id: string) =>
    onChange((current) =>
      current.map((watcher) =>
        watcher.id === id ? { ...watcher, status: watcher.status === 'paused' ? 'watching' : 'paused' } : watcher
      )
    )

  const cancel = (watcher: Watcher) => {
    onChange((current) => current.filter(({ id }) => id !== watcher.id))
    setCancelled(watcher)
  }

  const undo = () => {
    if (!cancelled) return
    onChange((current) => (current.some(({ id }) => id === cancelled.id) ? current : [...current, cancelled]))
    setCancelled(null)
  }

  const actions = (watcher: Watcher) => (
    <div className="flex justify-end gap-2">
      <Button
        size="sm"
        className="min-w-20 flex-1 xl:flex-none"
        aria-label={`${watcher.status === 'paused' ? 'Resume' : 'Pause'} watcher ${watcher.label}`}
        onClick={() => togglePause(watcher.id)}
      >
        {watcher.status === 'paused' ? 'Resume' : 'Pause'}
      </Button>
      <Button
        size="sm"
        variant="danger"
        className="flex-1 xl:flex-none"
        aria-label={`Cancel watcher ${watcher.label}`}
        onClick={() => cancel(watcher)}
      >
        Cancel
      </Button>
    </div>
  )

  return (
    <Card>
      <CardHeader title="Active Watchers">
        <div className="flex min-h-8 items-center gap-3 text-[13px] text-muted" aria-live="polite">
          {cancelled ? (
            <>
              <span>{cancelled.label} cancelled</span>
              <Button size="sm" onClick={undo}>
                Undo
              </Button>
            </>
          ) : (
            <span>
              {watchers.length - paused} watching, {paused} paused
            </span>
          )}
        </div>
      </CardHeader>

      {watchers.length === 0 ? (
        <div className="px-5 py-14 text-center">
          <p className="text-sm font-medium">No active watchers</p>
          <p className="mt-1 text-sm text-muted">Set a target price above to create your first one.</p>
        </div>
      ) : (
        <>
          <Table className="hidden xl:table">
            <thead>
              <tr>
                <Th>Type</Th>
                <Th>Subnet</Th>
                <Th numeric>Spot price</Th>
                <Th numeric>Target price</Th>
                <Th className="w-[26%] pl-8">Distance to trigger</Th>
                <Th numeric>Amount</Th>
                <Th numeric>Max slippage</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {nearestFirst.map((watcher) => (
                <Tr key={watcher.id}>
                  <Td className="h-16">
                    <KindPill watcher={watcher} />
                  </Td>
                  <Td>
                    <SubnetName netuid={watcher.netuid} />
                  </Td>
                  <Td numeric className="text-muted">
                    {formatPrice(getSubnet(watcher.netuid).alphaPrice)}
                  </Td>
                  <Td numeric>{formatPrice(watcher.targetPrice)}</Td>
                  <Td className="pl-8">
                    <DistanceBar watcher={watcher} />
                  </Td>
                  <Td numeric>{formatTao(watcher.amountTao)}</Td>
                  <Td numeric>{watcher.maxSlippagePct.toFixed(1)}%</Td>
                  <Td>{actions(watcher)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>

          <ul className="xl:hidden">
            {nearestFirst.map((watcher) => (
              <li key={watcher.id} className="flex flex-col gap-3.5 border-b border-line p-4 last:border-0 sm:gap-4 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <SubnetName netuid={watcher.netuid} />
                  <KindPill watcher={watcher} />
                </div>
                <DistanceBar watcher={watcher} />
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                  <Detail label="Spot price">{formatPrice(getSubnet(watcher.netuid).alphaPrice)}</Detail>
                  <Detail label="Target price">{formatPrice(watcher.targetPrice)}</Detail>
                  <Detail label="Amount">{formatTao(watcher.amountTao)}</Detail>
                  <Detail label="Max slippage">{watcher.maxSlippagePct.toFixed(1)}%</Detail>
                </dl>
                {actions(watcher)}
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  )
}

function KindPill({ watcher }: { watcher: Watcher }) {
  const { label, tone } = watcherKinds[watcher.kind]
  return <Pill tone={tone}>{label}</Pill>
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 font-mono text-[13px]">{children}</dd>
    </div>
  )
}
