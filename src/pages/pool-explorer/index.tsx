import React, { useEffect, useState } from 'react'
import { Search } from 'lucide-react'

import { AppShell } from '../../components/layout/AppShell'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Field'
import { useTaoRoute } from '../../context/TaoRouteContext'
import { formatBlock, formatNumber, formatSigned, formatTao } from '../../lib/format'
import { quoteTrade } from '../../lib/trade'
import { exampleTrade } from '../../data/mockData'
import type { AppScreenProps } from '../../types/routes'
import { PoolList } from './components/PoolList'
import { PoolTable } from './components/PoolTable'

type Props = AppScreenProps & Partial<typeof args>

/** Route: /app/pools */
export default function PoolExplorer(props: Props) {
  const { network, onNetworkChange, onNavigate, trade, search } = { ...args, ...props }
  const { loading, subnets, wallet, activeJobsCount, slippageSaved30dTao, currentBlock, chainConnected, backendOnline } =
    useTaoRoute()
  const [query, setQuery] = useState(search)
  const [size, setSize] = useState(String(trade?.amountTao ?? exampleTrade.amountTao))

  useEffect(() => setQuery(search), [search])

  const amountTao = Number.parseFloat(size) || 0
  const pools = subnets
    .filter((subnet) => matches(`sn${subnet.netuid} ${subnet.name}`, query))
    .map((subnet) => ({ subnet, quote: quoteTrade(subnet.liquidityTao, amountTao) }))

  const routeTwap = (netuid: number) =>
    onNavigate?.('/app/twap', amountTao > 0 ? { netuid, amountTao } : { netuid })

  return (
    <AppShell
      route="/app/pools"
      title="Pool Explorer"
      description="See what a trade costs in each subnet pool, sent at once or sliced as a TWAP."
      network={network}
      onNetworkChange={onNetworkChange}
      onNavigate={onNavigate}
    >
      <dl className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4 lg:gap-4">
        <Stat label="Total Staked" value={formatTao(wallet.stakedTao)} loading={loading} />
        <Stat label="Active Jobs" value={formatNumber(activeJobsCount)} loading={loading} />
        <Stat
          label="Slippage Saved 30d"
          value={`${formatSigned(slippageSaved30dTao)} TAO`}
          positive={!loading && slippageSaved30dTao > 0}
          loading={loading}
        />
        <Stat label="Active Subnets" value={formatNumber(subnets.length)} loading={loading} />
      </dl>

      <div className="mb-4 mt-8 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative md:w-80">
          <Input
            type="search"
            aria-label="Search subnets"
            placeholder="Search by name or SN number"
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
          <label htmlFor="trade-size" className="whitespace-nowrap text-[13px] text-muted">
            Test Trade Size (TAO)
          </label>
          <div className="w-36">
            <Input
              id="trade-size"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              suffix="TAO"
              value={size}
              onChange={(event) => setSize(event.target.value.replace(/[^\d.]/g, ''))}
              className="font-mono"
            />
          </div>
        </div>
      </div>

      <Card>
        <div className="flex min-h-13 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line px-4 py-3 sm:h-14 sm:px-5 sm:py-0">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="text-[14px] font-semibold sm:text-[15px]">Subnet Pools</h2>
            {backendOnline && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-raised px-2 py-0.5 font-mono text-[10.5px] text-muted sm:px-2.5 sm:text-[11px]">
                <span
                  className={`size-1.5 rounded-full ${chainConnected ? 'bg-[#60a5fa]' : 'bg-line-strong'}`}
                  aria-hidden="true"
                />
                {chainConnected ? (
                  <>
                    <span>Live RPC</span>
                    <span className="hidden sm:inline">· {formatBlock(currentBlock)}</span>
                  </>
                ) : (
                  'Cached'
                )}
              </span>
            )}
          </div>
          <span className="whitespace-nowrap font-mono text-xs text-muted" aria-live="polite">
            {pools.length} of {subnets.length}
          </span>
        </div>
        {pools.length > 0 ? (
          <>
            <PoolTable pools={pools} onRoute={routeTwap} className="hidden lg:block" />
            <PoolList pools={pools} onRoute={routeTwap} className="lg:hidden" />
          </>
        ) : (
          <div className="flex flex-col items-center gap-4 px-5 py-16 text-center">
            <p className="max-w-full break-words text-sm text-muted">No pools match “{query.trim()}”.</p>
            <Button size="sm" onClick={() => setQuery('')}>
              Clear search
            </Button>
          </div>
        )}
      </Card>
    </AppShell>
  )
}

export const args = {
  search: '',
}

export const argTypes = {
  search: { control: 'text' },
}

function Stat({
  label,
  value,
  positive,
  loading,
}: {
  label: string
  value: string
  positive?: boolean
  loading?: boolean
}) {
  return (
    <Card className="flex flex-col gap-1.5 p-3.5 sm:gap-2 sm:p-5">
      <dt className="truncate text-xs text-muted sm:text-[13px]">{label}</dt>
      <dd
        className={`truncate font-mono text-base font-medium sm:text-2xl ${positive ? 'text-positive' : 'text-ink'}`}
      >
        {loading ? (
          <span className="inline-block h-6 w-20 animate-pulse rounded-md bg-white/[0.08] align-middle sm:h-7 sm:w-24" aria-label="Loading" />
        ) : (
          value
        )}
      </dd>
    </Card>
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
