import React, { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'

import { useTaoRoute } from '../../context/TaoRouteContext'
import { cn } from '../../lib/cn'
import { isTouch } from '../../lib/touch'
import { LockedPill } from '../ui/Pill'
import { SubnetLogo } from '../ui/SubnetLogo'
import { formatNumber, formatTao, subnetLabel } from '../../lib/format'
import type { Subnet } from '../../data/mockData'

/** Every typed word must appear, so "sn64", "64" and "64 chutes" all find SN64 Chutes. */
export function matchesSubnet(subnet: Subnet, query: string) {
  const haystack = subnetLabel(subnet).toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word))
}

/** The netuid when a search is just a number, such as "44" or "SN44". That subnet belongs above SN440. */
export function exactNetuid(query: string) {
  const match = /^\s*(?:sn\s*)?(\d+)\s*$/i.exec(query)
  return match ? Number(match[1]) : null
}

type ListProps = {
  subnets: Subnet[]
  /** Shown, but not selectable, when a search matches them. */
  locked?: Subnet[]
  selected?: number
  /** What the wallet has staked, in TAO. Those subnets come first and show the amount. */
  staked?: Record<number, number>
  onPick: (netuid: number) => void
  onClose: () => void
  className?: string
}

/** A searchable list of subnets, in a popover. Arrow keys move, Enter picks, Escape closes. */
export function SubnetList({ subnets, locked = [], selected, staked, onPick, onClose, className }: ListProps) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  const exact = exactNetuid(query)
  const held = (subnet: Subnet) => staked?.[subnet.netuid] ?? 0
  const found = subnets
    .filter((subnet) => matchesSubnet(subnet, query))
    .sort(
      (a, b) =>
        Number(b.netuid === exact) - Number(a.netuid === exact) || held(b) - held(a) || b.liquidityTao - a.liquidityTao
    )
  const foundLocked = query.trim() ? locked.filter((subnet) => matchesSubnet(subnet, query)) : []
  const current = Math.min(active, Math.max(0, found.length - 1))

  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      // The trigger closes the list itself, so it is not "outside".
      if (!box.current?.parentElement?.contains(event.target as Node)) onClose()
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [onClose])

  useEffect(() => {
    list.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' })
  }, [current, query])

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step) {
      event.preventDefault()
      setActive(Math.min(found.length - 1, Math.max(0, current + step)))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (found[current]) onPick(found[current].netuid)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    } else if (event.key === 'Tab') {
      onClose()
    }
  }

  return (
    <div
      ref={box}
      // Typing here is not a change to the form around it.
      onChange={(event) => event.stopPropagation()}
      className={cn('absolute inset-x-0 z-30 overflow-hidden rounded-lg border border-line-strong bg-raised', className)}
    >
      <div className="relative border-b border-line">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          autoFocus={!isTouch()}
          role="combobox"
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={found[current] && `${id}-${found[current].netuid}`}
          aria-label="Search subnets"
          placeholder="Search by name or number"
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          className="h-11 w-full bg-transparent pl-9 pr-3 text-sm text-ink outline-none placeholder:text-faint"
        />
      </div>
      <ul ref={list} id={`${id}-list`} role="listbox" aria-label="Subnets" className="flex max-h-72 flex-col overflow-y-auto py-1">
        {found.map((subnet, i) => (
          <li
            key={subnet.netuid}
            id={`${id}-${subnet.netuid}`}
            role="option"
            aria-selected={subnet.netuid === selected}
            data-active={i === current ? '' : undefined}
            onClick={() => onPick(subnet.netuid)}
            onPointerMove={() => i !== current && setActive(i)}
            className={cn('flex shrink-0 cursor-pointer items-center gap-2.5 px-3 py-1.5 text-sm', i === current && 'bg-control')}
          >
            <SubnetLogo subnet={subnet} />
            <span className="mr-auto min-w-0 truncate">
              <span className={subnet.name ? 'text-muted' : 'text-ink'}>SN{subnet.netuid}</span>{' '}
              <span className="font-medium text-ink">{subnet.name}</span>
            </span>
            <span className="shrink-0 pl-2 text-[13px] tabular-nums text-muted">
              {held(subnet) > 0 ? (
                <span className="text-ink">{formatTao(held(subnet))} staked</span>
              ) : (
                `${formatNumber(subnet.liquidityTao)} TAO deep`
              )}
            </span>
          </li>
        ))}
        {foundLocked.map((subnet) => (
          <li
            key={subnet.netuid}
            role="option"
            aria-selected={false}
            aria-disabled="true"
            className={cn('flex shrink-0 items-center gap-2.5 px-3 py-1.5 text-sm text-muted', subnet.netuid === exact && 'order-first')}
          >
            <SubnetLogo subnet={subnet} className="opacity-60" />
            <span className="mr-auto min-w-0 truncate">{subnetLabel(subnet)}</span>
            <LockedPill />
          </li>
        ))}
      </ul>
      {found.length + foundLocked.length === 0 && <p className="px-3 pb-4 pt-2 text-sm text-muted">No subnet matches “{query.trim()}”.</p>}
    </div>
  )
}

/** A form field for choosing one subnet out of all of them. */
export function SubnetPicker({
  id,
  value,
  staked,
  onChange,
}: {
  id: string
  value: number
  staked?: Record<number, number>
  onChange: (netuid: number) => void
}) {
  const { subnets, lockedSubnets, getSubnet } = useTaoRoute()
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const close = React.useCallback(() => setOpen(false), [])

  return (
    <div className="relative">
      <button
        ref={trigger}
        id={id}
        type="button"
        data-netuid={value}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-10 w-full items-center justify-between gap-3 rounded-lg border border-line bg-raised px-3 text-left text-sm font-medium text-ink transition-[border-color] duration-150 ease-out hover:border-line-strong"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <SubnetLogo subnet={getSubnet(value)} className="size-5" />
          <span className="truncate">{subnetLabel(getSubnet(value))}</span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden="true" />
      </button>
      {open && (
        <SubnetList
          subnets={subnets}
          locked={lockedSubnets}
          selected={value}
          staked={staked}
          className="top-full mt-1.5"
          onClose={close}
          onPick={(netuid) => {
            setOpen(false)
            trigger.current?.focus()
            if (netuid !== value) onChange(netuid)
          }}
        />
      )}
    </div>
  )
}
