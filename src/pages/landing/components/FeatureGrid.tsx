import React from 'react'
import { motion } from 'framer-motion'

import { EASE_OUT, Reveal } from '../../../components/ui/Motion'
import { AllocationGraphic } from './AllocationGraphic'
import { GuardrailsGraphic } from './GuardrailsGraphic'
import { TriggerGraphic } from './TriggerGraphic'
import { TwapBarsGraphic } from './TwapBarsGraphic'

export function FeatureGrid() {
  return (
    <section className="relative border-t border-white/[0.06] px-4 py-20 sm:px-6 lg:py-28">
      <div className="mx-auto max-w-[1200px]">
        <Reveal className="mx-auto mb-12 max-w-[680px] text-center lg:mb-14">
          <p className="text-xs font-medium tracking-[0.08em] text-[#93c5fd]">Built for dTAO liquidity</p>
          <h2 className="mt-3 text-balance text-3xl font-semibold leading-[1.12] tracking-[-0.035em] text-ink sm:text-[38px]">
            Execute large stakes <span className="text-white/45">without moving the market.</span>
          </h2>
          <p className="mx-auto mt-3.5 max-w-[520px] text-pretty text-sm leading-relaxed text-muted sm:text-[15px]">
            Slice orders across blocks, automate local price triggers, and rebalance subnet positions directly from your coldkey.
          </p>
        </Reveal>

        <div className="grid gap-4 md:grid-cols-2">
          {features.map(({ title, description, Graphic }, index) => (
            <motion.article
              key={title}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.4, delay: index * 0.05, ease: EASE_OUT }}
              className="group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.015] transition-[border-color,background-color] duration-300 ease-out hover:border-white/[0.14] hover:bg-white/[0.025]"
            >
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#60a5fa]/30 to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                aria-hidden="true"
              />
              <div className="flex h-[260px] items-center justify-center px-6 pt-6 sm:px-8">
                <Graphic />
              </div>
              <div className="mt-auto px-6 pb-7 pt-2 sm:px-7">
                <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-ink">{title}</h3>
                <p className="mt-1.5 max-w-[500px] text-pretty text-[13.5px] leading-relaxed text-muted">
                  {description}
                </p>
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  )
}

const features = [
  {
    title: 'Slippage-Capped TWAP',
    description:
      'Large stakes are split into small slices across blocks, so the pool recovers between fills and each one lands under your cap.',
    Graphic: TwapBarsGraphic,
  },
  {
    title: 'Non-Custodial Limit & Take-Profit',
    description:
      'A local watcher follows the Alpha price each block and signs the stake or unstake the moment your target is crossed.',
    Graphic: TriggerGraphic,
  },
  {
    title: 'Multi-Subnet Basket Rebalancer',
    description:
      'Set target weights across subnets and Lexeme works out the fewest unstakes and stakes that bring you back on target.',
    Graphic: AllocationGraphic,
  },
  {
    title: 'Local Signing & Spend Guardrails',
    description:
      'Your coldkey never leaves your machine. Every order is dry-run first and stops if slippage would pass your limit.',
    Graphic: GuardrailsGraphic,
  },
]
