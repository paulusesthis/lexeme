import React, { useEffect, useState } from 'react'
import { Menu, X } from 'lucide-react'

import { Button } from '../../components/ui/Button'
import { Logo } from '../../components/ui/Logo'
import { FadeIn } from '../../components/ui/Motion'
import { useTaoRoute } from '../../context/TaoRouteContext'
import { githubUrl } from '../../data/mockData'
import type { AppRoute, Navigate } from '../../types/routes'

import { CliDialog } from './components/CliDialog'
import { ClosingSection } from './components/ClosingSection'
import { Eclipse } from './components/Eclipse'
import { FeatureGrid } from './components/FeatureGrid'
import { Showcase } from './components/Showcase'
import { landingPages } from './components/landingPages'

type Props = Partial<typeof args> & { onNavigate?: Navigate }

/** Route: / */
export default function Landing(props: Props) {
  const { showcaseTab, cliOpen, onNavigate } = { ...args, ...props }
  const { setNetwork } = useTaoRoute()
  const [tab, setTab] = useState(showcaseTab as AppRoute)
  const [showCli, setShowCli] = useState(cliOpen)
  const [showMenu, setShowMenu] = useState(false)

  useEffect(() => {
    setNetwork('testnet')
  }, [setNetwork])
  useEffect(() => setTab(showcaseTab as AppRoute), [showcaseTab])
  useEffect(() => setShowCli(cliOpen), [cliOpen])

  return (
    <div className="min-h-screen overflow-x-clip bg-canvas font-sans text-ink">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-canvas/75 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1248px] items-center justify-between gap-4 px-4 sm:px-6">
          <Logo />

          <nav
            aria-label="Main"
            className="hidden items-center gap-0.5 rounded-full border border-white/[0.08] bg-white/[0.03] p-1 lg:flex"
          >
            {landingPages.map((page) => (
              <button
                key={page.route}
                type="button"
                onClick={() => onNavigate?.(page.route)}
                className="h-7 whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium tracking-[-0.01em] text-muted transition-[background-color,color] duration-150 ease-out hover:bg-white/[0.07] hover:text-ink"
              >
                {page.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden items-center gap-1.5 text-xs font-medium text-muted sm:inline-flex">
              <span className="size-1.5 rounded-full bg-[#60a5fa] shadow-[0_0_8px_#60a5fa]" aria-hidden="true" />
              Testnet
            </span>
            <a
              href={githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] px-3 text-xs font-medium text-ink transition-colors duration-150 hover:border-white/[0.22] hover:bg-white/[0.09] sm:px-3.5 sm:text-[13px]"
            >
              <svg viewBox="0 0 24 24" className="size-3.5 fill-current" aria-hidden="true">
                <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
              </svg>
              <span>GitHub</span>
            </a>
            <Button
              size="sm"
              className="w-8 rounded-full px-0 lg:hidden"
              aria-label={showMenu ? 'Close menu' : 'Open menu'}
              aria-expanded={showMenu}
              onClick={() => setShowMenu(!showMenu)}
            >
              {showMenu ? <X className="size-3.5" /> : <Menu className="size-3.5" />}
            </Button>
          </div>
        </div>
        {showMenu && (
          <nav
            aria-label="Main"
            className="absolute inset-x-0 top-full border-y border-line bg-canvas/95 px-4 py-2 backdrop-blur-md sm:px-6 lg:hidden"
          >
            {landingPages.map((page) => (
              <button
                key={page.route}
                type="button"
                onClick={() => {
                  setShowMenu(false)
                  onNavigate?.(page.route)
                }}
                className="block h-11 w-full border-b border-white/[0.05] text-left text-[15px] font-medium text-ink last:border-b-0"
              >
                {page.label}
              </button>
            ))}
            <div className="flex items-center gap-2 py-3 text-xs font-medium text-muted sm:hidden">
              <span className="size-1.5 rounded-full bg-[#60a5fa] shadow-[0_0_8px_#60a5fa]" aria-hidden="true" />
              Testnet Live
            </div>
          </nav>
        )}
      </header>

      <main>
        <Eclipse className="px-4 pb-16 pt-12 sm:px-6 sm:pb-20 sm:pt-24 lg:pb-28">
          <div className="mx-auto max-w-[760px] text-center">
            <FadeIn y={12}>
              <h1 className="text-balance text-[32px] font-semibold leading-[1.08] tracking-[-0.035em] sm:text-5xl lg:text-[62px]">
                The execution layer for Bittensor dTAO.
              </h1>
            </FadeIn>
            <FadeIn delay={0.07} y={10}>
              <p className="mx-auto mt-4 max-w-[560px] text-pretty text-[15px] leading-relaxed text-ink/70 sm:mt-5 sm:text-[17px]">
                Non-custodial TWAP execution, automated price triggers, and multi-subnet basket rebalancing directly from
                your local coldkey.
              </p>
            </FadeIn>
            <FadeIn delay={0.13} y={8}>
              <div className="mx-auto mt-7 flex max-w-[320px] flex-col items-stretch justify-center gap-2.5 sm:mt-8 sm:max-w-none sm:flex-row sm:items-center sm:gap-3">
                <Button variant="primary" size="lg" className="w-full sm:w-auto" onClick={() => onNavigate?.('/app/pools')}>
                  Launch Terminal
                </Button>
                <Button size="lg" className="w-full sm:w-auto" aria-haspopup="dialog" onClick={() => setShowCli(true)}>
                  CLI & SDK
                </Button>
              </div>
            </FadeIn>
          </div>
          <FadeIn delay={0.18} y={14}>
            <Showcase tab={tab} onTabChange={setTab} onNavigate={onNavigate} />
          </FadeIn>
        </Eclipse>

        <FeatureGrid />
        <ClosingSection onNavigate={onNavigate} />
      </main>

      <CliDialog open={showCli} onClose={() => setShowCli(false)} />
    </div>
  )
}

export const args = {
  showcaseTab: '/app/pools',
  cliOpen: false,
}

export const argTypes = {
  showcaseTab: {
    control: 'select',
    options: ['/app/pools', '/app/twap', '/app/limits', '/app/rebalancer', '/app/jobs'],
  },
  cliOpen: { control: 'boolean' },
}
