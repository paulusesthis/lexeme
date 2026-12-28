import { MAX_SLICES, priceImpactPct, type TradeQuote } from '../../../lib/trade'
import { currentBlock as fallbackBlock } from '../../../data/mockData'
import type { Order, OrderState, Slice } from './types'

/** One entry per slice. Each trades against the pool the ones before it left behind. */
export function buildSchedule(
  quote: TradeQuote,
  liquidityTao: number,
  order: Order,
  state: OrderState,
  headBlock: number = fallbackBlock,
  /** How many slices the price limit lets out now. */
  goesNow: number = quote.slices
): Slice[] {
  if (quote.sliceTao <= 0 || quote.slices > MAX_SLICES) return []
  const baseBlock = headBlock > 0 ? headBlock : fallbackBlock
  return Array.from({ length: quote.slices }, (_, i) => ({
    index: i + 1,
    amountTao: quote.sliceTao,
    block: baseBlock + i * order.intervalBlocks,
    impactPct: priceImpactPct(liquidityTao + i * quote.sliceTao, quote.sliceTao),
    waits: i >= goesNow,
    status: sliceStatus(i, state),
  }))
}

function sliceStatus(i: number, state: OrderState): Slice['status'] {
  if (state === 'dry-run') return 'Simulated'
  if (state === 'started') return i === 0 ? 'Submitted' : 'Queued'
  return 'Planned'
}

/** 4.18 → "-4.18%" */
export function formatImpact(pct: number) {
  return `${pct >= 0.005 ? '-' : ''}${pct.toFixed(2)}%`
}
