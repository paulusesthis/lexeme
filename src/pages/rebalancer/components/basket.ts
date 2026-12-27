import { quoteTrade, slippageTao } from '../../../lib/trade'
import type { Subnet, TargetWeight } from '../../../data/mockData'

export const DEFAULT_REBALANCE_SLIPPAGE_PCT = 0.5

export type PlanState = 'draft' | 'dry-run' | 'queued'

export type DriftRow = {
  netuid: number
  currentPct: number
  targetPct: number
  /** Current minus target: above zero is overweight. */
  driftPct: number
  hasStake: boolean
}

export type PlanStep = {
  netuid: number
  action: 'Unstake' | 'Stake'
  amountTao: number
  slices: number
  /** Slippage, plus the swap fee on an unstake. A move pays that fee once, on the way out. */
  costTao: number
}

export function totalPct(targets: TargetWeight[]) {
  return targets.reduce((sum, target) => sum + target.pct, 0)
}

/** Build initial target weights directly from the wallet's real staked positions. */
export function targetsFromHoldings(stakedMap: Record<number, number>): TargetWeight[] {
  const entries = Object.entries(stakedMap)
    .map(([k, v]) => ({ netuid: Number(k), weight: Number(v) }))
    .filter((item) => Number.isFinite(item.netuid) && item.weight >= 0.005)
    .sort((a, b) => b.weight - a.weight)
  if (entries.length === 0) return []
  return shareOut(entries)
}

/** Every targeted subnet, then any still held but no longer targeted (target 0%). */
export function buildDrift(
  targets: TargetWeight[],
  stakedMap: Record<number, number> = {},
  totalStaked = 0
): DriftRow[] {
  const hasStake = totalStaked >= 0.005
  if (!hasStake) {
    return targets.map(({ netuid, pct }) => ({
      netuid,
      currentPct: 0,
      targetPct: pct,
      driftPct: 0,
      hasStake: false,
    }))
  }
  const dropped = Object.keys(stakedMap)
    .map(Number)
    .filter((netuid) => (stakedMap[netuid] ?? 0) >= 0.005 && !targets.some((target) => target.netuid === netuid))
    .map((netuid) => ({ netuid, pct: 0 }))

  return [...targets, ...dropped].map(({ netuid, pct }) => {
    const exact = ((stakedMap[netuid] ?? 0) / totalStaked) * 100
    const currentPct = Math.round(exact * 10) / 10
    return { netuid, currentPct, targetPct: pct, driftPct: currentPct - pct, hasStake: true }
  })
}

/** Unstakes run first, so they free the TAO that the stakes spend. */
export function buildPlan(rows: DriftRow[], totalStaked = 0, liveSubnets: Subnet[] = []): PlanStep[] {
  if (totalStaked < 0.005) return []
  return rows
    .filter((row) => row.hasStake && isDrifted(row))
    .sort((a, b) => b.driftPct - a.driftPct)
    .map(({ netuid, driftPct }) => {
      const amountTao = (Math.abs(driftPct) / 100) * totalStaked
      const pool = liveSubnets.find((s) => s.netuid === netuid)
      const liquidityTao = pool?.liquidityTao ?? 1000
      const quote = quoteTrade(liquidityTao, amountTao, {
        maxSlippagePct: DEFAULT_REBALANCE_SLIPPAGE_PCT,
      })
      return {
        netuid,
        action: driftPct > 0 ? 'Unstake' : 'Stake',
        amountTao,
        slices: quote.slices,
        costTao: driftPct > 0 ? quote.costTao : slippageTao(liquidityTao, amountTao),
      }
    })
}

export function isDrifted(row: DriftRow) {
  return Math.abs(row.driftPct) >= 0.05
}

/** Shares 100% out by weight in whole percents, always summing to exactly 100. */
export function shareOut(items: { netuid: number; weight: number }[]): TargetWeight[] {
  if (items.length === 0) return []
  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0)
  const shares = items.map((item) => {
    const exact = totalWeight > 0 ? (item.weight / totalWeight) * 100 : 100 / items.length
    return { netuid: item.netuid, pct: Math.floor(exact), rest: exact % 1 }
  })
  const spare = 100 - shares.reduce((sum, share) => sum + share.pct, 0)
  const roundUp = [...shares].sort((a, b) => b.rest - a.rest).slice(0, spare)
  return shares.map((share) => ({ netuid: share.netuid, pct: share.pct + (roundUp.includes(share) ? 1 : 0) }))
}

export function equalWeight(targets: TargetWeight[]) {
  return shareOut(targets.map(({ netuid }) => ({ netuid, weight: 1 })))
}

/** The three deepest live pools, weighted by their depth. */
export function topLiquidity(liveSubnets: Subnet[] = []) {
  return shareOut(
    [...liveSubnets]
      .sort((a, b) => b.liquidityTao - a.liquidityTao)
      .slice(0, 3)
      .map(({ netuid, liquidityTao }) => ({ netuid, weight: liquidityTao }))
  )
}

export function scaleToFull(targets: TargetWeight[]) {
  return shareOut(targets.map(({ netuid, pct }) => ({ netuid, weight: pct })))
}

export function sameTargets(a: TargetWeight[], b: TargetWeight[]) {
  return a.length === b.length && a.every((target, i) => target.netuid === b[i].netuid && target.pct === b[i].pct)
}
