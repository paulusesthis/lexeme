import React, { useEffect, useState } from 'react'

import { AppShell } from '../../components/layout/AppShell'
import { Button } from '../../components/ui/Button'
import { LoadingState } from '../../components/ui/LogoLoader'
import { EmptyState, Section } from '../../components/ui/Section'
import { SubnetName } from '../../components/ui/SubnetName'
import { Table, Td, Th, Tr } from '../../components/ui/Table'
import { TaoLogo } from '../../components/ui/TaoLogo'
import { useTaoRoute } from '../../context/TaoRouteContext'
import { api, type WalletResponse } from '../../lib/api'
import { cn } from '../../lib/cn'
import { changeTone, formatChange, formatNumber, formatPct, formatPrice, formatTao, subnetLabel } from '../../lib/format'
import type { AppScreenProps } from '../../types/routes'

import { ChangeValidatorDialog } from './components/ChangeValidatorDialog'

/** Shades for the largest positions, strongest first. The rest share the last one. */
const SHADES = ['bg-accent', 'bg-accent/75', 'bg-accent/55', 'bg-accent/40', 'bg-accent/25']
const shade = (index: number) => SHADES[Math.min(index, SHADES.length - 1)]

type HeldApy = Record<number, number | null>
/** Kept between visits, so coming back to this page does not blank the figures. */
const savedApy = new Map<string, HeldApy>()

/** What this wallet's own validators pay on each subnet. Null until read. Read again whenever the balances are. */
function useHeldApy(wallet: WalletResponse) {
  const key = `${wallet.network}:${wallet.mode}:${wallet.fullAddress}`
  const [, setReads] = useState(0)

  useEffect(() => {
    if (!wallet.balancesKnown) return
    api.getHeldApy(wallet.network).then(
      (apy) => {
        savedApy.set(key, apy)
        setReads((n) => n + 1)
      },
      () => undefined // Keep the last figures. The next refresh tries again.
    )
  }, [key, wallet])

  return savedApy.get(key) ?? null
}

/** Route: /app/portfolio */
export default function Portfolio({ network = 'testnet', onNetworkChange, onNavigate }: AppScreenProps) {
  const { loading, wallet, getSubnet } = useTaoRoute()
  const heldApy = useHeldApy(wallet)
  const [changing, setChanging] = useState<number | null>(null)

  const held = Object.entries(wallet.stakedByNetuid)
    .map(([netuid, amountTao]) => ({ netuid: Number(netuid), amountTao: Number(amountTao) }))
    .filter(({ netuid, amountTao }) => Number.isFinite(netuid) && amountTao >= 0.005)
    .sort((a, b) => b.amountTao - a.amountTao)
  const stakedTao = held.reduce((sum, { amountTao }) => sum + amountTao, 0)
  const positions = held.map((position) => ({
    ...position,
    subnet: getSubnet(position.netuid),
    share: position.amountTao / stakedTao,
    netApy: heldApy?.[position.netuid] ?? null,
  }))
  const totalTao = wallet.freeTao + wallet.stakedTao + wallet.otherStakedTao

  // One unknown yield makes the average unknown; leaving it out would overstate the rest.
  const netApy = positions.reduce<number | null>(
    (sum, position) => (sum === null || position.netApy === null ? null : sum + position.netApy * position.share),
    0
  )

  const facts: [string, string][] = [
    ['Staked', formatTao(wallet.stakedTao)],
    ['Free', formatTao(wallet.freeTao)],
    ['Average net APY', positions.length > 0 ? formatPct(netApy) : '—'],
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
      {loading || !wallet.balancesKnown ? (
        <LoadingState>Reading your balances</LoadingState>
      ) : (
        <>
          <p className="flex items-center gap-[0.28em] text-[32px] font-semibold leading-none tracking-[-0.035em] tabular-nums sm:text-[60px]">
            <TaoLogo />
            <span>
              {formatNumber(totalTao, 2)}
              <span className="sr-only"> TAO</span>
            </span>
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

          <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt className="flex items-center gap-2 text-[13px] text-muted">
                  {label === 'Free' && <Swatch className="bg-white/12" />}
                  {label}
                </dt>
                <dd className="mt-1 text-[17px] font-medium tabular-nums text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          {wallet.otherStakedTao > 0 && (
            <p className="mt-6 flex items-center gap-2 text-[13px] text-muted">
              <Swatch className="bg-white/40" />
              <span>
                <span className="tabular-nums text-ink">{formatTao(wallet.otherStakedTao)}</span> of the total is staked
                on root or on subnets that are not open for trading.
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
                    {positions.map(({ netuid, amountTao, subnet, share, netApy }, i) => (
                      <Tr key={netuid}>
                        <Td className="h-16 text-[15px] max-lg:w-full max-lg:max-w-0">
                          <span className="flex min-w-0 items-center gap-3">
                            <Swatch className={shade(i)} />
                            <span className="flex min-w-0 flex-col items-start gap-1 max-xl:py-3">
                              <SubnetName logo netuid={netuid} className="min-w-0 max-w-full" />
                              <button
                                type="button"
                                aria-label={`Change validator on ${subnetLabel(subnet)}`}
                                onClick={() => setChanging(netuid)}
                                className="relative text-[13px] text-muted transition-[color] duration-150 ease-out after:absolute after:-inset-x-2 after:-inset-y-1.5 hover:text-ink xl:hidden"
                              >
                                Change validator
                              </button>
                            </span>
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
                          {formatPct(netApy)}
                        </Td>
                        <Td className="w-px text-right sm:pl-6">
                          <span className="inline-flex gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="max-xl:hidden"
                              aria-label={`Change validator on ${subnetLabel(subnet)}`}
                              onClick={() => setChanging(netuid)}
                            >
                              Change validator
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="max-md:hidden"
                              aria-label={`Set a take-profit on ${subnetLabel(subnet)}`}
                              onClick={() =>
                                onNavigate?.('/app/limits', { netuid, watcherKind: 'take-profit' })
                              }
                            >
                              Take profit
                            </Button>
                            <Button
                              size="sm"
                              aria-label={`Unstake from ${subnetLabel(subnet)}`}
                              onClick={() => onNavigate?.('/app/twap', { netuid, side: 'unstake' })}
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
      <ChangeValidatorDialog
        netuid={changing}
        onClose={() => setChanging(null)}
        onViewJobs={() => {
          setChanging(null)
          onNavigate?.('/app/jobs')
        }}
      />
    </AppShell>
  )
}

function Swatch({ className }: { className: string }) {
  return <span className={cn('size-2.5 shrink-0', className)} aria-hidden="true" />
}
