import React from 'react'

import { useTaoRoute } from '../../context/TaoRouteContext'
import { cn } from '../../lib/cn'

/** "SN1 Apex", using live subnet names from context everywhere a subnet is named. */
export function SubnetName({ netuid, className }: { netuid: number; className?: string }) {
  const { getSubnet } = useTaoRoute()
  return (
    <span className={cn('inline-flex items-baseline gap-2 whitespace-nowrap font-medium text-ink', className)}>
      <span className="font-mono text-[0.92em] font-normal text-muted">SN{netuid}</span>
      {getSubnet(netuid).name}
    </span>
  )
}
