import React, { useEffect, useId, useRef, useState } from 'react'
import { Info } from 'lucide-react'

type Props = {
  /** What is being explained, for screen readers: "price limit" → "About price limit". */
  about: string
  children: React.ReactNode
}

/**
 * A small info icon that explains a setting on hover, keyboard focus or tap.
 * The text opens above the nearest positioned parent, at its full width, so it never runs off a phone screen.
 */
export function InfoTip({ about, children }: Props) {
  const id = useId()
  const root = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <span
      ref={root}
      className="inline-flex"
      onPointerEnter={(event) => event.pointerType === 'mouse' && setOpen(true)}
      onPointerLeave={(event) => event.pointerType === 'mouse' && setOpen(false)}
    >
      <button
        type="button"
        aria-label={`About ${about}`}
        aria-describedby={open ? id : undefined}
        // A tap opens and closes it. A mouse has already opened it by hovering.
        onPointerUp={(event) => event.pointerType !== 'mouse' && setOpen(!open)}
        onFocus={(event) => event.currentTarget.matches(':focus-visible') && setOpen(true)}
        onBlur={() => setOpen(false)}
        // The padding makes it large enough to tap without moving what is around it.
        className="relative z-10 -m-2.5 grid place-items-center rounded-full p-2.5 text-faint transition-[color] duration-150 ease-out hover:text-ink"
      >
        <Info className="size-3.5" aria-hidden="true" />
      </button>
      {open && (
        <span id={id} role="tooltip" className="absolute inset-x-0 bottom-full z-30 block pb-2">
          <span className="block space-y-2 rounded-lg border border-line-strong bg-raised p-3 text-pretty text-[13px] font-normal leading-5 text-muted">
            {children}
          </span>
        </span>
      )}
    </span>
  )
}
