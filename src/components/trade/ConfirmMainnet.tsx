import React, { useEffect, useRef, useState } from 'react'

import { Button } from '../ui/Button'

export type MainnetOrder = {
  title: string
  /** What the order does, line by line. */
  rows: [label: string, value: string][]
  /** What happens after pressing the button, if it is not sent right away. */
  note?: string
  action: string
  /** Sends exactly what the rows say, even if prices or balances behind the dialog have changed since. */
  send: () => void
}

/** The last stop before an order that uses real TAO. */
export function ConfirmMainnet({ order, onClose }: { order: MainnetOrder | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  // The last order stays while the dialog fades out, so it does not empty first.
  const [shown, setShown] = useState(order)
  if (order && order !== shown) setShown(order)

  useEffect(() => {
    if (order && !dialog.current?.open) dialog.current?.showModal()
    if (!order) dialog.current?.close()
  }, [order])

  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-mainnet-title"
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[440px] scale-[0.96] overflow-y-auto rounded-2xl border border-line-strong bg-raised p-0 text-ink opacity-0 transition-[opacity,scale,display,overlay] transition-discrete duration-200 ease-out backdrop:bg-canvas/80 open:scale-100 open:opacity-100 starting:open:scale-[0.96] starting:open:opacity-0"
    >
      {shown && (
        <div className="p-5 sm:p-6">
          <h2 id="confirm-mainnet-title" className="text-lg font-semibold tracking-tight">
            {shown.title}
          </h2>
          <p className="mt-1.5 text-pretty text-sm leading-relaxed text-amber-200">
            This uses real TAO on Bittensor mainnet, and a trade that has gone through cannot be undone.
          </p>
          <dl className="mt-5 divide-y divide-line border-y border-line text-sm">
            {shown.rows.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-6 py-2.5">
                <dt className="shrink-0 text-muted">{label}</dt>
                <dd className="min-w-0 break-words text-right tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-pretty text-[13px] leading-relaxed text-muted">
            {shown.note && `${shown.note} `}
            Lexeme has not been tested with real mainnet orders yet, so start with a small amount.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <Button className="h-10 max-sm:flex-1" autoFocus onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              className="h-10 max-sm:flex-1"
              // Nothing to press again while it fades out.
              disabled={!order}
              onClick={() => {
                order?.send()
                onClose()
              }}
            >
              {shown.action}
            </Button>
          </div>
        </div>
      )}
    </dialog>
  )
}
