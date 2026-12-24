import React, { useState } from 'react'

import { Button } from '../../../components/ui/Button'
import { Card, CardHeader } from '../../../components/ui/Card'
import { Pill } from '../../../components/ui/Pill'
import { Table, Td, Th, Tr } from '../../../components/ui/Table'
import { formatBlock, formatTao } from '../../../lib/format'
import type { TradeQuote } from '../../../lib/trade'
import { formatBlockTime, formatImpact } from './schedule'
import type { Slice } from './types'

const SHORT = 10

export function ScheduleCard({
  quote,
  slices,
  intervalBlocks,
}: {
  quote: TradeQuote
  slices: Slice[]
  intervalBlocks: number
}) {
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? slices : slices.slice(0, SHORT)

  return (
    <Card>
      <CardHeader title="Slice Schedule">
        {slices.length > 0 && (
          <p className="font-mono text-xs text-muted">
            {quote.slices} × {formatTao(quote.sliceTao)} · ~{formatBlockTime(quote.slices * intervalBlocks)}
          </p>
        )}
      </CardHeader>
      {slices.length === 0 ? (
        <p className="p-5 text-sm text-muted">Enter an amount to see its slices.</p>
      ) : (
        <Table className="min-w-[540px]">
          <thead>
            <tr>
              <Th>Slice #</Th>
              <Th numeric>Amount</Th>
              <Th numeric>Target Block</Th>
              <Th numeric>Est. Impact %</Th>
              <Th numeric>Status</Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((slice) => (
              <Tr key={slice.index}>
                <Td className="h-11 font-mono text-[13px] text-muted">{slice.index}</Td>
                <Td numeric className="h-11">
                  {formatTao(slice.amountTao)}
                </Td>
                <Td numeric className="h-11">
                  {formatBlock(slice.block)}
                </Td>
                <Td numeric className="h-11">
                  {formatImpact(slice.impactPct)}
                </Td>
                <Td numeric className="h-11">
                  <Pill
                    tone={slice.status === 'Verified' || slice.status === 'Submitted' ? 'positive' : 'neutral'}
                    dot={slice.status === 'Submitted'}
                  >
                    {slice.status}
                  </Pill>
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      {slices.length > SHORT && (
        <div className="border-t border-line p-2">
          <Button variant="ghost" className="w-full" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
            {showAll ? `Show first ${SHORT}` : `Show all ${slices.length} slices`}
          </Button>
        </div>
      )}
    </Card>
  )
}
