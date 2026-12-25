import React from 'react'

import { Button } from '../../../components/ui/Button'
import { Logo } from '../../../components/ui/Logo'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { githubUrl } from '../../../data/mockData'
import type { Navigate } from '../../../types/routes'

import { DotMatrixBanner } from './DotMatrixBanner'
import { landingPages } from './landingPages'

export function ClosingSection({ onNavigate }: { onNavigate?: Navigate }) {
  const { chainConnected, backendOnline } = useTaoRoute()
  return (
    <section className="overflow-hidden border-t border-white/[0.06]">
      <div className="px-4 py-20 sm:px-6 sm:py-28 lg:py-32">
        <div className="mx-auto grid max-w-[1200px] gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <h2 className="max-w-[12ch] text-balance text-[34px] font-semibold leading-[1.06] tracking-[-0.035em] text-ink sm:text-5xl lg:text-[60px]">
            Try it with 500 test TAO.
          </h2>

          <ul className="divide-y divide-white/[0.12]">
            <StartOption
              title="In your browser"
              description="You get your own sandbox with live testnet prices. There is nothing to install."
            >
              <Button variant="primary" size="lg" className="w-full sm:w-44" onClick={() => onNavigate?.('/app/pools')}>
                Launch Terminal
              </Button>
            </StartOption>
            <StartOption
              title="On your machine"
              description="Run Lexeme locally to place orders from your own Bittensor coldkey."
            >
              <Button
                size="lg"
                className="w-full sm:w-44"
                onClick={() => window.open(githubUrl, '_blank', 'noopener')}
              >
                View on GitHub
              </Button>
            </StartOption>
          </ul>
        </div>
      </div>

      <DotMatrixBanner />

      <footer className="border-t border-white/[0.06] bg-canvas px-4 sm:px-6">
        <div className="mx-auto max-w-[1200px] py-10 sm:py-12 lg:py-14">
          <div className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
            {/* Brand + live status */}
            <div className="col-span-2 flex flex-col items-start gap-3 md:col-span-1">
              <Logo onClick={() => onNavigate?.('/')} />
              <p className="max-w-[300px] text-xs leading-relaxed text-muted">
                Stake, unstake and rebalance on Bittensor without moving the price, using a key that stays on your machine.
              </p>
              <div className="mt-1 inline-flex items-center gap-2 text-xs">
                <span
                  className={
                    chainConnected
                      ? 'size-1.5 rounded-full bg-positive'
                      : backendOnline
                        ? 'size-1.5 rounded-full bg-white/50'
                        : 'size-1.5 rounded-full bg-white/20'
                  }
                  aria-hidden="true"
                />
                <span className="text-muted">
                  {chainConnected ? 'Connected to testnet' : backendOnline ? 'Testnet unreachable' : 'Offline'}
                </span>
              </div>
            </div>

            {/* Terminal pages */}
            <div>
              <h3 className="text-[13px] font-medium text-ink">Terminal</h3>
              <ul className="mt-3.5 flex flex-col gap-2.5 text-[13px] text-muted">
                {landingPages.map((page) => (
                  <li key={page.route}>
                    <button
                      type="button"
                      onClick={() => onNavigate?.(page.route)}
                      className="transition-colors duration-150 hover:text-ink"
                    >
                      {page.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Ecosystem & Docs links */}
            <div>
              <h3 className="text-[13px] font-medium text-ink">Resources</h3>
              <ul className="mt-3.5 flex flex-col gap-2.5 text-[13px] text-muted">
                <li>
                  <a
                    href={githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition-colors duration-150 hover:text-ink"
                  >
                    GitHub Repository
                  </a>
                </li>
                <li>
                  <a
                    href="https://www.youtube.com/watch?v=VfdHOmC1_KE"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition-colors duration-150 hover:text-ink"
                  >
                    Product Demo
                  </a>
                </li>
                <li>
                  <a
                    href="https://taoswap.org/testnet-faucet"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition-colors duration-150 hover:text-ink"
                  >
                    Testnet Faucet
                  </a>
                </li>
                <li>
                  <a
                    href="https://docs.learnbittensor.org/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition-colors duration-150 hover:text-ink"
                  >
                    Bittensor Docs
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <p className="mt-12 text-xs text-muted">© 2026 Lexeme</p>
        </div>
      </footer>
    </section>
  )
}

/** One way to begin, with the button that does it. */
function StartOption({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-5 py-7 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-10">
      <div>
        <h3 className="text-[19px] font-semibold leading-snug tracking-[-0.02em] text-ink">{title}</h3>
        <p className="mt-1.5 max-w-[42ch] text-pretty text-[15px] leading-relaxed text-muted">{description}</p>
      </div>
      {children}
    </li>
  )
}
