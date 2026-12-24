import React from 'react'

import { Button } from '../../../components/ui/Button'
import { Pill } from '../../../components/ui/Pill'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { priceImpactPct, quoteTrade } from '../../../lib/trade'
import { exampleTrade } from '../../../data/mockData'
import type { Navigate } from '../../../types/routes'

export function TwapPreview({ onNavigate }: { onNavigate?: Navigate }) {
  const { getSubnet } = useTaoRoute()
  const pool = getSubnet(exampleTrade.netuid)
  const quote = quoteTrade(pool.liquidityTao, exampleTrade.amountTao, {
    maxSlippagePct: exampleTrade.maxSlippagePct,
  })
  const sliceTao = quote.sliceTao
  const maxPct = Math.max(1.5, Math.ceil(priceImpactPct(pool.liquidityTao, MAX_TAO) * 1.25 * 2) / 2)
  const y = (pct: number) => Math.min(98, (pct / maxPct) * 100)
  const curve = Array.from({ length: 31 }, (_, i) => {
    const tao = (i / 30) * MAX_TAO
    return `${i ? 'L' : 'M'}${x(tao).toFixed(2)} ${(100 - y(priceImpactPct(pool.liquidityTao, tao))).toFixed(2)}`
  }).join('')

  const open = () => onNavigate?.('/app/twap', { netuid: exampleTrade.netuid, amountTao: exampleTrade.amountTao })
  return (
    <div onClick={open} className="grid flex-1 cursor-pointer md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="flex flex-col gap-4 border-b border-line px-5 py-4 md:border-b-0 md:border-r md:py-5">
        <dl className="grid grid-cols-2 gap-4">
          <div>
            <dt className="text-[13px] text-muted">TWAP, {quote.slices} slices</dt>
            <dd className="mt-1 font-mono text-2xl font-medium text-positive sm:text-[28px]">
              -{quote.twapPct.toFixed(2)}%
            </dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Instant swap</dt>
            <dd className="mt-1 font-mono text-2xl font-medium text-negative sm:text-[28px]">
              -{quote.instantPct.toFixed(2)}%
            </dd>
          </div>
        </dl>
        <div className="my-auto hidden md:block">
          <div className="flex gap-1.5" aria-hidden="true">
            {Array.from({ length: Math.min(quote.slices, 16) }, (_, i) => (
              <span key={i} className="h-10 flex-1 rounded-[3px] bg-positive/80" />
            ))}
          </div>
          <div className="mt-2.5 flex justify-between font-mono text-xs text-muted">
            <span>
              {quote.slices} × {sliceTao.toFixed(1)} TAO
            </span>
            <span>{exampleTrade.maxSlippagePct}% cap</span>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <Pill tone="positive">+{quote.savedTao.toFixed(2)} TAO</Pill>
          <Button
            size="sm"
            onClick={(event) => {
              event.stopPropagation()
              open()
            }}
          >
            Start TWAP
          </Button>
        </div>
      </div>

      <figure className="flex min-w-0 flex-col px-5 py-4 md:py-5">
        <figcaption className="text-[13px] text-muted">
          Price impact by swap size, SN{pool.netuid} {pool.name} pool ({pool.liquidityTao.toLocaleString()} TAO depth)
        </figcaption>
        <div className="relative mt-3 min-h-32 flex-1 border-b border-line-strong md:min-h-44">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full"
            fill="none"
            aria-hidden="true"
          >
            {[0.25, 0.5, 0.75].map((ratio) => (
              <path key={ratio} d={`M0 ${100 - ratio * 100}H100`} className="stroke-line" vectorEffect="non-scaling-stroke" />
            ))}
            <path
              d={`M0 ${100 - y(exampleTrade.maxSlippagePct)}H100`}
              className="stroke-muted"
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
            <path d={curve} className="stroke-ink" strokeWidth="1.75" vectorEffect="non-scaling-stroke" />
          </svg>
          <Dot tao={sliceTao} yPct={y(quote.twapPct)} className="bg-positive" />
          <Dot tao={exampleTrade.amountTao} yPct={y(quote.instantPct)} className="bg-negative" />
          <div
            className="absolute font-mono text-[11px] leading-4 text-positive sm:text-xs"
            style={{ left: `${x(sliceTao)}%`, bottom: '53%' }}
          >
            {sliceTao.toFixed(1)} TAO slice
            <br />-{quote.twapPct.toFixed(2)}%
          </div>
          <div
            className="absolute text-right font-mono text-[11px] leading-4 text-negative sm:text-xs"
            style={{ right: `${100 - x(exampleTrade.amountTao)}%`, bottom: '73%' }}
          >
            {exampleTrade.amountTao} TAO at once
            <br />-{quote.instantPct.toFixed(2)}%
          </div>
        </div>
        <div className="mt-2 flex justify-between font-mono text-[11px] text-muted" aria-hidden="true">
          <span>0</span>
          <span>25</span>
          <span>50</span>
          <span>75 TAO</span>
        </div>
      </figure>
    </div>
  )
}

function Dot({ tao, yPct, className }: { tao: number; yPct: number; className: string }) {
  return (
    <span
      className={`absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full ring-4 ring-card ${className}`}
      style={{ left: `${x(tao)}%`, bottom: `${yPct}%` }}
      aria-hidden="true"
    />
  )
}

const MAX_TAO = 75
const x = (tao: number) => (tao / MAX_TAO) * 100
