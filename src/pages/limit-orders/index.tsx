import React from 'react'

import { AppShell } from '../../components/layout/AppShell'
import { useTaoRoute } from '../../context/TaoRouteContext'
import type { Watcher, WatcherKind } from '../../data/mockData'
import type { AppScreenProps } from '../../types/routes'

import { ActiveWatchers } from './components/ActiveWatchers'
import { CreateWatcher } from './components/CreateWatcher'

type Props = Partial<typeof args> & AppScreenProps

/** Route: /app/limits */
export default function LimitOrders(props: Props) {
  const { orderType, network = 'testnet', onNetworkChange, trade, onNavigate } = { ...args, ...props }
  const { watchers, createWatcher, toggleWatcher, deleteWatcher } = useTaoRoute()

  const activeWatchers = watchers.filter((w) => w.status === 'watching' || w.status === 'paused')

  const handleWatchersChange: React.Dispatch<React.SetStateAction<Watcher[]>> = (updater) => {
    const next = typeof updater === 'function' ? updater(activeWatchers) : updater
    const prevIds = new Set(activeWatchers.map((w) => w.id))
    const nextIds = new Set(next.map((w) => w.id))
    for (const prev of activeWatchers) {
      if (!nextIds.has(prev.id)) {
        void deleteWatcher(prev.id)
      } else {
        const updated = next.find((w) => w.id === prev.id)
        if (updated && updated.status !== prev.status) {
          void toggleWatcher(prev.id, updated.status)
        }
      }
    }
    // Support Undo after Cancel by re-creating the watcher on the backend
    for (const added of next) {
      if (!prevIds.has(added.id)) {
        void createWatcher({
          kind: added.kind,
          netuid: added.netuid,
          targetPrice: added.targetPrice,
          amountTao: added.amountTao,
          maxSlippagePct: added.maxSlippagePct,
          executionMode: added.executionMode ?? 'twap',
          hotkeySs58: added.hotkeySs58 ?? undefined,
          dryRun: added.dryRun,
        })
      }
    }
  }

  return (
    <AppShell
      route="/app/limits"
      title="Limit Orders"
      description="Choose a price. Lexeme watches for it and sends your order when it gets there."
      network={network}
      onNetworkChange={onNetworkChange}
      onNavigate={onNavigate}
    >
      <div className="grid grid-cols-1 items-start gap-x-16 gap-y-12 lg:grid-cols-[360px_minmax(0,1fr)]">
        <CreateWatcher
          key={`${trade?.watcherKind ?? orderType}-${trade?.netuid ?? ''}`}
          initialKind={(trade?.watcherKind ?? orderType) as WatcherKind}
          trade={trade}
          network={network}
          onCreate={createWatcher}
        />
        <ActiveWatchers watchers={activeWatchers} onChange={handleWatchersChange} />
      </div>
    </AppShell>
  )
}

export const args = {
  state: 'active',
  orderType: 'limit-stake',
}

export const argTypes = {
  state: { control: 'radio', options: ['active', 'empty'] },
  orderType: { control: 'select', options: ['limit-stake', 'take-profit', 'stop-loss'] },
}
