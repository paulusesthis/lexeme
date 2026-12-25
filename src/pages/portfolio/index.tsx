import React from 'react'

import { AppShell } from '../../components/layout/AppShell'
import { Button } from '../../components/ui/Button'
import { EmptyState, Section } from '../../components/ui/Section'
import { SubnetName } from '../../components/ui/SubnetName'
import { Table, Td, Th, Tr } from '../../components/ui/Table'
import { useTaoRoute } from '../../context/TaoRouteContext'
import { cn } from '../../lib/cn'
import { changeTone, formatChange, formatNumber, formatPct, formatPrice, formatTao } from '../../lib/format'
import type { AppScreenProps } from '../../types/routes'

/** Shades for the largest positions, strongest first. The rest share the last one. */
const SHADES = ['bg-accent', 'bg-accent/75', 'bg-accent/55', 'bg-accent/40', 'bg-accent/25']
const shade = (index: number) => SHADES[Math.min(index, SHADES.length - 1)]

const SAVED = 'Slippage saved so far'

/** Route: /app/portfolio */
export default function Portfolio({ network = 'testnet', onNetworkChange, onNavigate }: AppScreenProps) {
  const { loading, wallet, getSubnet, slippageSaved30dTao } = useTaoRoute()

  const held = Object.entries(wallet.stakedByNetuid)
    .map(([netuid, amountTao]) => ({ netuid: Number(netuid), amountTao: Number(amountTao) }))
    .filter(({ netuid, amountTao }) => Number.isFinite(netuid) && amountTao >= 0.005)
    .sort((a, b) => b.amountTao - a.amountTao)
  const stakedTao = held.reduce((sum, { amountTao }) => sum + amountTao, 0)
  const positions = held.map((position) => ({
    ...position,
    subnet: getSubnet(position.netuid),
    share: position.amountTao / stakedTao,
  }))
  const totalTao = wallet.freeTao + wallet.stakedTao + wallet.otherStakedTao

  // One unknown yield makes the average unknown; leaving it out would overstate the rest.
  const netApy = positions.reduce<number | null>(
    (sum, { subnet, share }) => (sum === null || subnet.netApy === null ? null : sum + subnet.netApy * share),
    0
  )

  const facts: [string, string][] = [
    ['Staked', formatTao(wallet.stakedTao)],
    ['Free', formatTao(wallet.freeTao)],
    ['Average net APY', positions.length > 0 ? formatPct(netApy) : '—'],
    [SAVED, formatTao(slippageSaved30dTao)],
  ]

  return (
    <AppShell
      route="/app/portfolio"
      title="Portfolio"
      description="What you hold, and what it earns."
      network={network}
      onNetworkChange={onNetworkChange}
      onNavigate={onNavigate}
      actions={
        positions.length > 0 && (
          <div className="flex w-full gap-2 sm:w-auto">
            <Button className="max-sm:flex-1" onClick={() => onNavigate?.('/app/rebalancer')}>
              Rebalance
            </Button>
            <Button
              variant="primary"
              className="max-sm:flex-1"
              onClick={() => onNavigate?.('/app/twap', { side: 'stake' })}
            >
              Stake more
            </Button>
          </div>
        )
      }
    >
      {loading ? (
        <LoadingPortfolio />
      ) : (
        <>
          <p className="text-[40px] font-semibold leading-none tracking-[-0.035em] tabular-nums sm:text-[60px]">
            {formatNumber(totalTao, 2)} <span className="text-muted">TAO</span>
          </p>

          {totalTao > 0 && (
            <div className="mt-8 flex h-3 gap-0.5" aria-hidden="true">
              {positions.map(({ netuid, amountTao }, i) => (
                <span key={netuid} className={cn('min-w-0.5', shade(i))} style={{ flexGrow: amountTao }} />
              ))}
              {wallet.otherStakedTao > 0 && <span className="bg-white/40" style={{ flexGrow: wallet.otherStakedTao }} />}
              {wallet.freeTao > 0 && <span className="bg-white/12" style={{ flexGrow: wallet.freeTao }} />}
            </div>
          )}

          <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-6 lg:grid-cols-4">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="flex items-center gap-2 text-[13px] text-muted">
                  {label === 'Free' && <Swatch className="bg-white/12" />}
                  {label}
                </dt>
                <dd
                  className={cn(
                    'mt-1 text-[17px] font-medium tabular-nums',
                    label === SAVED && slippageSaved30dTao >= 0.005 ? 'text-positive' : 'text-ink'
                  )}
                >
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          {wallet.otherStakedTao > 0 && (
            <p className="mt-6 flex items-center gap-2 text-[13px] text-muted">
              <Swatch className="bg-white/40" />
              <span>
                <span className="tabular-nums text-ink">{formatTao(wallet.otherStakedTao)}</span> of the total is staked
                on root or on subnets Lexeme does not trade.
              </span>
            </p>
          )}

          <Section title="Positions" className="mt-14 sm:mt-16">
            {positions.length > 0 ? (
              <div className="mt-2">
                <Table flush>
                  <thead>
                    <tr>
                      <Th>Subnet</Th>
                      <Th numeric>Staked</Th>
                      <Th numeric className="max-sm:hidden">
                        Share
                      </Th>
                      <Th numeric className="max-lg:hidden">
                        Alpha held
                      </Th>
                      <Th numeric className="max-md:hidden">
                        Alpha price
                      </Th>
                      <Th numeric className="max-lg:hidden">
                        24h
                      </Th>
                      <Th numeric className="max-sm:hidden">
                        Net APY
                      </Th>
                      <Th>
                        <span className="sr-only">Actions</span>
                      </Th>
                    </tr>
                  </thead>
                  <tbody>
                    {positions.map(({ netuid, amountTao, subnet, share }, i) => (
                      <Tr key={netuid}>
                        <Td className="h-16 text-[15px]">
                          <span className="flex items-center gap-3">
                            <Swatch className={shade(i)} />
                            <SubnetName netuid={netuid} className="max-sm:flex-col max-sm:gap-0" />
                          </span>
                        </Td>
                        <Td numeric>
                          {formatTao(amountTao)}
                          <span className="block text-[13px] text-muted sm:hidden">{formatPct(share * 100)}</span>
                        </Td>
                        <Td numeric className="max-sm:hidden">
                          {formatPct(share * 100)}
                        </Td>
                        <Td numeric className="max-lg:hidden">
                          {subnet.alphaPrice > 0 ? formatNumber(amountTao / subnet.alphaPrice) : '—'}
                        </Td>
                        <Td numeric className="max-md:hidden">
                          {formatPrice(subnet.alphaPrice)}
                        </Td>
                        <Td numeric className={cn('max-lg:hidden', changeTone(subnet.change24h))}>
                          {formatChange(subnet.change24h)}
                        </Td>
                        <Td numeric className="max-sm:hidden">
                          {formatPct(subnet.netApy)}
                        </Td>
                        <Td className="w-px pl-6 text-right">
                          <span className="inline-flex gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="max-md:hidden"
                              aria-label={`Set a take-profit on ${subnet.name}`}
                              onClick={() =>
                                onNavigate?.('/app/limits', { netuid, amountTao, watcherKind: 'take-profit' })
                              }
                            >
                              Take profit
                            </Button>
                            <Button
                              size="sm"
                              aria-label={`Unstake from ${subnet.name}`}
                              onClick={() => onNavigate?.('/app/twap', { netuid, amountTao, side: 'unstake' })}
                            >
                              Unstake
                            </Button>
                          </span>
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            ) : (
              <EmptyState
                title="No stake yet"
                action={
                  <>
                    <Button variant="primary" onClick={() => onNavigate?.('/app/twap', { side: 'stake' })}>
                      Stake TAO
                    </Button>
                    <Button onClick={() => onNavigate?.('/app/pools')}>Compare pools</Button>
                  </>
                }
              >
                Stake into a subnet and it shows up here, with what it earns and how the price has moved.
              </EmptyState>
            )}
          </Section>
        </>
      )}
    </AppShell>
  )
}

function Swatch({ className }: { className: string }) {
  return <span className={cn('size-2.5 shrink-0', className)} aria-hidden="true" />
}

function LoadingPortfolio() {
  return (
    <div aria-label="Loading portfolio">
      <span className="block h-12 w-64 animate-pulse rounded bg-white/[0.07]" />
      <span className="mt-8 block h-3 w-full animate-pulse bg-white/[0.07]" />
      <div className="mt-8 grid grid-cols-2 gap-6 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="block h-10 w-28 animate-pulse rounded bg-white/[0.07]" />
        ))}
      </div>
    </div>
  )
}
