import type { NetworkId } from '../data/mockData'

export type AppRoute = '/app/pools' | '/app/twap' | '/app/limits' | '/app/rebalancer' | '/app/jobs'
export type Route = '/' | AppRoute

/** The five app pages, in tab order. */
export const appPages: { route: AppRoute; label: string }[] = [
  { route: '/app/pools', label: 'Pool Explorer' },
  { route: '/app/twap', label: 'TWAP Router' },
  { route: '/app/limits', label: 'Limit Orders' },
  { route: '/app/rebalancer', label: 'Rebalancer' },
  { route: '/app/jobs', label: 'Jobs & Logs' },
]

/** The subnet and size being worked on; it follows the user between pages. */
export type TradeDraft = { netuid: number; amountTao: number }

/** Go to a route, optionally carrying a subnet and/or trade size there. */
export type Navigate = (route: Route, trade?: Partial<TradeDraft>) => void

/** What the design passes every app screen. All optional, so a screen also draws alone. */
export type AppScreenProps = {
  network?: NetworkId
  onNetworkChange?: (network: NetworkId) => void
  trade?: TradeDraft
  onNavigate?: Navigate
}
