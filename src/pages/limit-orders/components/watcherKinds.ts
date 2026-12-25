import type { WatcherKind } from '../../../data/mockData'

export type KindInfo = {
  label: string
  /** Which way the price has to move for the order to fire. */
  direction: 'up' | 'down'
  side: 'stake' | 'unstake'
  /** Target offered when the order type is picked, in percent from spot. */
  defaultPct: number
}

export const watcherKinds: Record<WatcherKind, KindInfo> = {
  'limit-stake': { label: 'Limit stake', direction: 'down', side: 'stake', defaultPct: -5 },
  'take-profit': { label: 'Take profit', direction: 'up', side: 'unstake', defaultPct: 10 },
  'stop-loss': { label: 'Stop loss', direction: 'down', side: 'unstake', defaultPct: -10 },
}

/** Percent the price has to move from spot to reach target; negative is a fall. NaN without a live price. */
export function percentToTarget(spot: number, target: number) {
  return spot > 0 ? (target / spot - 1) * 100 : NaN
}
