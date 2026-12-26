import React, { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight } from 'lucide-react'

import { exampleTrade } from '../../../data/mockData'
import { cn } from '../../../lib/cn'
import type { AppRoute, Navigate } from '../../../types/routes'

import { JobsPreview } from './JobsPreview'
import { LimitsPreview } from './LimitsPreview'
import { PoolsPreview } from './PoolsPreview'
import { RebalancerPreview } from './RebalancerPreview'
import { TwapPreview } from './TwapPreview'
import { landingPages, type LandingShowcaseRoute } from './landingPages'

type Props = {
  tab: AppRoute
  onTabChange: (tab: AppRoute) => void
  onNavigate?: Navigate
}

export function Showcase({ tab, onTabChange, onNavigate }: Props) {
  const tabs = useRef<HTMLDivElement>(null)

  // On a phone the tabs scroll sideways: keep the chosen one in view.
  useEffect(() => {
    const row = tabs.current
    const active = row?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (row && active) row.scrollLeft = active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2
  }, [tab])

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const index = landingPages.findIndex((page) => page.route === tab)
    const next = (index + step + landingPages.length) % landingPages.length
    onTabChange(landingPages[next].route)
    tabs.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus({ preventScroll: true })
  }

  return (
    <div className="mx-auto mt-12 max-w-[1216px] sm:mt-24">
      <div ref={tabs} className="no-scrollbar relative overflow-x-auto">
        <div role="tablist" aria-label="Preview" onKeyDown={onKeyDown} className="mx-auto flex w-max gap-1 px-1 pt-1">
          {landingPages.map((page) => {
            const active = page.route === tab
            return (
              <button
                key={page.route}
                type="button"
                role="tab"
                id={`tab-${slug(page.route)}`}
                aria-selected={active}
                aria-controls={`panel-${slug(page.route)}`}
                tabIndex={active ? 0 : -1}
                onClick={() => onTabChange(page.route)}
                className="group relative pb-2.5"
              >
                <span
                  className={cn(
                    'relative z-10 flex h-8 items-center whitespace-nowrap rounded-lg px-3 text-[13px] font-medium transition-[color] duration-150 ease-out sm:h-9 sm:px-3.5 sm:text-sm',
                    active ? 'text-ink' : 'text-muted group-hover:text-ink'
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="showcase-tab-pill"
                      transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                      className="absolute inset-0 -z-10 rounded-lg bg-control"
                      aria-hidden="true"
                    />
                  )}
                  {page.label}
                </span>
                {active && (
                  <motion.span
                    layoutId="showcase-tab-line"
                    transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                    className="absolute bottom-0 left-1/2 h-[3px] w-10 -translate-x-1/2 bg-ink"
                    aria-hidden="true"
                  />
                )}
              </button>
            )
          })}
        </div>
      </div>

      <div className="rounded-[20px] border border-line p-1.5 sm:p-2">
        {/* Every panel shares one grid cell, so the card keeps the tallest one's height and tabs never jump. */}
        <div className="grid overflow-hidden rounded-xl border border-line-strong/70 bg-card">
          {landingPages.map((page) => {
            const { title, link, Preview } = panels[page.route]
            const active = page.route === tab
            return (
              <div
                key={page.route}
                role="tabpanel"
                id={`panel-${slug(page.route)}`}
                aria-labelledby={`tab-${slug(page.route)}`}
                className={cn(
                  'col-start-1 row-start-1 flex min-w-0 flex-col transition-[opacity,transform] duration-200 ease-out',
                  active ? 'translate-y-0 opacity-100' : 'pointer-events-none invisible translate-y-1.5 opacity-0'
                )}
              >
                <div className="flex min-h-12 shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-2.5 text-[13px] sm:h-13 sm:gap-4 sm:px-5 sm:py-0 sm:text-sm">
                  <h2 className="truncate font-medium">{title}</h2>
                  <button
                    type="button"
                    onClick={() => onNavigate?.(page.route)}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-muted transition-[color] duration-150 ease-out hover:text-ink sm:gap-1.5"
                  >
                    {link}
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
                <Preview onNavigate={onNavigate} />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

const slug = (route: AppRoute) => route.replace('/app/', '')

const panels: Record<
  LandingShowcaseRoute,
  { title: string; link: string; Preview: React.ComponentType<{ onNavigate?: Navigate }> }
> = {
    '/app/pools': { title: `What staking ${exampleTrade.amountTao} TAO costs`, link: 'All pools', Preview: PoolsPreview },
    '/app/twap': { title: `Stake ${exampleTrade.amountTao} TAO into SN${exampleTrade.netuid}`, link: 'Open router', Preview: TwapPreview },
    '/app/limits': { title: 'Active price watchers', link: 'All watchers', Preview: LimitsPreview },
    '/app/rebalancer': { title: 'Splitting this stake equally', link: 'Open rebalancer', Preview: RebalancerPreview },
    '/app/jobs': { title: 'Recent jobs', link: 'All jobs', Preview: JobsPreview },
  }
