import React, { useState } from 'react'

import { cn } from '../../lib/cn'
import type { Subnet } from '../../data/mockData'

/** Links that already failed, so a broken logo is not requested again every time a row appears. */
const broken = new Set<string>()

/**
 * A subnet's logo, from the link its owner set on-chain. A letter tile stands in until it loads, and stays
 * if there is none or the link is dead. These are other people's servers, so images load only when scrolled
 * to and without saying which page asked.
 */
export function SubnetLogo({ subnet, className }: { subnet: Pick<Subnet, 'name' | 'logoUrl'>; className?: string }) {
  const url = subnet.logoUrl
  const [loaded, setLoaded] = useState<string | null>(null)
  const [, setFailed] = useState<string | null>(null)
  const usable = url && !broken.has(url)
  const shown = usable && loaded === url

  return (
    <span
      className={cn(
        'relative grid size-6 shrink-0 select-none place-items-center overflow-hidden rounded-md text-[11px] font-medium leading-none text-muted',
        // Logos come in black and in white, both often see-through. A mid grey keeps either readable.
        shown ? 'bg-[#3f3f46]' : 'bg-control',
        className
      )}
      aria-hidden="true"
    >
      {!shown && (Array.from(subnet.name)[0]?.toUpperCase() ?? 'α')}
      {usable && (
        <img
          key={url}
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          draggable={false}
          onLoad={() => setLoaded(url)}
          onError={() => {
            broken.add(url)
            setFailed(url)
          }}
          className={cn(
            'absolute inset-0 size-full object-contain transition-opacity duration-200 ease-out',
            shown ? 'opacity-100' : 'opacity-0'
          )}
        />
      )}
    </span>
  )
}
