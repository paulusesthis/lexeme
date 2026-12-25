import React from 'react'

import { useTaoRoute } from '../../context/TaoRouteContext'
import { cn } from '../../lib/cn'

import { SubnetLogo } from './SubnetLogo'

/** "SN8 Vanta", using the name set on-chain. Unnamed subnets show just "SN8". `name` overrides it for examples; `logo` adds the logo. */
export function SubnetName({
  netuid,
  name,
  logo,
  className,
}: {
  netuid: number
  name?: string
  logo?: boolean
  className?: string
}) {
  const { getSubnet } = useTaoRoute()
  const shown = name ?? getSubnet(netuid).name
  const label = (
    <span className={cn('inline-flex items-baseline gap-2 whitespace-nowrap font-medium text-ink', logo ? 'min-w-0' : className)}>
      <span className={cn('font-mono', shown && 'text-[0.92em] font-normal text-muted')}>SN{netuid}</span>
      <span className="truncate">{shown}</span>
    </span>
  )
  if (!logo) return label
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <SubnetLogo subnet={getSubnet(netuid)} />
      {label}
    </span>
  )
}
