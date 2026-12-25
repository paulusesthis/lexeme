import React from 'react'

import { useTaoRoute } from '../../../context/TaoRouteContext'
import type { Navigate } from '../../../types/routes'
import { WatcherList } from '../../limit-orders/components/WatcherList'

import { PreviewEmpty } from './PreviewEmpty'

export function LimitsPreview({ onNavigate }: { onNavigate?: Navigate }) {
  const { watchers } = useTaoRoute()
  const active = watchers.filter((w) => w.status === 'watching' || w.status === 'paused').slice(0, 4)

  if (active.length === 0) {
    return (
      <PreviewEmpty action="Create a watcher" onClick={() => onNavigate?.('/app/limits')}>
        No price watchers yet. Choose a price and Lexeme sends your order when it gets there.
      </PreviewEmpty>
    )
  }
  return (
    <WatcherList
      watchers={active}
      className="px-4 sm:px-5"
      onOpen={({ netuid, amountTao }) => onNavigate?.('/app/limits', { netuid, amountTao })}
    />
  )
}
