import React from 'react'
import { motion } from 'framer-motion'

import { Button } from '../../../components/ui/Button'
import { Logo } from '../../../components/ui/Logo'
import { Reveal } from '../../../components/ui/Motion'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { githubUrl } from '../../../data/mockData'
import type { Navigate } from '../../../types/routes'

import { DotMatrixBanner } from './DotMatrixBanner'
import { landingPages } from './landingPages'

export function ClosingSection({ onNavigate }: { onNavigate?: Navigate }) {
  const { chainConnected, backendOnline } = useTaoRoute()
  return (
    <section className="relative overflow-hidden">
      <div className="relative isolate px-4 pb-16 pt-16 text-center sm:px-6 sm:pb-20 sm:pt-24 lg:pb-24 lg:pt-32">
        {/* Subtle breathing cobalt ambient glow + soft drifting orbital beam */}
        <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden="true">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#60a5fa]/35 to-transparent" />
          <motion.div
            animate={{
              opacity: [0.32, 0.52, 0.32],
              scale: [0.96, 1.06, 0.96],
            }}
            transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute left-1/2 top-1/2 h-[340px] w-[720px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[90px]"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(96,165,250,0.28) 0%, rgba(59,130,246,0.14) 42%, rgba(99,102,241,0.05) 68%, transparent 100%)',
            }}
          />
          <motion.div
            animate={{
              x: ['-18%', '18%', '-18%'],
              opacity: [0.18, 0.36, 0.18],
            }}
            transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute left-1/2 top-[38%] h-[180px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[72px]"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(147,197,253,0.30) 0%, rgba(59,130,246,0.08) 60%, transparent 100%)',
            }}
          />
        </div>

        <Reveal>
          <h2 className="text-balance text-[30px] font-semibold leading-[1.1] tracking-[-0.035em] sm:text-5xl lg:text-[56px]">
            Start routing <span className="text-white/45">with precision.</span>
          </h2>
          <p className="mx-auto mt-3.5 max-w-[460px] text-pretty text-sm leading-relaxed text-muted sm:mt-4 sm:text-base">
            Try the sandbox risk-free or sign directly from your local Bittensor coldkey.
          </p>
          <div className="mx-auto mt-7 flex max-w-[320px] flex-col items-stretch justify-center gap-2.5 sm:mt-8 sm:max-w-none sm:flex-row sm:items-center sm:gap-3">
            <Button variant="primary" size="lg" className="w-full sm:w-auto" onClick={() => onNavigate?.('/app/pools')}>
              Launch Terminal
            </Button>
            <Button size="lg" className="w-full sm:w-auto" onClick={() => window.open(githubUrl, '_blank', 'noopener')}>
              View on GitHub
            </Button>
          </div>
        </Reveal>
      </div>

      <DotMatrixBanner />

      <footer className="border-t border-white/[0.06] bg-canvas px-4 sm:px-6">
        <div className="mx-auto max-w-[1200px] py-10 sm:py-12 lg:py-14">
          <div className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
            {/* Brand + live status */}
            <div className="col-span-2 flex flex-col items-start gap-3 md:col-span-1">
              <Logo onClick={() => onNavigate?.('/')} />
              <p className="max-w-[300px] text-xs leading-relaxed text-muted">
                Non-custodial execution router for Bittensor dTAO. Slice stakes, automate price triggers, and rebalance locally.
              </p>
              <div className="mt-1 inline-flex items-center gap-2 text-xs">
                <span
                  className={
                    chainConnected
                      ? 'size-1.5 rounded-full bg-positive shadow-[0_0_8px_#5fd08d]'
                      : backendOnline
                        ? 'size-1.5 rounded-full bg-white/50'
                        : 'size-1.5 rounded-full bg-white/20'
                  }
                  aria-hidden="true"
                />
                <span className={chainConnected ? 'text-positive' : 'text-muted'}>
                  {chainConnected ? 'Subtensor Connected' : backendOnline ? 'Local Engine' : 'Offline'}
                </span>
              </div>
            </div>

            {/* Terminal pages */}
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink/90">Terminal</h3>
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
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink/90">Resources</h3>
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

          <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-white/[0.06] pt-6 text-xs text-muted sm:flex-row">
            <p>© 2026 Lexeme. All rights reserved.</p>
            <p className="text-muted/80">Non-custodial · Local SR25519 signing</p>
          </div>
        </div>
      </footer>
    </section>
  )
}
