import React from 'react'

import { useTaoRoute } from '../../context/TaoRouteContext'
import { formatTao } from '../../lib/format'
import type { Job } from '../../data/mockData'

/** What a dry run worked out, from the order the backend sent back rather than the preview on the page. */
export function DryRunResult({ job }: { job: Job | null }) {
  const { network, mainnetLive, wallet } = useTaoRoute()
  // Only then did the backend look at the wallet too.
  const onWallet = wallet.mode === 'local' && (network === 'testnet' || mainnetLive)
  if (!job) return <span className="text-ink">Dry run finished.</span>
  if (job.pauseReason) {
    return (
      <>
        <span className="text-amber-200">This would not go through.</span> {job.pauseReason}
      </>
    )
  }

  const fits = job.log.length
  const filled = job.log.reduce((sum, slice) => sum + slice.amountTao, 0)
  const lost = ((job.costPct ?? 0) / 100) * filled
  const slices = `${job.totalSlices} ${job.totalSlices === 1 ? 'slice' : 'slices'}`
  return (
    <>
      <span className="text-ink">{onWallet ? 'Dry run passed.' : 'Dry run done.'}</span>{' '}
      {fits < job.totalSlices
        ? `${fits} of ${slices} would go out now, and the rest would wait for your price limit.`
        : `${slices}${
            job.costPct != null
              ? `, costing about ${formatTao(lost, lost < 0.1 ? 4 : 2)}`
              : `, each with up to ${Math.max(...job.log.map((slice) => slice.slippagePct)).toFixed(2)}% slippage`
          }${job.validatorName ? `, staked with ${job.validatorName}` : ''}.`}{' '}
      {onWallet ? 'Your key opens, and your wallet has enough. ' : 'Your balance was not checked. '}
      Nothing was sent.
    </>
  )
}
