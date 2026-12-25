import React from 'react'
import { ArrowRight, Layers, Scale } from 'lucide-react'

import { AppShell } from '../../components/layout/AppShell'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { SubnetName } from '../../components/ui/SubnetName'
import { Table, Td, Th, Tr } from '../../components/ui/Table'
import { useTaoRoute } from '../../context/TaoRouteContext'
import { cn } from '../../lib/cn'
import { changeTone, formatChange, formatNumber, formatPct, formatTao } from '../../lib/format'
import type { AppScreenProps } from '../../types/routes'

const SEGMENT_COLORS = [
  'bg-[#60a5fa]',
  'bg-[#818cf8]',
  'bg-[#38bdf8]',
  'bg-[#a78bfa]',
  'bg-[#34d399]',
  'bg-white/45',
]

/** Route: /app/portfolio */
export default function Portfolio({ network = 'testnet', onNetworkChange, onNavigate }: AppScreenProps) {
  const { loading, wallet, getSubnet, slippageSaved30dTao } = useTaoRoute()

  const rawPositions = Object.entries(wallet.stakedByNetuid)
    .map(([k, v]) => {
      const netuid = Number(k)
      const amountTao = Number(v)
      const subnet = getSubnet(netuid)
      const estAlpha = subnet.alphaPrice > 0 ? amountTao / subnet.alphaPrice : 0
      return { netuid, amountTao, subnet, estAlpha }
    })
    .filter((pos) => Number.isFinite(pos.netuid) && pos.amountTao >= 0.005)
    .sort((a, b) => b.amountTao - a.amountTao)

  const visibleStakedTao = rawPositions.reduce((sum, pos) => sum + pos.amountTao, 0)
  const positions = rawPositions.map((pos) => ({
    ...pos,
    sharePct: visibleStakedTao > 0 ? (pos.amountTao / visibleStakedTao) * 100 : 0,
  }))

  const totalValueTao = wallet.freeTao + wallet.stakedTao + wallet.otherStakedTao
  // One unknown yield makes the average unknown; leaving it out would overstate the rest.
  const weightedNetApy = positions.reduce<number | null>(
    (sum, pos) => (sum === null || pos.subnet.netApy === null ? null : sum + pos.subnet.netApy * (pos.sharePct / 100)),
    0
  )

  return (
    <AppShell
      route="/app/portfolio"
      title="Portfolio"
      description="Track your staked subnet positions, portfolio weights, and jump directly into unstaking or price triggers."
      network={network}
      onNetworkChange={onNetworkChange}
      onNavigate={onNavigate}
      actions={
        positions.length > 0 ? (
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <Button
              size="sm"
              className="flex-1 sm:flex-none"
              onClick={() => onNavigate?.('/app/rebalancer')}
            >
              <Scale className="size-3.5" aria-hidden="true" />
              Rebalance
            </Button>
            <Button
              size="sm"
              variant="primary"
              className="flex-1 sm:flex-none"
              onClick={() => onNavigate?.('/app/twap', { side: 'stake' })}
            >
              Stake More
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        ) : undefined
      }
    >
      <dl className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-5 lg:gap-4">
        <Stat label="Total Value" value={formatTao(totalValueTao)} loading={loading} />
        <Stat label="Total Staked" value={formatTao(wallet.stakedTao)} loading={loading} />
        <Stat label="Free TAO" value={formatTao(wallet.freeTao)} loading={loading} />
        <Stat
          label="Weighted Net APY"
          value={formatPct(weightedNetApy)}
          positive={!loading && (weightedNetApy ?? 0) > 0}
          loading={loading}
        />
        <Stat
          label="Est. Slippage Saved"
          value={formatTao(slippageSaved30dTao)}
          positive={!loading && slippageSaved30dTao > 0}
          loading={loading}
          className="col-span-2 lg:col-span-1"
        />
      </dl>
      {!loading && wallet.otherStakedTao > 0 && (
        <p className="mt-3 text-[13px] text-muted">
          Total Value includes <span className="font-mono text-ink">{formatTao(wallet.otherStakedTao)}</span> staked on
          root or on subnets Lexeme does not trade.
        </p>
      )}

      <Card className="mt-6">
        <CardHeader title="Staked Positions">
          <span className="font-mono text-xs text-muted">
            {loading ? 'Loading…' : `${positions.length} ${positions.length === 1 ? 'subnet' : 'subnets'}`}
          </span>
        </CardHeader>

        {loading ? (
          <div className="divide-y divide-line px-4 sm:px-5" aria-label="Loading staked positions">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center justify-between gap-4 py-4">
                <div className="flex items-center gap-3">
                  <span className="h-6 w-12 animate-pulse rounded-md bg-white/[0.08]" />
                  <span className="h-4 w-24 animate-pulse rounded bg-white/[0.06]" />
                </div>
                <span className="h-4 w-20 animate-pulse rounded bg-white/[0.08]" />
              </div>
            ))}
          </div>
        ) : positions.length > 0 ? (
          <>
            {/* Desktop table */}
            <Table className="hidden lg:table">
              <thead>
                <tr>
                  <Th>Subnet</Th>
                  <Th numeric>Staked</Th>
                  <Th numeric>Est. Alpha</Th>
                  <Th numeric>Alpha Price</Th>
                  <Th numeric>Net APY</Th>
                  <Th className="w-[180px] pl-6">Share</Th>
                  <Th className="text-right">
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {positions.map((pos, idx) => (
                  <Tr key={pos.netuid}>
                    <Td className="h-16">
                      <SubnetName netuid={pos.netuid} />
                    </Td>
                    <Td numeric className="font-medium text-ink">
                      {formatTao(pos.amountTao)}
                    </Td>
                    <Td numeric className="text-muted">
                      {formatNumber(pos.estAlpha, 1)} α
                    </Td>
                    <Td numeric>
                      <span>{pos.subnet.alphaPrice.toFixed(4)}</span>
                      <span
                        className={cn(
                          'ml-2 text-xs',
                          changeTone(pos.subnet.change24h)
                        )}
                      >
                        {formatChange(pos.subnet.change24h)}
                      </span>
                    </Td>
                    <Td numeric>{formatPct(pos.subnet.netApy)}</Td>
                    <Td className="pl-6">
                      <div className="flex items-center gap-2.5">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
                          <div
                            className={cn('h-full rounded-full', SEGMENT_COLORS[idx % SEGMENT_COLORS.length])}
                            style={{ width: `${Math.min(100, pos.sharePct)}%` }}
                          />
                        </div>
                        <span className="w-11 text-right font-mono text-xs text-muted">
                          {pos.sharePct.toFixed(1)}%
                        </span>
                      </div>
                    </Td>
                    <Td className="text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <Button
                          size="sm"
                          onClick={() =>
                            onNavigate?.('/app/limits', {
                              netuid: pos.netuid,
                              amountTao: pos.amountTao,
                              watcherKind: 'take-profit',
                            })
                          }
                        >
                          Take-Profit
                        </Button>
                        <Button
                          size="sm"
                          onClick={() =>
                            onNavigate?.('/app/twap', {
                              netuid: pos.netuid,
                              amountTao: pos.amountTao,
                              side: 'unstake',
                            })
                          }
                        >
                          Unstake
                        </Button>
                      </div>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>

            {/* Mobile stacked cards */}
            <ul className="lg:hidden">
              {positions.map((pos, idx) => (
                <li key={pos.netuid} className="border-b border-line px-4 py-4 last:border-0 sm:px-5">
                  <div className="flex items-center justify-between gap-3">
                    <SubnetName netuid={pos.netuid} />
                    <span className="font-mono text-sm font-semibold text-ink">{formatTao(pos.amountTao)}</span>
                  </div>

                  <div className="mt-3 flex items-center gap-2.5">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.07]">
                      <div
                        className={cn('h-full rounded-full', SEGMENT_COLORS[idx % SEGMENT_COLORS.length])}
                        style={{ width: `${Math.min(100, pos.sharePct)}%` }}
                      />
                    </div>
                    <span className="font-mono text-xs text-muted">{pos.sharePct.toFixed(1)}%</span>
                  </div>

                  <dl className="mt-3.5 grid grid-cols-3 gap-x-2.5 gap-y-2">
                    <div>
                      <dt className="text-[11px] text-muted">Est. Alpha</dt>
                      <dd className="mt-0.5 font-mono text-[12.5px] text-ink">{formatNumber(pos.estAlpha, 1)} α</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted">Alpha Price</dt>
                      <dd className="mt-0.5 font-mono text-[12.5px] text-ink">
                        {pos.subnet.alphaPrice.toFixed(4)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted">Net APY</dt>
                      <dd className="mt-0.5 font-mono text-[12.5px] text-ink">
                        {formatPct(pos.subnet.netApy)}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <Button
                      size="sm"
                      onClick={() =>
                        onNavigate?.('/app/limits', {
                          netuid: pos.netuid,
                          amountTao: pos.amountTao,
                          watcherKind: 'take-profit',
                        })
                      }
                    >
                      Take-Profit
                    </Button>
                    <Button
                      size="sm"
                      onClick={() =>
                        onNavigate?.('/app/twap', {
                          netuid: pos.netuid,
                          amountTao: pos.amountTao,
                          side: 'unstake',
                        })
                      }
                    >
                      Unstake
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="flex flex-col items-center px-5 py-16 text-center">
            <span className="grid size-10 place-items-center rounded-xl border border-line bg-raised text-muted">
              <Layers className="size-4" aria-hidden="true" />
            </span>
            <p className="mt-3.5 text-sm font-medium text-ink">No staked positions yet</p>
            <p className="mt-1 max-w-[380px] text-[13px] leading-relaxed text-muted">
              Stake TAO into a subnet via the TWAP Router or Pool Explorer to track your holdings here.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2.5">
              <Button variant="primary" size="sm" onClick={() => onNavigate?.('/app/twap', { side: 'stake' })}>
                Stake via TWAP
              </Button>
              <Button size="sm" onClick={() => onNavigate?.('/app/pools')}>
                Explore Pools
              </Button>
            </div>
          </div>
        )}
      </Card>
    </AppShell>
  )
}

function Stat({
  label,
  value,
  positive,
  loading,
  className,
}: {
  label: string
  value: string
  positive?: boolean
  loading?: boolean
  className?: string
}) {
  return (
    <Card className={cn('flex flex-col gap-1.5 p-3.5 sm:gap-2 sm:p-5', className)}>
      <dt className="truncate text-xs text-muted sm:text-[13px]">{label}</dt>
      <dd
        className={`truncate font-mono text-base font-medium sm:text-2xl ${positive ? 'text-positive' : 'text-ink'}`}
      >
        {loading ? (
          <span
            className="inline-block h-6 w-20 animate-pulse rounded-md bg-white/[0.08] align-middle sm:h-7 sm:w-24"
            aria-label="Loading"
          />
        ) : (
          value
        )}
      </dd>
    </Card>
  )
}
