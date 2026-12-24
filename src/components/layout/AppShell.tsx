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
    <main className="mx-auto max-w-[1360px] px-4 pb-16 pt-5 sm:px-6 sm:pt-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 sm:mb-6">
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold leading-tight tracking-tight sm:text-2xl">{title}</h1>
          {description && <p className="mt-1 text-[13px] leading-relaxed text-muted sm:text-sm">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </main>
  )
}
