import React, { useEffect, useRef } from 'react'

import { Button } from '../../../components/ui/Button'
import { cn } from '../../../lib/cn'
import { appPages, type AppRoute, type Navigate } from '../../../types/routes'

import { ChainStatus } from './ChainStatus'

const does: Record<AppRoute, string> = {
  '/app/pools': 'What a trade costs in every subnet',
  '/app/twap': 'Send a big stake in small slices',
  '/app/limits': 'Trade when the price hits your target',
  '/app/rebalancer': 'Move stake toward your target weights',
  '/app/portfolio': 'What you hold and what it earns',
  '/app/jobs': 'Follow each order, slice by slice',
}

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onNavigate?: Navigate
  /** Opens the install dialog. */
  onInstall: () => void
  /** Opens the demo video. */
  onDemo: () => void
}

/** The menu below lg: a button for the header, and a sheet that covers the page under it. Place it inside the header. */
export function MobileMenu({ open, onOpenChange, onNavigate, onInstall, onDemo }: Props) {
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const root = document.documentElement
    const wide = window.matchMedia('(min-width: 64rem)')
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      onOpenChange(false)
      button.current?.focus()
    }
    // The desktop links take over from here, so nothing would be left to close the sheet with.
    const onWide = () => wide.matches && onOpenChange(false)
    root.style.overflow = 'hidden'
    document.addEventListener('keydown', onKey)
    wide.addEventListener('change', onWide)
    return () => {
      root.style.overflow = ''
      document.removeEventListener('keydown', onKey)
      wide.removeEventListener('change', onWide)
    }
  }, [open, onOpenChange])

  const go = (route: AppRoute) => {
    onOpenChange(false)
    onNavigate?.(route)
  }

  return (
    <div className="lg:hidden">
      <button
        ref={button}
        type="button"
        aria-label={open ? 'Close menu' : 'Open menu'}
        aria-expanded={open}
        aria-controls="mobile-menu"
        onClick={() => onOpenChange(!open)}
        className="-mr-2.5 flex size-11 items-center justify-center"
      >
        <span className="relative block h-2 w-5" aria-hidden="true">
          <span className={cn(bar, 'top-0', open && 'translate-y-[3px] rotate-45')} />
          <span className={cn(bar, 'bottom-0', open && '-translate-y-[3px] -rotate-45')} />
        </span>
      </button>

      <div
        id="mobile-menu"
        data-open={open}
        className="lx-menu absolute inset-x-0 top-full flex h-[calc(100dvh-3.5rem)] flex-col overflow-y-auto overscroll-contain bg-canvas px-4 sm:px-6"
      >
        <nav aria-label="Main" className="pt-2">
          <ul className="divide-y divide-white/[0.08]">
            {appPages.map((page) => (
              <li key={page.route}>
                <button
                  type="button"
                  onClick={() => go(page.route)}
                  className="group block w-full py-3 text-left -outline-offset-2"
                >
                  <span className="block text-[19px] font-semibold leading-7 tracking-[-0.025em] text-ink transition-[color] duration-150 group-active:text-accent-soft">
                    {page.label}
                  </span>
                  <span className="block text-sm leading-5 text-muted">{does[page.route]}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mt-auto pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-6">
          <Button variant="primary" size="lg" className="w-full" onClick={() => go('/app/pools')}>
            Launch Terminal
          </Button>
          <div className="mt-2 flex items-center gap-5 text-[13px] font-medium text-ink">
            <button
              type="button"
              aria-haspopup="dialog"
              className="h-11"
              onClick={() => {
                onOpenChange(false)
                onInstall()
              }}
            >
              CLI & SDK
            </button>
            <button
              type="button"
              aria-haspopup="dialog"
              className="h-11"
              onClick={() => {
                onOpenChange(false)
                onDemo()
              }}
            >
              Demo video
            </button>
            <ChainStatus className="ml-auto" />
          </div>
        </div>
      </div>
    </div>
  )
}

const bar = 'absolute inset-x-0 h-0.5 bg-ink transition-transform duration-300 ease-out'
