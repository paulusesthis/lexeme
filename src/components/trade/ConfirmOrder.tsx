import React, { useState } from 'react'

import { useTaoRoute } from '../../context/TaoRouteContext'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'

export type OrderToConfirm = {
  title: string
  /** What the order does, line by line. */
  rows: [label: string, value: string][]
  /** What happens after pressing the button, or what a row means. */
  note?: string
  action: string
  /** Sends exactly what the rows say, even if prices or balances behind the dialog have changed since. */
  send: () => void
}

/** The last stop before any order. It always says which kind of TAO is about to be used. */
export function ConfirmOrder({ order, onClose }: { order: OrderToConfirm | null; onClose: () => void }) {
  const { wallet, realTao } = useTaoRoute()
  // The last order stays while the dialog fades out, so it does not empty first.
  const [shown, setShown] = useState(order)
  if (order && order !== shown) setShown(order)

  const note = [shown?.note, realTao && 'Lexeme has not been tested with real mainnet orders yet, so start with a small amount.']
    .filter(Boolean)
    .join(' ')

  return (
    <Dialog open={order !== null} onClose={onClose} labelledBy="confirm-order-title">
      {shown && (
        <div className="p-5 sm:p-6">
          <h2 id="confirm-order-title" className="text-lg font-semibold tracking-tight">
            {shown.title}
          </h2>
          {realTao ? (
            <p className="mt-1.5 text-pretty text-sm leading-relaxed text-amber-200">
              This uses real TAO on Bittensor mainnet, and a trade that has gone through cannot be undone.
            </p>
          ) : (
            <p className="mt-1.5 text-pretty text-sm leading-relaxed text-muted">
              {wallet.mode === 'sandbox' ? 'This uses play money from your sandbox.' : 'This uses testnet TAO, which has no real value.'}
            </p>
          )}
          <dl className="mt-5 divide-y divide-line border-y border-line text-sm">
            {wallet.mode === 'local' && <Row label="Wallet" value={`${wallet.walletName} (${wallet.address})`} />}
            {shown.rows.map(([label, value]) => (
              <Row key={label} label={label} value={value} />
            ))}
          </dl>
          {note && <p className="mt-4 text-pretty text-[13px] leading-relaxed text-muted">{note}</p>}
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
    </Dialog>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-6 py-2.5">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-right tabular-nums">{value}</dd>
    </div>
  )
}
