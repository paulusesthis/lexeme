import React, { useEffect, useState } from 'react'
import { Search } from 'lucide-react'

import { AppShell } from '../../components/layout/AppShell'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Field'
import { EmptyState } from '../../components/ui/Section'
import { useTaoRoute } from '../../context/TaoRouteContext'
import { formatBlock } from '../../lib/format'
import { quoteTrade } from '../../lib/trade'
import { startingAmount } from '../../data/mockData'
import type { AppScreenProps } from '../../types/routes'
import { PoolTable } from './components/PoolTable'

type Props = AppScreenProps & Partial<typeof args>

/** Route: /app/pools */
export default function PoolExplorer(props: Props) {
  const { network, onNetworkChange, onNavigate, trade, search } = { ...args, ...props }
  const { loading, subnets, currentBlock, chainConnected, backendOnline } = useTaoRoute()
  const [query, setQuery] = useState(search)
  // Null until the user types a size, so the example can follow the network.
  const [typedSize, setTypedSize] = useState<string | null>(null)
  const size = typedSize ?? String(startingAmount(network ?? 'testnet', trade?.amountTao))

  useEffect(() => setQuery(search), [search])

  const amountTao = Number.parseFloat(size) || 0
  const pools = subnets
    .filter((subnet) => matches(`sn${subnet.netuid} ${subnet.name}`, query))
    .map((subnet) => ({ subnet, quote: quoteTrade(subnet.liquidityTao, amountTao) }))

  const routeTwap = (netuid: number) =>
    onNavigate?.('/app/twap', typedSize !== null && amountTao > 0 ? { netuid, amountTao } : { netuid })

  return (
    <AppShell
      route="/app/pools"
      title="Pool Explorer"
      description="Compare what a trade costs in each subnet pool, sent at once or in slices."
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
              suffix="TAO"
              value={size}
              onChange={(event) => setTypedSize(event.target.value.replace(/[^\d.]/g, ''))}
              className="font-mono"
            />
          </div>
        </div>
      </div>

      <div className="mt-5">
        {pools.length > 0 ? (
          <PoolTable pools={pools} amountTao={amountTao} onTrade={routeTwap} flush />
        ) : loading || subnets.length === 0 ? (
          <LoadingRows />
        ) : (
          <EmptyState title="No matching subnets" action={<Button onClick={() => setQuery('')}>Clear search</Button>}>
            Nothing here is called “{query.trim()}”. Try part of a name, or a subnet number such as 64.
          </EmptyState>
        )}
      </div>

      {pools.length > 0 && (
        <p className="mt-5 text-[13px] leading-relaxed text-faint" aria-live="polite">
          {pools.length === subnets.length ? `${subnets.length} subnets` : `${pools.length} of ${subnets.length} subnets`}.
          Amounts are in TAO.{' '}
          {backendOnline && chainConnected ? `Live at block ${formatBlock(currentBlock)}.` : 'Prices are not live.'} Net APY
          is a subnet’s average after validator take.
        </p>
      )}
    </AppShell>
  )
}

export const args = {
  search: '',
}

export const argTypes = {
  search: { control: 'text' },
}

function LoadingRows() {
  return (
    <div className="divide-y divide-line border-t border-line" aria-label="Loading pools">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex h-14 items-center justify-between">
          <span className="h-3.5 w-28 animate-pulse rounded bg-white/[0.07]" />
          <span className="h-3.5 w-16 animate-pulse rounded bg-white/[0.07]" />
        </div>
      ))}
    </div>
  )
}

/** Every typed word must appear, so "sn64", "64" and "sn64 chutes" all find Chutes. */
function matches(text: string, query: string) {
  const haystack = text.toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word))
}
