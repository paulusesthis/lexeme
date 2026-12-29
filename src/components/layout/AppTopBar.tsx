import React, { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { ArrowUpRight, ChevronDown } from 'lucide-react'

import { cn } from '../../lib/cn'
import { formatBlock, formatNumber } from '../../lib/format'
import { useTaoRoute } from '../../context/TaoRouteContext'
import { networks, type NetworkId } from '../../data/mockData'
import { appPages, type AppRoute, type Navigate } from '../../types/routes'
import { Logo } from '../ui/Logo'
import { TaoLogo } from '../ui/TaoLogo'
import { WalletModal } from './WalletModal'

type Props = {
  route: AppRoute
  network: NetworkId
  onNetworkChange?: (network: NetworkId) => void
  onNavigate?: Navigate
}

export function AppTopBar({ route, network, onNetworkChange, onNavigate }: Props) {
  const tabs = useRef<HTMLDivElement>(null)
  const { loading, currentBlock, wallet, walletOpen, setWalletOpen, backendOnline, chainConnected } = useTaoRoute()

  // On smaller screens the tabs scroll sideways: keep the open page's tab in view.
  useEffect(() => {
    const row = tabs.current
    const tab = row?.querySelector<HTMLElement>('[aria-current="page"]')
    if (row && tab) row.scrollLeft = tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2
  }, [route])

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-canvas/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-[1248px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        {/* Left: Brand + inline desktop nav */}
        <div className="flex shrink-0 items-center gap-10">
          <Logo onClick={() => onNavigate?.('/')} />

          <nav aria-label="App pages" className="hidden h-14 items-stretch gap-6 xl:flex">
            {appPages.map((page) => {
              const active = page.route === route
              return (
                <button
                  key={page.route}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onNavigate?.(page.route)}
                  className={cn(
                    'relative shrink-0 whitespace-nowrap text-sm font-medium tracking-[-0.01em] transition-[color] duration-150 ease-out',
                    active ? 'text-ink' : 'text-muted hover:text-ink'
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="app-nav-line"
                      transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                      className="absolute inset-x-0 -bottom-px h-0.5 bg-ink"
                      aria-hidden="true"
                    />
                  )}
                  {page.label}
                </button>
              )
            })}
          </nav>
        </div>

        {/* Right: Compact network switcher + clean wallet pill */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <div
            role="radiogroup"
            aria-label="Network"
            className="inline-flex h-8 shrink-0 items-center rounded-lg border border-line bg-card p-0.5 text-xs"
          >
            {Object.values(networks).map(({ id, name }) => {
              const selected = id === network
              const shortName = name.split(' ')[0]
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  title={`${name} · Block ${formatBlock(currentBlock)}`}
                  onClick={() => onNetworkChange?.(id)}
                  className={cn(
                    'inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-[background-color,color] duration-150 ease-out sm:gap-1.5 sm:px-2.5 sm:text-xs',
                    selected ? 'bg-control text-ink' : 'text-muted hover:text-ink'
                  )}
                >
                  <span>{shortName}</span>
                </button>
              )
            })}
          </div>

          {wallet.mode === 'local' && (
            <a
              href={network === 'testnet' ? 'https://taoswap.org/testnet-faucet' : 'https://taostats.io/swap/cross-chain'}
              target="_blank"
              rel="noopener noreferrer"
              title={
                network === 'testnet'
                  ? 'Open TaoSwap Testnet Faucet to grab free Testnet TAO'
                  : 'Bridge ETH/USDC to Bittensor Finney Mainnet TAO via Taostats'
              }
              className="hidden h-8 items-center gap-1 whitespace-nowrap rounded-lg border border-line bg-card px-2.5 text-xs font-medium text-accent-soft transition-colors hover:border-line-strong hover:bg-raised sm:inline-flex"
            >
              <span>{network === 'testnet' ? 'Faucet' : 'Bridge TAO'}</span>
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </a>
          )}

          <button
            type="button"
            onClick={() => setWalletOpen(true)}
            title={`${wallet.custody} · Block ${currentBlock > 0 ? formatBlock(currentBlock) : '—'} · ${backendOnline ? (chainConnected ? 'Live Subtensor RPC' : 'Local Engine') : 'Offline Preview'}`}
            className="flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-card px-2 text-[11px] transition-colors hover:border-line-strong hover:bg-raised sm:gap-2 sm:px-3 sm:text-xs"
          >
            <span className="font-mono font-medium text-ink">
              {loading || !wallet.balancesKnown ? (
                <span className="inline-block h-3.5 w-14 animate-pulse rounded bg-white/[0.1] align-middle sm:w-16" aria-label="Loading balance" />
              ) : (
                <span className="flex items-center gap-1.5">
                  <TaoLogo className="h-[0.9em]" />
                  <span>
                    {formatNumber(wallet.freeTao, 2)}
                    <span className="sr-only"> TAO</span>
                  </span>
                </span>
              )}
            </span>
            <span className="hidden h-3.5 w-px bg-line sm:block" aria-hidden="true" />
            <span className="hidden font-mono text-muted sm:inline">
              {wallet.mode === 'local' ? wallet.address : 'Sandbox'}
            </span>
            <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />
          </button>
        </div>
      </div>

      <WalletModal open={walletOpen} onClose={() => setWalletOpen(false)} />

      {/* Compact scrollable sub-nav only on screens below xl */}
      <nav aria-label="App pages mobile" className="border-t border-line/60 xl:hidden">
        <div
          ref={tabs}
          className="no-scrollbar relative mx-auto flex max-w-[1248px] gap-1 overflow-x-auto px-2 sm:px-4"
        >
          {appPages.map((page) => {
            const active = page.route === route
            return (
              <button
                key={page.route}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onNavigate?.(page.route)}
                className={cn(
                  'relative h-10 shrink-0 whitespace-nowrap px-3 text-[13px] font-medium transition-[color] duration-150 ease-out',
                  active ? 'text-ink' : 'text-muted hover:text-ink'
                )}
              >
                {page.label}
                {active && (
                  <motion.span
                    layoutId="app-nav-indicator"
                    transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                    className="absolute inset-x-3 bottom-0 h-0.5 bg-ink"
                    aria-hidden="true"
                  />
                )}
              </button>
            )
          })}
        </div>
      </nav>
    </header>
  )
}
