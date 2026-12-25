import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Copy, HardDrive, Plus, ShieldCheck, Terminal, X } from 'lucide-react'

import { useTaoRoute } from '../../context/TaoRouteContext'
import { cn } from '../../lib/cn'
import { Button } from '../ui/Button'

type Props = {
  open: boolean
  onClose: () => void
}

export function WalletModal({ open, onClose }: Props) {
  const { wallet, network, selectWallet, topupSandbox, unlockWallet } = useTaoRoute()
  const [copied, setCopied] = useState(false)
  const [addedFlash, setAddedFlash] = useState(false)
  const [busy, setBusy] = useState(false)
  const [passphrase, setPassphrase] = useState('')
  const [unlockError, setUnlockError] = useState('')

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const choose = async (mode: 'sandbox' | 'local', name?: string) => {
    setBusy(true)
    await selectWallet(mode, name)
    setBusy(false)
  }

  const handleUnlock = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setUnlockError('')
    try {
      await unlockWallet(wallet.walletName, passphrase)
    } catch (error) {
      setUnlockError(error instanceof Error ? error.message : 'Could not unlock this wallet.')
    }
    setPassphrase('')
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-card shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2 id="wallet-modal-title" className="text-[15px] font-semibold text-ink">
              Execution Wallet
            </h2>
            <p className="mt-0.5 text-xs text-muted">
              Non-custodial local signing for unattended TWAP, limit triggers, and rebalances.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close wallet dialog"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg text-muted transition-colors hover:bg-control hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4 p-5">
          {/* Active Local Coldkey Address Summary (only shown for real coldkeys) */}
          {wallet.mode === 'local' && (
            <div className="flex flex-col gap-3 rounded-xl border border-line bg-canvas px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <ShieldCheck className="size-3.5 text-[#60a5fa]" />
                    <span>{wallet.custody}</span>
                    <span>·</span>
                    <span className="capitalize">{network}</span>
                  </div>
                  <p className="mt-1 truncate font-mono text-xs text-ink">{wallet.fullAddress}</p>
                </div>
                <button
                  type="button"
                  onClick={copyAddress}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-control px-2.5 text-xs font-medium text-ink transition-colors hover:bg-control-hover"
                >
                  {copied ? <Check className="size-3.5 text-positive" /> : <Copy className="size-3.5 text-muted" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              {wallet.keyStatus === 'locked' && (
                <form onSubmit={(event) => void handleUnlock(event)} className="border-t border-line pt-3">
                  <label htmlFor="wallet-passphrase" className="text-xs text-muted">
                    Locked. Enter the passphrase to let Lexeme sign until the backend stops.
                  </label>
                  <div className="mt-2 flex gap-2">
                    <input
                      id="wallet-passphrase"
                      type="password"
                      autoComplete="off"
                      value={passphrase}
                      aria-invalid={Boolean(unlockError)}
                      aria-describedby="wallet-unlock-error"
                      onChange={(event) => setPassphrase(event.target.value)}
                      className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-raised px-2.5 text-xs text-ink outline-none focus:border-line-strong"
                    />
                    <Button size="sm" type="submit" disabled={busy || !passphrase}>
                      Unlock
                    </Button>
                  </div>
                  <p id="wallet-unlock-error" role="alert" className="mt-1.5 text-xs text-negative">
                    {unlockError}
                  </p>
                </form>
              )}
              {wallet.keyStatus === 'plaintext' && (
                <p className="border-t border-line pt-3 text-xs leading-relaxed text-amber-200">
                  This key is stored unencrypted. Run{' '}
                  <code className="font-mono text-ink">lexeme wallet encrypt --name {wallet.walletName}</code>
                </p>
              )}
              {wallet.keyStatus === 'none' && (
                <p className="border-t border-line pt-3 text-xs leading-relaxed text-muted">
                  View only. Lexeme has no key file for this wallet, so it cannot sign.
                </p>
              )}
            </div>
          )}

          {/* Option 1: Testnet Sandbox */}
          <div
            className={cn(
              'rounded-xl border p-4 transition-colors',
              wallet.mode === 'sandbox'
                ? 'border-[#60a5fa]/60 bg-[#60a5fa]/[0.06]'
                : 'border-line bg-raised hover:border-line-strong'
            )}
          >
            <button
              type="button"
              disabled={busy}
              onClick={() => void choose('sandbox')}
              className="flex w-full items-start gap-3.5 text-left"
            >
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-control text-ink">
                <Terminal className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-ink">Testnet Sandbox</span>
                  {wallet.mode === 'sandbox' && (
                    <span className="rounded-full bg-[#60a5fa]/20 px-2 py-0.5 text-[11px] font-medium text-[#93c5fd]">
                      Active
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Starts with 500 TAO to test TWAP, limit orders, and rebalancing risk-free.
                </p>
              </div>
            </button>

            <div className="mt-3 flex items-center gap-2 pl-11.5">
              <Button size="sm" disabled={busy} onClick={() => void handleTopup()}>
                {addedFlash ? (
                  <Check className="size-3.5 text-positive" aria-hidden="true" />
                ) : (
                  <Plus className="size-3.5" aria-hidden="true" />
                )}
                {addedFlash ? 'Added +100 TAO' : 'Add 100 TAO'}
              </Button>
            </div>
          </div>

          {/* Option 2: Local Bittensor Coldkey */}
          <div className="rounded-xl border border-line bg-raised p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 place-items-center rounded-lg bg-control text-ink">
                  <HardDrive className="size-4" />
                </span>
                <div>
                  <h3 className="text-sm font-medium text-ink">Local Coldkey</h3>
                  <p className="text-[11px] text-muted">~/.bittensor/wallets/</p>
                </div>
              </div>
              {wallet.mode === 'local' && (
                <span className="rounded-full bg-[#60a5fa]/20 px-2 py-0.5 text-[11px] font-medium text-[#93c5fd]">
                  Active
                </span>
              )}
            </div>

            {wallet.availableLocalWallets.length > 0 ? (
              <ul className="mt-3 flex flex-col gap-2">
                {wallet.availableLocalWallets.map((lw) => {
                  const selected = wallet.mode === 'local' && wallet.walletName === lw.name
                  return (
                    <li key={lw.name}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void choose('local', lw.name)}
                        className={cn(
                          'flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-left text-xs transition-colors',
                          selected
                            ? 'border-[#60a5fa]/60 bg-[#60a5fa]/[0.08] text-ink'
                            : 'border-line bg-canvas text-muted hover:border-line-strong hover:text-ink'
                        )}
                      >
                        <span className="font-medium text-ink">{lw.name}</span>
                        <span className="font-mono text-muted">{lw.address}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <div className="mt-3 rounded-lg border border-dashed border-line bg-canvas p-3 text-xs text-muted">
                <p className="text-ink/85">No local Bittensor coldkey detected on this machine yet.</p>
                <p className="mt-1.5 leading-relaxed">
                  Create one with <code className="font-mono text-ink">lexeme wallet create --name main</code> (keys
                  stay local in <code className="font-mono text-ink">~/.bittensor/wallets/</code>), fund it with TAO,
                  and it will appear here automatically with its live on-chain balance.
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end border-t border-line px-5 py-3">
          <Button size="sm" variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>,
    document.body
  )
}
