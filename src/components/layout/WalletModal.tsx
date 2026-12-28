import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

import { useTaoRoute } from '../../context/TaoRouteContext'
import { cn } from '../../lib/cn'
import { formatTao } from '../../lib/format'
import { Button } from '../ui/Button'
import { Input } from '../ui/Field'

type Props = {
  open: boolean
  onClose: () => void
}

export function WalletModal({ open, onClose }: Props) {
  const { wallet, selectWallet, topupSandbox, unlockWallet } = useTaoRoute()
  const [copied, setCopied] = useState(false)
  const [addedFlash, setAddedFlash] = useState(false)
  const [busy, setBusy] = useState(false)
  const [passphrase, setPassphrase] = useState('')
  const [unlockError, setUnlockError] = useState('')
  const [unlocking, setUnlocking] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  // Never keep a half-typed passphrase after the window closes.
  useEffect(() => {
    if (open) return
    setPassphrase('')
    setUnlockError('')
  }, [open])

  if (!open) return null

  const choose = async (mode: 'sandbox' | 'local', name?: string) => {
    setBusy(true)
    await selectWallet(mode, name)
    setBusy(false)
  }

  const handleUnlock = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setUnlocking(true)
    setUnlockError('')
    try {
      await unlockWallet(wallet.walletName, passphrase)
      onClose()
    } catch (error) {
      setUnlockError(error instanceof Error ? error.message : 'Could not unlock this wallet.')
    }
    setPassphrase('')
    setUnlocking(false)
    setBusy(false)
  }

  const handleTopup = async () => {
    setBusy(true)
    await topupSandbox(100)
    setBusy(false)
    setAddedFlash(true)
    window.setTimeout(() => setAddedFlash(false), 1600)
  }

  const copyAddress = () => {
    void navigator.clipboard.writeText(wallet.fullAddress)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-[460px] overflow-y-auto rounded-xl border border-line-strong bg-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-6 sm:pt-6">
          <div>
            <h2 id="wallet-modal-title" className="text-[17px] sm:text-[19px] font-semibold tracking-[-0.02em] text-ink">
              Trade from
            </h2>
            <p className="mt-1 text-sm text-muted">Orders use whichever wallet is selected here.</p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="-mr-2 -mt-1 grid size-9 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-control hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>

        <ul className="mt-5 divide-y divide-line border-y border-line">
          <li>
            <Choice
              name="Sandbox"
              detail="Pretend TAO at live prices"
              selected={wallet.mode === 'sandbox'}
              disabled={busy}
              onClick={() => void choose('sandbox')}
            />
            {wallet.mode === 'sandbox' && (
              <div className="flex items-center justify-between gap-4 px-5 pb-5 pl-13 text-sm text-muted sm:px-6 sm:pl-14">
                <span className="tabular-nums">{formatTao(wallet.freeTao)} free</span>
                <Button size="sm" disabled={busy} onClick={() => void handleTopup()}>
                  {addedFlash ? 'Added 100 TAO' : 'Add 100 TAO'}
                </Button>
              </div>
            )}
          </li>

          {wallet.availableLocalWallets.map((lw) => {
            const selected = wallet.mode === 'local' && wallet.walletName === lw.name
            return (
              <li key={lw.name}>
                <Choice
                  name={lw.name}
                  detail={lw.address}
                  selected={selected}
                  disabled={busy}
                  onClick={() => void choose('local', lw.name)}
                />
                {selected && (
                  <div className="flex flex-col gap-4 px-5 pb-5 pl-13 sm:px-6 sm:pl-14">
                    <div className="flex items-start justify-between gap-4">
                      <p className="min-w-0 break-all text-[13px] leading-relaxed text-muted">{wallet.fullAddress}</p>
                      <Button size="sm" onClick={copyAddress}>
                        {copied ? 'Copied' : 'Copy'}
                      </Button>
                    </div>
                    {wallet.keyStatus === 'locked' && (
                      <form onSubmit={(event) => void handleUnlock(event)}>
                        <label htmlFor="wallet-passphrase" className="text-sm leading-relaxed text-ink">
                          Enter your passphrase so Lexeme can sign orders until the backend stops.
                        </label>
                        <div className="mt-2.5 flex gap-2">
                          <div className="flex-1">
                            <Input
                              id="wallet-passphrase"
                              type="password"
                              autoFocus
                              autoComplete="off"
                              value={passphrase}
                              aria-invalid={Boolean(unlockError)}
                              aria-describedby="wallet-unlock-error"
                              onChange={(event) => setPassphrase(event.target.value)}
                            />
                          </div>
                          <Button type="submit" className="h-10" busy={unlocking && 'Unlocking'} disabled={busy || !passphrase}>
                            Unlock
                          </Button>
                        </div>
                        <p id="wallet-unlock-error" role="alert" className="mt-2 text-[13px] text-negative empty:hidden">
                          {unlockError}
                        </p>
                      </form>
                    )}
                    {wallet.keyStatus === 'plaintext' && (
                      <p className="text-[13px] leading-relaxed text-amber-200">
                        This key is stored unencrypted. To protect it, run{' '}
                        <code className="text-ink">lexeme wallet encrypt --name {wallet.walletName}</code>
                      </p>
                    )}
                    {wallet.keyStatus === 'none' && (
                      <p className="text-[13px] leading-relaxed text-muted">
                        View only. Lexeme has no key file for this wallet, so it cannot sign.
                      </p>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>

        <p className="px-5 py-5 text-pretty text-[13px] leading-relaxed text-muted sm:px-6">
          {wallet.availableLocalWallets.length > 0
            ? 'Your keys stay on this machine, in ~/.bittensor/wallets.'
            : 'To trade from your own coldkey, run Lexeme on your machine and create one with '}
          {wallet.availableLocalWallets.length === 0 && (
            <code className="text-ink">lexeme wallet create --name main</code>
          )}
        </p>
      </div>
    </div>,
    document.body
  )
}

/** One wallet to trade from. */
function Choice({
  name,
  detail,
  selected,
  disabled,
  onClick,
}: {
  name: string
  detail: string
  selected: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center gap-4 px-5 py-4 text-left -outline-offset-2 transition-[background-color] duration-150 ease-out hover:bg-raised sm:px-6"
    >
      <span
        className={cn(
          'grid size-4 shrink-0 place-items-center rounded-full border',
          selected ? 'border-ink' : 'border-line-strong'
        )}
        aria-hidden="true"
      >
        {selected && <span className="size-2 rounded-full bg-ink" />}
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-medium text-ink">{name}</span>
        <span className="mt-0.5 block text-[13px] text-muted">{detail}</span>
      </span>
    </button>
  )
}
