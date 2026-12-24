import type { WatcherKind } from '../../../data/mockData'

export type KindInfo = {
  label: string
  /** Which way the price has to move for the order to fire. */
  direction: 'up' | 'down'
  side: 'stake' | 'unstake'
  tone: 'neutral' | 'positive' | 'negative'
  /** Target offered when the order type is picked, in percent from spot. */
  defaultPct: number
}

export const watcherKinds: Record<WatcherKind, KindInfo> = {
  'limit-stake': { label: 'Limit Stake', direction: 'down', side: 'stake', tone: 'neutral', defaultPct: -5 },
  'take-profit': { label: 'Take-Profit', direction: 'up', side: 'unstake', tone: 'positive', defaultPct: 10 },
  'stop-loss': { label: 'Stop-Loss', direction: 'down', side: 'unstake', tone: 'negative', defaultPct: -10 },
}

/** 0.01683, one digit finer than spot so a -5% target is not rounded away. */
export function formatPrice(price: number) {
  return price.toFixed(5)
}

/** Percent the price has to move from spot to reach target; negative is a fall. */
export function percentToTarget(spot: number, target: number) {
  return (target / spot - 1) * 100
}
