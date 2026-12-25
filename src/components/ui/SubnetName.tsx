import React from 'react'

import { useTaoRoute } from '../../context/TaoRouteContext'
import { cn } from '../../lib/cn'

/** "SN8 Vanta", using the name set on-chain. Unnamed subnets show just "SN8". `name` overrides it for examples. */
export function SubnetName({ netuid, name, className }: { netuid: number; name?: string; className?: string }) {
  const { getSubnet } = useTaoRoute()
  const shown = name ?? getSubnet(netuid).name
  return (
    <span className={cn('inline-flex items-baseline gap-2 whitespace-nowrap font-medium text-ink', className)}>
      <span className={cn('font-mono', shown && 'text-[0.92em] font-normal text-muted')}>SN{netuid}</span>
      <span className="truncate">{shown}</span>
    </span>
  )
}
