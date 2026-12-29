import React, { useEffect, useState } from 'react'
import { Search } from 'lucide-react'

import { AppShell } from '../../components/layout/AppShell'
import { exactNetuid, matchesSubnet } from '../../components/trade/SubnetPicker'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { LogoInterlude } from '../../components/ui/LogoLoader'
import { EmptyState } from '../../components/ui/Section'
import { TaoUnit } from '../../components/ui/TaoLogo'
import { useTaoRoute } from '../../context/TaoRouteContext'
import { formatBlock } from '../../lib/format'
import { quoteTrade } from '../../lib/trade'
import { startingAmount } from '../../data/mockData'
import type { AppScreenProps } from '../../types/routes'
import { PoolTable } from './components/PoolTable'
import { SandboxWelcome } from './components/SandboxWelcome'

type Props = AppScreenProps & Partial<typeof args>

/** Rows shown at first, and added each time. */
const PAGE = 25

/** Route: /app/pools */
export default function PoolExplorer(props: Props) {
  const { network, onNetworkChange, onNavigate, trade, search } = { network: 'testnet' as const, ...args, ...props }
  const { loading, refreshAll, subnets, lockedSubnets, currentBlock, chainConnected, backendOnline, pricesLive, wallet, jobs } = useTaoRoute()
  const [query, setQuery] = useState(search)
  const [limit, setLimit] = useState(PAGE)
  // Rows from this one on have just appeared and ease in. Null once they have settled.
  const [enterFrom, setEnterFrom] = useState<number | null>(null)
  const [loadingMore, setLoadingMore] = useState<{ ready: boolean } | null>(null)
  // The network whose list is on screen. While it differs from the selected one, the logo plays.
  const [shownNetwork, setShownNetwork] = useState(loading ? null : network)
  // Null until the user types a size.
  const [typedSize, setTypedSize] = useState<string | null>(null)
  const size = typedSize ?? String(startingAmount(trade?.amountTao))

  useEffect(() => setQuery(search), [search])
  useEffect(() => {
    setLimit(PAGE)
    setLoadingMore(null)
  }, [network])
  // Later sorting and searching should not replay the entrance.
  useEffect(() => {
    if (enterFrom === null) return
    const timer = window.setTimeout(() => setEnterFrom(null), 1000)
    return () => window.clearTimeout(timer)
  }, [enterFrom])

  const showMore = async () => {
    setLoadingMore({ ready: false })
    // Use the moment to read fresh prices, but never keep anyone waiting on a slow answer.
    await Promise.race([refreshAll(), new Promise((resolve) => setTimeout(resolve, 6000))])
    setLoadingMore((current) => current && { ready: true })
  }

  const amountTao = Number.parseFloat(size) || 0
  const all = [...subnets, ...lockedSubnets]
  const pools = all
    .filter((subnet) => matchesSubnet(subnet, query))
    .map((subnet) => ({ subnet, quote: quoteTrade(subnet.liquidityTao, amountTao) }))

  const routeTwap = (netuid: number) =>
    onNavigate?.('/app/twap', typedSize !== null && amountTao > 0 ? { netuid, amountTao } : { netuid })

  return (
    <AppShell
      route="/app/pools"
      title="Pool Explorer"
      description="Compare what a trade costs in each subnet pool."
      network={network}
      onNetworkChange={onNetworkChange}
      onNavigate={onNavigate}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative sm:w-72">
          <Input
            type="search"
            aria-label="Search subnets"
            placeholder="Search by name or number"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="pl-9"
          />
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="trade-size" className="whitespace-nowrap text-sm text-muted">
            Cost of staking
          </label>
          <div className="w-32">
            <Input
              id="trade-size"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              suffix={<TaoUnit />}
              value={size}
              onChange={(event) => setTypedSize(event.target.value.replace(/[^\d.]/g, ''))}
              className="font-mono"
            />
          </div>
        </div>
      </div>

      <div className="mt-5">
        {shownNetwork !== network || (loading && subnets.length === 0) ? (
          <LogoInterlude
            key={network}
            ready={!loading}
            className="min-h-[60vh]"
            onDone={() => {
              setShownNetwork(network)
              setEnterFrom(0)
            }}
          >
            Reading pools from {network === 'finney' ? 'Finney' : 'testnet'}
          </LogoInterlude>
        ) : pools.length > 0 ? (
          <>
            <PoolTable
              pools={pools}
              onTrade={routeTwap}
              limit={limit}
              pinned={exactNetuid(query)}
              enterFrom={enterFrom ?? undefined}
              flush
            />
            {loadingMore ? (
              <LogoInterlude
                ready={loadingMore.ready}
                onDone={() => {
                  setLoadingMore(null)
                  setEnterFrom(limit)
                  setLimit(limit + PAGE)
                }}
              >
                Loading {Math.min(PAGE, pools.length - limit)} more
              </LogoInterlude>
            ) : (
              pools.length > limit && (
                <Button variant="ghost" className="mt-3 w-full" onClick={() => void showMore()}>
                  Show {Math.min(PAGE, pools.length - limit)} more
                </Button>
              )
            )}
          </>
        ) : (
          <EmptyState title="No matching subnets" action={<Button onClick={() => setQuery('')}>Clear search</Button>}>
            Nothing here is called “{query.trim()}”. Try part of a name, or a subnet number such as 64.
          </EmptyState>
        )}
      </div>

      {shownNetwork === network && pools.length > 0 && (
        <p className="mt-5 text-[13px] leading-relaxed text-faint" aria-live="polite">
          {pools.length > limit
            ? `Showing ${limit} of ${pools.length} subnets`
            : pools.length === all.length
              ? `${all.length} subnets`
              : `${pools.length} of ${all.length} subnets`}
          {lockedSubnets.length > 0 && `, ${lockedSubnets.length} not open for staking`}.
          Liquidity is in TAO.{' '}
          {backendOnline && chainConnected ? `Live at block ${formatBlock(currentBlock)}.` : 'Prices are not live.'} Net APY
          is a subnet’s average after validator take.
        </p>
      )}
      <SandboxWelcome
        // Not over the opening animation or while trading is on hold, and not for someone who has already placed an order here.
        ready={
          shownNetwork === network &&
          !loading &&
          pricesLive &&
          wallet.mode === 'sandbox' &&
          Boolean(wallet.balancesKnown) &&
          jobs.length === 0
        }
        freeTao={wallet.freeTao}
      />
    </AppShell>
  )
}

export const args = {
  search: '',
}

export const argTypes = {
  search: { control: 'text' },
}
