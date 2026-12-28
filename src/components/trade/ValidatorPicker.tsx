import React, { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'

import { api, type ValidatorResponse } from '../../lib/api'
import { cn } from '../../lib/cn'
import { isTouch } from '../../lib/touch'
import { formatPct } from '../../lib/format'
import type { NetworkId } from '../../data/mockData'
import { LogoLoader } from '../ui/LogoLoader'

type Loaded = { key: string; list: ValidatorResponse[] | null }

/** Lists already read, so flicking between subnets does not ask again. The backend keeps them for as long. */
const saved = new Map<string, { at: number; list: ValidatorResponse[] }>()
const KEEP_MS = 5 * 60_000

const reading = new Map<string, Promise<ValidatorResponse[]>>()

/** Who can be staked with on a subnet, recommended first. Asks once, however many want to know. */
export function readValidators(netuid: number, network: NetworkId): Promise<ValidatorResponse[]> {
  const key = `${network}:${netuid}`
  const known = saved.get(key)
  if (known && Date.now() - known.at < KEEP_MS) return Promise.resolve(known.list)
  const read =
    reading.get(key) ??
    api
      .getValidators(netuid, network)
      .then((list) => {
        saved.set(key, { at: Date.now(), list })
        return list
      })
      .finally(() => reading.delete(key))
  reading.set(key, read)
  return read
}

/** `readValidators` for a component. `list` is null if they could not be read. */
export function useValidators(netuid: number, network: NetworkId) {
  const key = `${network}:${netuid}`
  const fresh = saved.get(key)
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    const known = saved.get(key)
    if (known && Date.now() - known.at < KEEP_MS) return
    let ignore = false
    readValidators(netuid, network).then(
      (list) => !ignore && setLoaded({ key, list }),
      () => !ignore && setLoaded({ key, list: null })
    )
    return () => {
      ignore = true
    }
  }, [key, netuid, network])

  if (loaded?.key === key) return { loading: false, list: loaded.list }
  return fresh ? { loading: false, list: fresh.list } : { loading: true, list: null }
}

/** Anything short of a full week of payouts. Empty when there is nothing to point out. */
function record({ apyDays, daysPaid }: ValidatorResponse) {
  if (apyDays === 0) return 'Latest payout only'
  if (daysPaid !== null && daysPaid < apyDays) return `Paid ${daysPaid} of ${apyDays} days`
  return apyDays < 7 ? `${apyDays} ${apyDays === 1 ? 'day' : 'days'} of history` : ''
}

export const shortKey = (hotkey: string) => `${hotkey.slice(0, 6)}…${hotkey.slice(-4)}`

type Props = {
  id: string
  netuid: number
  network: NetworkId
  /** The hotkey the user chose. Null leaves it to Lexeme. */
  value: string | null
  onChange: (hotkey: string | null) => void
  /** Open the list in the page instead of over it, for use inside a dialog. */
  inline?: boolean
  /** The validator the stake is with now, when moving it. Listed to compare with, but not a choice. */
  current?: string
}

/** Who the stake goes to. Starts on the recommended validator and says what each one pays. */
export function ValidatorPicker({ id, netuid, network, value, onChange, inline, current }: Props) {
  const { loading, list } = useValidators(netuid, network)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  // What is shown must be what is sent, so drop a choice that has stopped paying.
  const gone = value !== null && !!list && !list.some((v) => v.hotkey === value)
  useEffect(() => {
    if (gone) onChange(null)
  }, [gone, onChange])

  useEffect(() => setOpen(false), [netuid, network])
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  if (loading) {
    return (
      <p className="flex h-10 items-center gap-2.5 rounded-lg border border-line px-3 text-sm text-muted" role="status">
        <LogoLoader mono className="size-4" />
        Finding the best validator
      </p>
    )
  }
  if (!list) {
    return (
      <p className="text-[13px] leading-5 text-muted">
        Validators could not be loaded. Lexeme checks again before staking, and a live order will not start without one.
      </p>
    )
  }
  if (list.length === 0) {
    return (
      <p className="text-pretty text-[13px] leading-5 text-amber-200">
        No validator on this subnet is paying stakers right now, so stake here may earn nothing.
      </p>
    )
  }

  const picked = list.find((v) => v.hotkey === value) ?? list[0]
  const shown = picked.hotkey === current ? null : picked // Already with the recommended one, so nothing is suggested
  return (
    <div ref={box} className="relative">
      <button
        ref={trigger}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-10 w-full items-center gap-3 rounded-lg border border-line bg-raised px-3 text-left text-sm font-medium text-ink transition-[border-color] duration-150 ease-out hover:border-line-strong"
      >
        {shown ? (
          <>
            <span className="min-w-0 truncate">{shown.name || shortKey(shown.hotkey)}</span>
            <span className="ml-auto shrink-0 text-[13px] font-normal tabular-nums text-muted">
              {formatPct(shown.netApy)} net APY
            </span>
          </>
        ) : (
          <span className="mr-auto font-normal text-muted">Choose another validator</span>
        )}
        <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden="true" />
      </button>
      {open && (
        <ValidatorList
          list={list}
          selected={shown?.hotkey}
          current={current}
          inline={inline}
          onClose={() => {
            setOpen(false)
            trigger.current?.focus()
          }}
          onPick={(validator) => {
            // Choosing the recommended one means "keep choosing for me", so it stays right if the best changes.
            onChange(validator.recommended ? null : validator.hotkey)
            setOpen(false)
            trigger.current?.focus()
          }}
        />
      )}
    </div>
  )
}

function ValidatorList({
  list,
  selected,
  current: currentHotkey,
  inline,
  onPick,
  onClose,
}: {
  list: ValidatorResponse[]
  selected?: string
  current?: string
  inline?: boolean
  onPick: (validator: ValidatorResponse) => void
  onClose: () => void
}) {
  const id = useId()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const items = useRef<HTMLUListElement>(null)
  const words = query.toLowerCase().split(/\s+/)
  const found = list.filter((v) => words.every((word) => `${v.name} ${v.hotkey}`.toLowerCase().includes(word)))
  const isCurrent = (v: ValidatorResponse) => v.hotkey === currentHotkey
  /** The nearest row from here that can be picked, or `from` if there is none that way. */
  const nextFrom = (index: number, step: number, from: number) => {
    while (found[index] && isCurrent(found[index])) index += step
    return found[index] ? index : from
  }
  const current = nextFrom(Math.min(active, Math.max(0, found.length - 1)), 1, -1)

  useEffect(() => {
    items.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' })
  }, [current, query])

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step) setActive(nextFrom(current + step, step, current))
    else if (event.key === 'Enter') found[current] && onPick(found[current])
    else if (event.key === 'Escape') onClose()
    else return
    event.preventDefault()
  }

  return (
    <div
      onChange={(event) => event.stopPropagation()}
      className={cn(
        'mt-1.5 overflow-hidden rounded-lg border border-line-strong bg-raised',
        !inline && 'absolute inset-x-0 top-full z-30'
      )}
    >
      <div className="relative border-b border-line">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
        <input
          autoFocus={!isTouch()}
          role="combobox"
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={found[current] && `${id}-${found[current].hotkey}`}
          aria-label="Search validators"
          placeholder="Search by name or hotkey"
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
      <ul ref={items} id={`${id}-list`} role="listbox" aria-label="Validators" className="max-h-72 overflow-y-auto py-1">
        {found.map((v, i) => (
          <li
            key={v.hotkey}
            id={`${id}-${v.hotkey}`}
            role="option"
            aria-selected={v.hotkey === selected}
            aria-disabled={isCurrent(v) || undefined}
            data-active={i === current ? '' : undefined}
            onClick={() => !isCurrent(v) && onPick(v)}
            onPointerMove={() => i !== current && !isCurrent(v) && setActive(i)}
            className={cn(
              'flex items-center justify-between gap-4 px-3 py-2',
              isCurrent(v) ? 'cursor-default opacity-55' : 'cursor-pointer',
              i === current && 'bg-control'
            )}
          >
            <span className="min-w-0">
              <span className="flex items-baseline gap-2 text-sm">
                <span className="truncate font-medium text-ink">{v.name || 'No name'}</span>
                {isCurrent(v) ? (
                  <span className="shrink-0 text-[12px] text-ink">Current</span>
                ) : (
                  v.recommended && <span className="shrink-0 text-[12px] text-accent-soft">Recommended</span>
                )}
              </span>
              {/* Names are self-chosen, so the hotkey is always here to check. */}
              <span className="mt-0.5 block text-[12px] tabular-nums text-faint" title={v.hotkey}>
                {shortKey(v.hotkey)}
              </span>
              {record(v) && <span className="mt-0.5 block text-[12px] text-amber-200">{record(v)}</span>}
            </span>
            <span className="shrink-0 text-right text-[13px] tabular-nums">
              <span className="text-ink">{formatPct(v.netApy)}</span>
              <span className="mt-0.5 block text-[12px] text-faint">
                {v.sharePct < 0.1 ? 'under 0.1' : v.sharePct.toFixed(1)}% share
              </span>
            </span>
          </li>
        ))}
      </ul>
      {found.length === 0 && <p className="px-3 pb-4 pt-2 text-sm text-muted">No validator matches “{query.trim()}”.</p>}
      <p className="border-t border-line px-3 py-2.5 text-pretty text-[12px] leading-[1.45] text-faint">
        Share is how much of this subnet’s stake is with them. Net APY is what stakers earned over the last 7 days,
        after the validator’s take, as a yearly rate.
      </p>
    </div>
  )
}
