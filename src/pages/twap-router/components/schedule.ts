import type { TradeQuote } from '../../../lib/trade'
import { blockSeconds, currentBlock as fallbackBlock } from '../../../data/mockData'
import type { Order, OrderState, Slice } from './types'

/** One entry per slice. Their impacts average out to the quote's twapPct. */
export function buildSchedule(
  quote: TradeQuote,
  order: Order,
  state: OrderState,
  headBlock: number = fallbackBlock
): Slice[] {
  if (quote.sliceTao <= 0) return []
  const baseBlock = headBlock > 0 ? headBlock : fallbackBlock
  // The first slice meets an untouched pool; the rest carry a little of the one before.
  const first = quote.twapPct * 0.985
  const rest = quote.slices > 1 ? (quote.twapPct * quote.slices - first) / (quote.slices - 1) : first
  return Array.from({ length: quote.slices }, (_, i) => ({
    index: i + 1,
    amountTao: quote.sliceTao,
    block: baseBlock + (i + 1) * order.intervalBlocks,
    impactPct: Math.min(order.maxSlippagePct, i === 0 ? first : rest),
    status: sliceStatus(i, state),
  }))
}

function sliceStatus(i: number, state: OrderState): Slice['status'] {
  if (state === 'dry-run') return 'Verified'
  if (state === 'started') return i === 0 ? 'Submitted' : 'Queued'
  return 'Planned'
}

/** 10 blocks → "2 min", 600 blocks → "2 h" */
export function formatBlockTime(blocks: number) {
  const minutes = Math.round((blocks * blockSeconds) / 60)
  if (minutes < 60) return `${minutes} min`
  const rest = minutes % 60
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ''}`
}

/** 4.18 → "-4.18%" */
export function formatImpact(pct: number) {
  return `${pct >= 0.005 ? '-' : ''}${pct.toFixed(2)}%`
}
