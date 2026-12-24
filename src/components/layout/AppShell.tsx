import React from 'react'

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
  return (
    <main className="mx-auto max-w-[1360px] px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </main>
  )
}
