import React from 'react'
import { motion } from 'framer-motion'

import { Button } from '../../../components/ui/Button'
import { Logo } from '../../../components/ui/Logo'
import { Reveal } from '../../../components/ui/Motion'
import { Pill } from '../../../components/ui/Pill'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { githubUrl } from '../../../data/mockData'
import type { Navigate } from '../../../types/routes'

import { DotMatrixBanner } from './DotMatrixBanner'
import { landingPages } from './landingPages'

export function ClosingSection({ onNavigate }: { onNavigate?: Navigate }) {
  const { chainConnected, backendOnline } = useTaoRoute()
  return (
    <section className="relative overflow-hidden">
      <div className="relative isolate px-4 pb-20 pt-24 text-center sm:px-6 lg:pb-24 lg:pt-32">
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
          <h2 className="text-balance text-4xl font-semibold leading-[1.1] tracking-[-0.035em] sm:text-5xl lg:text-[56px]">
            Start routing <span className="text-white/45">with precision.</span>
          </h2>
          <p className="mx-auto mt-4 max-w-[460px] text-pretty text-sm leading-relaxed text-muted sm:text-base">
            Try the sandbox risk-free or sign directly from your local Bittensor coldkey.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button variant="primary" size="lg" onClick={() => onNavigate?.('/app/pools')}>
              Launch Terminal
            </Button>
            <Button size="lg" onClick={() => window.open(githubUrl, '_blank', 'noopener')}>
              View on GitHub
            </Button>
          </div>
        </Reveal>
      </div>

      <DotMatrixBanner />

      <footer className="border-t border-line px-4 sm:px-6">
        <div className="mx-auto flex max-w-[1200px] flex-col items-center gap-x-8 gap-y-4 py-6 text-[13px] text-muted lg:h-16 lg:flex-row lg:py-0">
          <Logo onClick={() => onNavigate?.('/')} />
          <Pill tone={chainConnected ? 'positive' : 'neutral'} dot>
            {chainConnected ? 'Subtensor Connected' : backendOnline ? 'Local Engine' : 'Offline'}
          </Pill>
          <nav aria-label="Footer" className="flex flex-wrap justify-center gap-x-6 gap-y-1">
            {landingPages.slice(0, 4).map((page) => (
              <button
                key={page.route}
                type="button"
                onClick={() => onNavigate?.(page.route)}
                className="h-8 whitespace-nowrap transition-[color] duration-150 ease-out hover:text-ink"
              >
                {page.label}
              </button>
            ))}
          </nav>
          <p className="lg:ml-auto">© 2026 Lexeme</p>
        </div>
      </footer>
    </section>
  )
}
