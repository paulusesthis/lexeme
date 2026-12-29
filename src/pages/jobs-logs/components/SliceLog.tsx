import React, { useState } from 'react'
import { AlertTriangle, ArrowUpRight } from 'lucide-react'

import { Button } from '../../../components/ui/Button'
import { Table, Td, Th, Tr } from '../../../components/ui/Table'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { blocksToMinutes, formatBlock, formatMinutes, formatPrice, formatTao } from '../../../lib/format'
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
  // Nothing simulated has a transaction, so the column only shows when there is one.
  const hasHash = isOnChain && allSlices.some((slice) => slice.hash)
  const isPausedWithReason = job.status === 'paused' && Boolean(job.pauseReason)

  return (
    <section
      aria-label={`Slice execution log for ${job.label}`}
      className="pb-8 sm:pl-8"
    >
      <p className="mb-3 text-[13px] leading-relaxed text-muted">
        {!isPausedWithReason && `${statusLine(job, currentBlock)} `}
        {job.type === 'Validator' ? (
          'It moves without being unstaked, so there is no slippage.'
        ) : (
          <>
            Slippage cap {job.maxSlippagePct}%, {job.intervalBlocks} {job.intervalBlocks === 1 ? 'block' : 'blocks'}{' '}
            between slices.{limitLine(job, currentBlock)}{costLine(job)}
          </>
        )}
        {job.validatorHotkey && (
          <>
            {' '}
            {job.type === 'Validator' ? 'New validator:' : 'Staked with'} <span className="text-ink">{job.validatorName || 'an unnamed validator'}</span>{' '}
            <span title={job.validatorHotkey}>
              ({job.validatorHotkey.slice(0, 6)}…{job.validatorHotkey.slice(-4)})
            </span>
            .
          </>
        )}
        {!isOnChain && job.status !== 'dry-run' && ' This is play money at live prices, so nothing is sent to the chain.'}
      </p>

      {isPausedWithReason && (
        <div className="mb-3 flex items-start gap-2.5 text-[13px] leading-relaxed text-amber-200">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-400" aria-hidden="true" />
          <span>
            {formatPauseReason(job.pauseReason!)}
            {Boolean(job.inFlight) && ` Slice ${job.inFlight} was already being sent, so it may still go through.`}
          </span>
        </div>
      )}

      {allSlices.length === 0 ? (
        (job.status === 'running' || job.status === 'paused') &&
        !job.inFlight && <p className="text-[13px] text-muted">{job.type === 'Validator' ? 'Nothing' : 'No slices'} sent yet.</p>
      ) : (
        <div className="border-t border-line">
          <div className="hidden max-h-[340px] overflow-y-auto md:block">
            <Table flush>
              <thead>
                <tr>
                  <Th>Slice</Th>
                  <Th>Block</Th>
                  {hasRoute && <Th>Route</Th>}
                  <Th numeric>Amount</Th>
                  <Th numeric>Price</Th>
                  <Th numeric>Slippage</Th>
                  {hasHash && <Th numeric>Transaction</Th>}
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
                          className="inline-flex items-center gap-1 transition-colors hover:text-accent-soft"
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
                      {formatPrice(slice.fillPrice)}
                    </Td>
                    <Td numeric className="h-10">
                      {formatSlip(slice.slippagePct)}
                    </Td>
                    {hasHash && (
                      <Td numeric className="h-10">
                        <CopyHash hash={slice.hash} slice={slice.slice} />
                      </Td>
                    )}
                  </Tr>
                ))}
              </tbody>
            </Table>
          </div>

          <ol className="divide-y divide-line/80 text-[13px] tabular-nums md:hidden">
            {slices.map((slice) => (
              <li key={slice.slice} className="py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium text-ink">
                    #{slice.slice}{' '}
                    {isOnChain && slice.hash ? (
                      <a
                        href={blockExplorerUrl(job.network, slice.block)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-1 inline-flex items-center gap-0.5 text-muted hover:text-accent-soft"
                      >
                        {formatBlock(slice.block)}
                        <ArrowUpRight className="size-3 opacity-70" aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="ml-1 text-muted">{formatBlock(slice.block)}</span>
                    )}
                  </span>
                  {hasHash && <CopyHash hash={slice.hash} slice={slice.slice} />}
                </div>
                {hasRoute && <p className="mt-1 text-muted">{routeOf(slice)}</p>}
                <div className="mt-1 flex justify-between gap-3 text-ink">
                  <span>
                    {formatTao(slice.amountTao)} <span className="text-muted">at</span> {formatPrice(slice.fillPrice)}
                  </span>
                  <span>
                    <span className="font-sans text-muted">Slippage</span> {formatSlip(slice.slippagePct)}
                  </span>
                </div>
              </li>
            ))}
          </ol>

          {remaining > 0 && (
            <div className="flex items-center justify-between border-t border-line py-3 text-[13px] text-muted">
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

const formatSlip = (pct: number) => (pct < 0.005 ? '0.00%' : `-${pct.toFixed(2)}%`)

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

/** " Price limit 0.02060 TAO for another 23 h, then it stops." Empty without a limit. */
function limitLine(job: Job, headBlock: number) {
  if (!job.priceLimit) return ''
  const limit = ` Price limit ${formatPrice(job.priceLimit)} TAO`
  if (!job.expiresAtBlock || (job.status !== 'running' && job.status !== 'paused')) return `${limit}.`
  const left = job.expiresAtBlock - headBlock
  const send = job.onExpiry === 'send'
  if (left <= 0) return send ? `${limit} no longer applies, because its time ran out.` : `${limit}. Its time ran out.`
  return `${limit} for another ${formatMinutes(blocksToMinutes(left))}, then ${send ? 'the rest is sent anyway' : 'it stops'}.`
}

/** " In all it cost 2.07%, or 1.04 TAO, ..." Empty until something fills, and for a rebalance. */
function costLine(job: Job) {
  if (job.costPct == null || job.log.length < 2) return ''
  const filled = job.log.reduce((sum, slice) => sum + slice.amountTao, 0)
  const lost = Math.abs((job.costPct / 100) * filled)
  const result = job.costPct < 0 ? 'came out ahead by' : 'cost'
  return ` In all, the order ${job.status === 'running' || job.status === 'paused' ? 'has so far ' : ''}${result} ${Math.abs(job.costPct).toFixed(2)}% (about ${formatTao(lost, lost < 0.1 ? 4 : 2)}) against the price before its first slice, swap fee included. The slippage below is each slice on its own.`
}

/** What happens next, or how it ended. */
function statusLine(job: Job, headBlock: number) {
  const done = job.log.length
  const last = job.log[done - 1]?.block ?? headBlock
  if (job.type === 'Validator') {
    if (job.inFlight) return job.status === 'aborted' ? 'Aborted, but the move was already being sent, so it may still go through.' : 'The move is being sent now.'
    if (job.status === 'running') return 'The move goes out with the next block.'
    if (job.status === 'completed') return `Moved in block ${formatBlock(last)}.`
    if (job.status === 'aborted') return done > 0 ? `The abort came too late. The move went through in block ${formatBlock(last)}.` : 'Aborted before it was sent. Your stake has not moved.'
    if (job.status === 'dry-run') return 'Simulated. Nothing was signed or submitted.'
  }
  switch (job.status) {
    case 'running': {
      if (job.inFlight) return `Slice ${job.inFlight} is being sent now.`
      if (job.waitingForPrice) return `Slice ${done + 1} is waiting, because it would push the price past your limit.`
      const next = last + job.intervalBlocks
      const remainingBlocks = next - headBlock
      if (done === 0 || remainingBlocks <= 0) return `Slice ${done + 1} is due now.`
      return `Slice ${done + 1} is due at block ${formatBlock(next)}, in about ${remainingBlocks * blockSeconds}s.`
    }
    case 'paused':
      return job.pauseReason
        ? formatPauseReason(job.pauseReason)
        : `Paused after slice ${done}. Nothing is sent until you resume.`
    case 'aborted': {
      const unsent = job.totalSlices - done
      if (job.inFlight) return `Aborted. Slice ${job.inFlight} was already being sent, so it may still go through.`
      if (done === 0) return 'Aborted before anything was sent.'
      if (unsent === 0) return 'The abort came too late. Every slice had already been sent.'
      return `Aborted after slice ${done}. The other ${unsent === 1 ? 'one was' : `${unsent} were`} never sent.`
    }
    case 'expired':
      return `Time ran out with ${done} of ${job.totalSlices} slices filled. The rest was not sent.`
    case 'dry-run':
      if (job.pauseReason) return `Simulated against live pools. It would not go through: ${job.pauseReason}`
      if (done < job.totalSlices) {
        return `Simulated against live pools. ${done} of ${job.totalSlices} slices fit the price limit, and the rest would wait.`
      }
      return 'Simulated against live pools. Nothing was signed or submitted.'
    default:
      return done === 1 ? `Filled in block ${formatBlock(last)}.` : `All ${done} slices filled by block ${formatBlock(last)}.`
  }
}
