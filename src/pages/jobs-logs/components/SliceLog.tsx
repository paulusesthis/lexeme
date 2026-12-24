import React, { useState } from 'react'
import { AlertTriangle, ArrowUpRight, Layers } from 'lucide-react'

import { Button } from '../../../components/ui/Button'
import { Table, Td, Th, Tr } from '../../../components/ui/Table'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { formatBlock, formatTao } from '../../../lib/format'
import { blockSeconds, type Job, type JobSlice } from '../../../data/mockData'

import { CopyHash } from './CopyHash'

const PAGE_SIZE = 25

/** Recessed rounded execution drawer showing slice fills, status callouts, and explorer links. */
export function SliceLog({ job }: { job: Job }) {
  const { currentBlock, wallet } = useTaoRoute()
  const isOnChain = wallet.mode === 'local'
  const [limit, setLimit] = useState(PAGE_SIZE)
  const allSlices = [...job.log].reverse()
  const slices = allSlices.slice(0, limit)
  const remaining = allSlices.length - slices.length
  const hasRoute = allSlices.some((slice) => slice.fromNetuid != null && slice.toNetuid != null)
  const isPausedWithReason = job.status === 'paused' && Boolean(job.pauseReason)

  return (
    <section
      aria-label={`Slice execution log for ${job.id}`}
      className="border-t border-line/80 bg-canvas/75 px-4 py-4 sm:px-5"
    >
      {/* Top header + status callout */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-ink">
          <Layers className="size-3.5 text-[#93c5fd]" aria-hidden="true" />
          <span>Execution Log</span>
          <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted">
            {allSlices.length} {allSlices.length === 1 ? 'slice' : 'slices'}
          </span>
          <span className="hidden text-muted sm:inline">· Every {job.intervalBlocks} blocks</span>
        </div>
        {!isPausedWithReason && <p className="text-xs text-muted">{statusLine(job, currentBlock)}</p>}
      </div>

      {isPausedWithReason && (
        <div className="mb-3 flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-amber-400/[0.07] px-3.5 py-2.5 text-xs leading-relaxed text-amber-200">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-400" aria-hidden="true" />
          <span>{formatPauseReason(job.pauseReason!)}</span>
        </div>
      )}

      {allSlices.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-card/50 px-4 py-6 text-center text-xs text-muted">
          No slices have been executed yet.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line/80 bg-card/70">
          <div className="hidden max-h-[340px] overflow-y-auto md:block">
            <Table>
              <thead>
                <tr>
                  <Th>Slice</Th>
                  <Th>Block</Th>
                  {hasRoute && <Th>Route</Th>}
                  <Th numeric>Amount</Th>
                  <Th numeric>Fill Price</Th>
                  <Th numeric>Slippage</Th>
                  <Th numeric>Extrinsic</Th>
                </tr>
              </thead>
              <tbody>
                {slices.map((slice) => (
                  <Tr key={slice.slice}>
                    <Td className="h-10 font-mono text-[13px] font-medium text-ink">#{slice.slice}</Td>
                    <Td className="h-10 font-mono text-[13px] text-muted">
                      {isOnChain && slice.hash ? (
                        <a
                          href={blockExplorerUrl(job.network, slice.block)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 transition-colors hover:text-[#93c5fd]"
                          title={`Inspect block ${formatBlock(slice.block)} on explorer`}
                        >
                          {formatBlock(slice.block)}
                          <ArrowUpRight className="size-3 opacity-70" aria-hidden="true" />
                        </a>
                      ) : (
                        formatBlock(slice.block)
                      )}
                    </Td>
                    {hasRoute && <Td className="h-10 font-mono text-[13px] text-muted">{routeOf(slice)}</Td>}
                    <Td numeric className="h-10">
                      {formatTao(slice.amountTao)}
                    </Td>
                    <Td numeric className="h-10">
                      {slice.fillPrice.toFixed(5)}
                    </Td>
                    <Td numeric className="h-10">
                      -{slice.slippagePct.toFixed(2)}%
                    </Td>
                    <Td numeric className="h-10">
                      <CopyHash hash={slice.hash} slice={slice.slice} />
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </div>

          <ol className="divide-y divide-line/80 font-mono text-xs md:hidden">
            {slices.map((slice) => (
              <li key={slice.slice} className="px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium text-ink">
                    #{slice.slice}{' '}
                    {isOnChain && slice.hash ? (
                      <a
                        href={blockExplorerUrl(job.network, slice.block)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-1 inline-flex items-center gap-0.5 text-muted hover:text-[#93c5fd]"
                      >
                        {formatBlock(slice.block)}
                        <ArrowUpRight className="size-3 opacity-70" aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="ml-1 text-muted">{formatBlock(slice.block)}</span>
                    )}
                  </span>
                  <CopyHash hash={slice.hash} slice={slice.slice} />
                </div>
                {hasRoute && <p className="mt-1 text-muted">{routeOf(slice)}</p>}
                <div className="mt-1 flex justify-between gap-3 text-ink">
                  <span>
                    {formatTao(slice.amountTao)} <span className="text-muted">at</span> {slice.fillPrice.toFixed(5)}
                  </span>
                  <span>
                    <span className="font-sans text-muted">Slippage</span> -{slice.slippagePct.toFixed(2)}%
                  </span>
                </div>
              </li>
            ))}
          </ol>

          {remaining > 0 && (
            <div className="flex items-center justify-between border-t border-line/80 bg-canvas/40 px-4 py-2.5 text-xs text-muted">
              <span>
                Showing {slices.length} of {allSlices.length} slices
              </span>
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={() => setLimit((n) => n + 50)}>
                  Load 50 more
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setLimit(allSlices.length)}>
                  Show all
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function blockExplorerUrl(network: Job['network'], block: number) {
  if (network === 'finney') return `https://taostats.io/block/${block}`
  return `https://polkadot.js.org/apps/?rpc=wss%3A%2F%2Ftest.finney.opentensor.ai%3A443#/explorer/query/${block}`
}

function routeOf(slice: JobSlice) {
  return `SN${slice.fromNetuid} → SN${slice.toNetuid}`
}

const FRIENDLY_CHAIN_ERRORS: Record<string, string> = {
  SubtokenDisabled: 'Staking is currently disabled on this subnet by its owner. Try another subnet.',
  AmountTooLow: "Amount is below Bittensor's minimum stake or unstake limit.",
  NotEnoughBalanceToStake: 'Not enough free TAO in your wallet to cover this slice and network fee.',
  NotEnoughStakeToWithdraw: 'Not enough staked Alpha on this subnet to unstake that amount.',
  SlippageTooHigh: 'Pool price moved past your slippage limit before execution.',
  InsufficientLiquidity: 'Not enough liquidity in this subnet pool for this slice.',
  HotKeyNotRegisteredInSubNet: 'The selected validator hotkey is not registered on this subnet.',
  TxRateLimitExceeded: 'Too many transactions sent too quickly. Wait a block and resume.',
  SubNetworkDoesNotExist: 'This subnet does not exist on the selected network.',
}

function formatPauseReason(reason: string): string {
  // Match raw Python dicts like "Paused on slice 1: On-chain error: {'type': 'Module', 'name': 'SubtokenDisabled', ...}"
  const nameMatch = reason.match(/'name':\s*'([^']+)'/)
  const sliceMatch = reason.match(/slice\s+(\d+)/i)
  const prefix = sliceMatch ? `Paused on slice ${sliceMatch[1]}: ` : ''
  if (nameMatch) {
    const code = nameMatch[1]
    if (FRIENDLY_CHAIN_ERRORS[code]) return `${prefix}${FRIENDLY_CHAIN_ERRORS[code]}`
    const docsMatch = reason.match(/'docs':\s*\['([^']+)'/)
    return `${prefix}${docsMatch ? docsMatch[1] : code}`
  }
  return reason
}

/** What happens next, or how it ended. */
function statusLine(job: Job, headBlock: number) {
  const done = job.log.length
  const last = job.log[done - 1]?.block ?? headBlock
  switch (job.status) {
    case 'running': {
      const blocksAhead = headBlock > last ? headBlock - last : 0
      const wait = Math.floor(blocksAhead / job.intervalBlocks) + 1
      const next = last + wait * job.intervalBlocks
      const remainingBlocks = Math.max(1, next - headBlock)
      return `Slice ${done + 1} is due at block ${formatBlock(next)}, in about ${remainingBlocks * blockSeconds}s.`
    }
    case 'paused':
      return job.pauseReason
        ? formatPauseReason(job.pauseReason)
        : `Paused after slice ${done}. Nothing is sent until you resume.`
    case 'aborted':
      return `Aborted after slice ${done}. The other ${job.totalSlices - done} were never sent.`
    case 'dry-run':
      return 'Simulated against live pools. Nothing was signed or submitted.'
    default:
      return `All ${done} slices filled by block ${formatBlock(last)}.`
  }
}
