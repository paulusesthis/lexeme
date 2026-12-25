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
  const { loading, backendOnline, pricesLive, wallet, actionError, clearActionError } = useTaoRoute()
  const warning = loading
    ? null
    : !backendOnline
      ? 'The Lexeme backend is offline. Start it with “lexeme serve” to trade.'
      : !pricesLive
        ? 'Live prices are unavailable, so sample prices are shown. Trading is on hold until the chain is reachable.'
        : !wallet.balancesLive
          ? 'Your balances could not be read from the chain and may be missing or out of date.'
          : null

  return (
    <main className="mx-auto max-w-[1360px] px-4 pb-16 pt-5 sm:px-6 sm:pt-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 sm:mb-6">
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold leading-tight tracking-tight sm:text-2xl">{title}</h1>
          {description && <p className="mt-1 text-[13px] leading-relaxed text-muted sm:text-sm">{description}</p>}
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
      {children}
    </main>
  )
}
