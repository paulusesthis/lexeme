import React from 'react'

import { useTaoRoute } from '../../../context/TaoRouteContext'
import { cn } from '../../../lib/cn'

/** Whether the page is showing live testnet data right now. */
export function ChainStatus({ className }: { className?: string }) {
  const { chainConnected, backendOnline } = useTaoRoute()
  return (
    <div className={cn('inline-flex items-center gap-2 text-xs', className)}>
      <span
        className={cn('size-1.5 rounded-full', chainConnected ? 'bg-positive' : backendOnline ? 'bg-white/50' : 'bg-white/20')}
        aria-hidden="true"
      />
      <span className="text-muted">
        {chainConnected ? 'Connected to testnet' : backendOnline ? 'Testnet unreachable' : 'Offline'}
      </span>
    </div>
  )
}
