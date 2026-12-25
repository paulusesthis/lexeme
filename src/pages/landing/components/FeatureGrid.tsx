import React from 'react'

import { LocalKeyFigure, RebalanceFigure, TriggerFigure } from './FeatureFigures'
import { OrderSizeChart } from './OrderSizeChart'

export function FeatureGrid() {
  return (
    <section className="border-t border-white/[0.06] px-4 py-20 sm:px-6 sm:py-28 lg:py-32">
      <div className="mx-auto max-w-[1200px]">
        <h2 className="max-w-[24ch] text-balance text-[34px] font-semibold leading-[1.06] tracking-[-0.035em] text-ink sm:text-5xl lg:text-[60px]">
          Execute large stakes without moving the market.
        </h2>
        <p className="mt-5 max-w-[54ch] text-pretty text-[15px] leading-relaxed text-muted sm:mt-6 sm:text-[17px]">
          A big stake pushes the pool price against you. Lexeme splits it into slices and gives the pool time to recover
          between them. Try it with your own order size.
        </p>

        <div className="mt-12 sm:mt-16">
          <OrderSizeChart />
        </div>

        <ul className="mt-20 grid gap-y-14 sm:mt-28 lg:grid-cols-3 lg:gap-x-16">
          {features.map(({ title, description, Figure }) => (
            <li key={title} className="grid gap-x-10 gap-y-7 sm:grid-cols-2 sm:items-center lg:block">
              <div className="h-[148px]">
                <Figure />
              </div>
              <div className="lg:mt-9">
                <h3 className="text-[19px] font-semibold leading-snug tracking-[-0.02em] text-ink">{title}</h3>
                <p className="mt-2 max-w-[46ch] text-pretty text-[15px] leading-relaxed text-muted">{description}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

const features = [
  {
    title: 'Orders that wait for your price',
    description:
      'Set a limit stake, take-profit or stop-loss. Lexeme watches the Alpha price and sends the order when it reaches your target.',
    Figure: TriggerFigure,
  },
  {
    title: 'Rebalance across subnets',
    description:
      'Choose your target weights. Lexeme moves stake from the subnets you hold too much of to the ones you need more of.',
    Figure: RebalanceFigure,
  },
  {
    title: 'Your key never leaves your machine',
    description:
      'Every order is signed locally. It carries your slippage cap with it, so the chain rejects a fill that goes past your limit.',
    Figure: LocalKeyFigure,
  },
]
