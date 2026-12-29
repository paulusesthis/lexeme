import React, { useEffect, useRef } from 'react'

import { cn } from '../../lib/cn'

type Props = {
  open: boolean
  onClose: () => void
  /** The id of the heading inside. */
  labelledBy: string
  className?: string
  children: React.ReactNode
}

/** A window over the page. Escape and a click outside close it. */
export function Dialog({ open, onClose, labelledBy, className, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal()
    if (!open) dialog.current?.close()
  }, [open])

  return (
    <dialog
      ref={dialog}
      aria-labelledby={labelledBy}
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className={cn(
        'm-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[440px] scale-[0.96] overflow-y-auto rounded-2xl border border-line-strong bg-raised p-0 text-ink opacity-0 transition-[opacity,scale,display,overlay] transition-discrete duration-200 ease-out backdrop:bg-canvas/80 open:scale-100 open:opacity-100 starting:open:scale-[0.96] starting:open:opacity-0',
        className
      )}
    >
      {children}
    </dialog>
  )
}
