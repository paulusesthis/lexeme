import React from 'react'

import { useTaoRoute } from '../../context/TaoRouteContext'
import type { AppRoute, AppScreenProps } from '../../types/routes'

type Props = Pick<AppScreenProps, 'network' | 'onNetworkChange' | 'onNavigate'> & {
  route: AppRoute
  title: string
  /** One short line under the title. */
  description?: string
  /** Buttons at the right of the title. */
  actions?: React.ReactNode
  children?: React.ReactNode
}

/** Page title and content width shared by all five app pages (top bar is mounted persistently in App.tsx). */
export function AppShell({ title, description, actions, children }: Props) {
  const { loading, offline, pricesLive, wallet, realTao, needsUnlock, setWalletOpen, jobs, watchers, actionError, clearActionError } = useTaoRoute()
  const warning = offline
    ? 'Cannot reach the Lexeme backend. If you run it yourself, start it with “lexeme serve”. This page reconnects on its own.'
    : loading
      ? null
      : !pricesLive
        ? 'Live prices are unavailable, so sample prices are shown. Trading is on hold until the chain is reachable.'
        : !wallet.balancesLive
          ? 'Your balances could not be read from the chain just now, so they may be out of date. Trying again.'
          : null

  // Easy to miss after a restart, and a stop-loss that cannot sign does not sell.
  const heldByLock =
    needsUnlock &&
    !warning &&
    (watchers.some((w) => w.status === 'watching' && !w.dryRun) || jobs.some((job) => job.status === 'running'))

  return (
    <main className="mx-auto max-w-[1248px] px-4 pb-24 pt-8 sm:px-6 sm:pt-12">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-5 sm:mb-10">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-[36px]">{title}</h1>
          {description && <p className="mt-2.5 max-w-[76ch] text-pretty text-[15px] leading-relaxed text-muted">{description}</p>}
          {realTao && (
            <p className="mt-2.5 text-[13px] text-amber-200">Mainnet is live. Orders here use real TAO.</p>
          )}
        </div>
        {actions}
      </div>
      {actionError && (
        <div
          role="alert"
          className="mb-4 flex items-start justify-between gap-4 rounded-xl border border-negative/30 bg-negative/[0.07] px-4 py-3 text-[13px] leading-5 text-ink"
        >
          <span className="min-w-0 break-words">{actionError}</span>
          <button type="button" onClick={clearActionError} className="shrink-0 text-muted transition-colors hover:text-ink">
            Dismiss
          </button>
        </div>
      )}
      {warning && (
        <p
          role="status"
          className="mb-4 rounded-xl border border-amber-400/25 bg-amber-400/[0.07] px-4 py-3 text-[13px] leading-5 text-amber-200"
        >
          {warning}
        </p>
      )}
      {heldByLock && (
        <div
          role="status"
          className="mb-4 flex items-center justify-between gap-4 rounded-xl border border-amber-400/25 bg-amber-400/[0.07] px-4 py-3 text-[13px] leading-5 text-amber-200"
        >
          <span className="min-w-0 text-pretty">Your wallet is locked, so your active orders cannot be sent.</span>
          <button
            type="button"
            onClick={() => setWalletOpen(true)}
            className="shrink-0 font-medium text-ink underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-ink"
          >
            Unlock
          </button>
        </div>
      )}
      {children}
    </main>
  )
}
