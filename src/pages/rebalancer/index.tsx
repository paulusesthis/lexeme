import React, { useLayoutEffect, useMemo, useRef, useState } from 'react'

import { AppShell } from '../../components/layout/AppShell'
import { ConfirmMainnet, type MainnetOrder } from '../../components/trade/ConfirmMainnet'
import { Button } from '../../components/ui/Button'
import { LoadingState } from '../../components/ui/LogoLoader'
import { EmptyState, Section } from '../../components/ui/Section'
import { useTaoRoute } from '../../context/TaoRouteContext'
import type { Job, TargetWeight } from '../../data/mockData'
import { formatTao } from '../../lib/format'
import { useOnChange } from '../../lib/useOnChange'
import type { AppScreenProps } from '../../types/routes'
import { AllocationPanel } from './components/AllocationPanel'
import { ChangeList } from './components/ChangeList'
import { PlanActions } from './components/PlanActions'
import {
  DEFAULT_REBALANCE_SLIPPAGE_PCT,
  buildDrift,
  buildPlan,
  sameTargets,
  targetsFromHoldings,
  topLiquidity,
  totalPct,
  type PlanState,
} from './components/basket'

type Props = Partial<typeof args> & AppScreenProps

/** Route: /app/rebalancer */
export default function Rebalancer(props: Props) {
  const { state, network = 'testnet', onNetworkChange, onNavigate } = { ...args, ...props }
  const { wallet, subnets, submitRebalance, realTao } = useTaoRoute()
  const loading = !wallet.balancesKnown

  const hasStake = wallet.stakedTao >= 0.005
  const currentTargets = useMemo(() => targetsFromHoldings(wallet.stakedByNetuid), [wallet.stakedByNetuid])
  const defaultLiveTargets = useMemo(
    // Until the stake has been read, the deepest pools would only be a wrong guess.
    () => (currentTargets.length > 0 ? currentTargets : loading ? [] : topLiquidity(subnets)),
    [currentTargets, loading, subnets]
  )

  const [targets, setTargets] = useState<TargetWeight[]>(() => defaultLiveTargets)
  const [status, setStatus] = useState<PlanState>(() => statusFor(state))
  const [confirming, setConfirming] = useState<MainnetOrder | null>(null)
  const [dryRunJob, setDryRunJob] = useState<Job | null>(null)
  const [pending, setPending] = useState<PlanState | null>(null)
  const sending = useRef(false)
  const contextKey = `${wallet.mode}:${wallet.walletName}:${network}`
  const userEditedRef = useRef(false)

  // Re-sync targets when switching wallet/network, or when initial live data arrives before any user edit
  useOnChange(contextKey, () => {
    userEditedRef.current = false
    setTargets(defaultLiveTargets)
    setStatus('draft')
    setConfirming(null)
  })
  useLayoutEffect(() => {
    if (!userEditedRef.current && defaultLiveTargets.length > 0) setTargets(defaultLiveTargets)
  }, [defaultLiveTargets])

  const drift = buildDrift(targets, wallet.stakedByNetuid, wallet.stakedTao)

  // Untouched targets are the current weights rounded to whole percents. Rounding is not a reason to trade.
  const steps = sameTargets(targets, currentTargets) ? [] : buildPlan(drift, wallet.stakedTao, subnets)
  const cost = steps.reduce((sum, step) => sum + step.costTao, 0)

  const run = async (dryRun: boolean) => {
    // A second click before the first rebalance is placed must not place another.
    if (sending.current) return
    sending.current = true
    setPending(dryRun ? 'dry-run' : 'queued')
    const job = await submitRebalance({
      targets,
      maxSlippagePct: DEFAULT_REBALANCE_SLIPPAGE_PCT,
      intervalBlocks: 25,
      dryRun,
    })
    sending.current = false
    setPending(null)
    if (!job) return
    if (dryRun) setDryRunJob(job)
    setStatus(dryRun ? 'dry-run' : 'queued')
  }

  /** Real TAO asks first. */
  const execute = () => {
    if (!realTao) return void run(false)
    const moved = steps.reduce((sum, step) => sum + (step.action === 'Unstake' ? step.amountTao : 0), 0)
    const names = (action: 'Unstake' | 'Stake') =>
      steps.filter((step) => step.action === action).map((step) => `SN${step.netuid}`).join(', ')
    setConfirming({
      title: 'Rebalance with real TAO?',
      rows: [
        ['Wallet', `${wallet.walletName} (${wallet.address})`],
        ['Moves', `about ${formatTao(moved)}`],
        ['Out of', names('Unstake')],
        ['Into', names('Stake')],
        ['Validators', 'Recommended on each subnet'],
        ['Costs about', formatTao(cost, cost < 0.1 ? 4 : 2)],
      ],
      action: 'Rebalance',
      send: () => void run(false),
    })
  }

  return (
    <AppShell
      route="/app/rebalancer"
      title="Rebalancer"
      description="Choose how your stake should be split. Lexeme works out the trades that get you there."
      network={network}
      onNetworkChange={onNetworkChange}
      onNavigate={onNavigate}
    >
      {loading && targets.length === 0 ? (
        // Without holdings yet there are no targets, and an empty panel would read as a mistake to fix.
        <LoadingState>Reading your stake</LoadingState>
      ) : (
        <div className="grid grid-cols-1 items-start gap-x-16 gap-y-12 lg:grid-cols-[360px_minmax(0,1fr)]">
          <AllocationPanel
            targets={targets}
            currentTargets={currentTargets}
            onChange={(next) => {
              userEditedRef.current = true
              setTargets(next)
              setStatus('draft')
            }}
          >
            <PlanActions
              stepCount={steps.length}
              total={totalPct(targets)}
              hasStake={hasStake}
              status={status}
              dryRun={dryRunJob}
              pending={pending}
              onDryRun={() => void run(true)}
              onExecute={execute}
              onUseTestnet={() => onNetworkChange?.('testnet')}
              onViewJobs={() => onNavigate?.('/app/jobs')}
            />
          </AllocationPanel>

          <Section
            title="What will change"
            aside={
              hasStake && (
                <span className="flex gap-5" aria-hidden="true">
                  <Key className="border border-white/60">Now</Key>
                  <Key className="bg-accent">Target</Key>
                </span>
              )
            }
          >
            {loading ? (
              <LoadingState>Reading your stake</LoadingState>
            ) : hasStake ? (
              <>
                <div className="mt-2">
                  <ChangeList rows={drift} steps={steps} />
                </div>
                <p className="border-t border-line pt-5 text-pretty text-[15px] leading-relaxed text-muted">
                  {steps.length === 0 ? (
                    'Move a target to see the trades it takes.'
                  ) : (
                    <>
                      Costs about <span className="whitespace-nowrap tabular-nums text-ink">{formatTao(cost)}</span> in
                      slippage and swap fees. Each slice stays under {DEFAULT_REBALANCE_SLIPPAGE_PCT}% slippage, and goes to the recommended validator on
                      its new subnet.
                    </>
                  )}
                </p>
              </>
            ) : (
              <EmptyState
                title="No stake to rebalance yet"
                action={
                  <Button variant="primary" onClick={() => onNavigate?.('/app/twap', { side: 'stake' })}>
                    Stake TAO
                  </Button>
                }
              >
                Stake into one or more subnets first. Then come back to shift the balance between them.
              </EmptyState>
            )}
          </Section>
        </div>
      )}
      <ConfirmMainnet order={confirming} onClose={() => setConfirming(null)} />
    </AppShell>
  )
}

function Key({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`size-2 rounded-full ${className}`} />
      {children}
    </span>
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
