import React, { useEffect, useMemo, useRef, useState } from 'react'

import { AppShell } from '../../components/layout/AppShell'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { useTaoRoute } from '../../context/TaoRouteContext'
import type { TargetWeight } from '../../data/mockData'
import type { AppScreenProps } from '../../types/routes'
import { AllocationPanel } from './components/AllocationPanel'
import { DriftChart } from './components/DriftChart'
import { RebalancePlan } from './components/RebalancePlan'
import {
  DEFAULT_REBALANCE_SLIPPAGE_PCT,
  buildDrift,
  buildPlan,
  targetsFromHoldings,
  topLiquidity,
  totalPct,
  type PlanState,
} from './components/basket'

type Props = Partial<typeof args> & AppScreenProps

/** Route: /app/rebalancer */
export default function Rebalancer(props: Props) {
  const { state, network = 'testnet', onNetworkChange, onNavigate } = { ...args, ...props }
  const { wallet, subnets, submitRebalance } = useTaoRoute()

  const hasStake = wallet.stakedTao >= 0.005
  const currentTargets = useMemo(() => targetsFromHoldings(wallet.stakedByNetuid), [wallet.stakedByNetuid])
  const defaultLiveTargets = useMemo(
    () => (currentTargets.length > 0 ? currentTargets : topLiquidity(subnets)),
    [currentTargets, subnets]
  )

  const [targets, setTargets] = useState<TargetWeight[]>(() => defaultLiveTargets)
  const [status, setStatus] = useState<PlanState>(() => statusFor(state))
  const contextKey = `${wallet.mode}:${wallet.walletName}:${network}`
  const lastContextRef = useRef(contextKey)
  const userEditedRef = useRef(false)

  // Re-sync targets when switching wallet/network, or when initial live data arrives before any user edit
  useEffect(() => {
    if (lastContextRef.current !== contextKey) {
      lastContextRef.current = contextKey
      userEditedRef.current = false
      setTargets(defaultLiveTargets)
      setStatus('draft')
      return
    }
    if (!userEditedRef.current && defaultLiveTargets.length > 0) {
      setTargets(defaultLiveTargets)
    }
  }, [contextKey, defaultLiveTargets])

  // Finney is dry-run only, so nothing can be queued there.
  useEffect(() => {
    if (network === 'finney') setStatus((current) => (current === 'queued' ? 'draft' : current))
  }, [network])

  const drift = buildDrift(targets, wallet.stakedByNetuid, wallet.stakedTao)

  return (
    <AppShell
      route="/app/rebalancer"
      title="Basket Rebalancer"
      description="Set target weights and move your staked TAO between subnets to match them."
      network={network}
      onNetworkChange={onNetworkChange}
      onNavigate={onNavigate}
    >
      {!hasStake && (
        <Card className="mb-5 flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div>
            <p className="text-sm font-medium text-ink">No staked positions yet</p>
            <p className="mt-0.5 text-xs text-muted">
              Stake TAO into subnets via the TWAP Router first to build positions and unlock rebalancing.
            </p>
          </div>
          <Button size="sm" variant="primary" onClick={() => onNavigate?.('/app/twap')}>
            Stake via TWAP
          </Button>
        </Card>
      )}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[360px_minmax(0,1fr)] xl:grid-cols-[420px_minmax(0,1fr)]">
        <AllocationPanel
          targets={targets}
          currentTargets={currentTargets}
          onChange={(next) => {
            userEditedRef.current = true
            setTargets(next)
            setStatus('draft')
          }}
        />
        <DriftChart rows={drift} />
        <RebalancePlan
          className="lg:col-span-2"
          steps={buildPlan(drift, wallet.stakedTao, subnets)}
          total={totalPct(targets)}
          hasStake={hasStake}
          status={status}
          network={network}
          onDryRun={() => {
            void submitRebalance({
              targets,
              maxSlippagePct: DEFAULT_REBALANCE_SLIPPAGE_PCT,
              intervalBlocks: 25,
              dryRun: true,
            }).then((job) => job && setStatus('dry-run'))
          }}
          onExecute={() => {
            void submitRebalance({
              targets,
              maxSlippagePct: DEFAULT_REBALANCE_SLIPPAGE_PCT,
              intervalBlocks: 25,
              dryRun: false,
            }).then((job) => job && setStatus('queued'))
          }}
          onUseTestnet={() => onNetworkChange?.('testnet')}
          onViewJobs={() => onNavigate?.('/app/jobs')}
        />
      </div>
    </AppShell>
  )
}

export const args = {
  state: 'draft',
}

export const argTypes = {
  state: { control: 'select', options: ['draft', 'over-allocated', 'dry-run', 'queued'] },
}

function statusFor(state: string): PlanState {
  return state === 'dry-run' || state === 'queued' ? state : 'draft'
}
