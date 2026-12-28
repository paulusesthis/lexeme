import React, { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'

import { shortKey, useValidators, ValidatorPicker } from '../../../components/trade/ValidatorPicker'
import { Button } from '../../../components/ui/Button'
import { LogoLoader } from '../../../components/ui/LogoLoader'
import { useTaoRoute } from '../../../context/TaoRouteContext'
import { api, type HoldingResponse } from '../../../lib/api'
import { cn } from '../../../lib/cn'
import { formatPct, formatTao, subnetLabel } from '../../../lib/format'

/** What the chain charges for this one transaction. Measured on both networks, 2026-12-27. */
const NETWORK_FEE = '0.0004 TAO'

type Props = {
  /** The subnet whose stake is moving. Null closes the dialog. */
  netuid: number | null
  onClose: () => void
  onViewJobs: () => void
}

/** Moves stake to another validator on the same subnet, without unstaking it. */
export function ChangeValidatorDialog({ netuid, onClose, onViewJobs }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [last, setLast] = useState(netuid)
  // A fresh form each time it opens. The old one stays while it fades out, so the dialog does not empty first.
  const [form, setForm] = useState({ netuid, visit: 0 })
  if (netuid !== last) {
    setLast(netuid)
    if (netuid !== null) setForm({ netuid, visit: form.visit + 1 })
  }

  useEffect(() => {
    if (netuid !== null && !dialog.current?.open) dialog.current?.showModal()
    if (netuid === null) dialog.current?.close()
  }, [netuid])

  return (
    <dialog
      ref={dialog}
      aria-labelledby="change-validator-title"
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[460px] scale-[0.96] overflow-y-auto rounded-2xl border border-line-strong bg-raised p-0 text-ink opacity-0 transition-[opacity,scale,display,overlay] transition-discrete duration-200 ease-out backdrop:bg-canvas/80 open:scale-100 open:opacity-100 starting:open:scale-[0.96] starting:open:opacity-0"
    >
      {form.netuid !== null && <Form key={form.visit} netuid={form.netuid} onClose={onClose} onViewJobs={onViewJobs} />}
    </dialog>
  )
}

function Form({ netuid, onClose, onViewJobs }: Props & { netuid: number }) {
  const { network, getSubnet, changeValidator, dryRunReason, realTao, needsUnlock, setWalletOpen } = useTaoRoute()
  const { loading, list } = useValidators(netuid, network)
  const [held, setHeld] = useState<HoldingResponse[] | null>(null)
  const [from, setFrom] = useState<string | null>(null)
  const [to, setTo] = useState<string | null>(null)
  const [state, setState] = useState<'choosing' | 'sending' | 'sent'>('choosing')
  const [error, setError] = useState('')
  const dryRun = dryRunReason !== ''

  useEffect(() => {
    let ignore = false
    api.getHoldings(netuid, network).then(
      (holdings) => !ignore && setHeld(holdings),
      (reason: unknown) => !ignore && setError(message(reason))
    )
    return () => {
      ignore = true
    }
  }, [netuid, network])

  const origin = held?.find(({ hotkey }) => hotkey === from) ?? held?.[0]
  // The recommended validator unless another is chosen. None if the stake is already there.
  const wanted = list?.find(({ hotkey }) => hotkey === to) ?? list?.[0]
  const target = wanted && wanted.hotkey !== origin?.hotkey ? wanted : null
  const onlyOne = list?.length === 1 && !target
  const paysLess = Boolean(origin && target && (target.netApy ?? 0) < (origin.netApy ?? 0))

  const send = async () => {
    if (!origin || !target) return
    setState('sending')
    setError('')
    try {
      // What is on screen is what is sent, even if the recommendation changes meanwhile.
      await changeValidator({ netuid, fromHotkey: origin.hotkey, toHotkey: target.hotkey, dryRun })
      setState('sent')
    } catch (reason) {
      setError(message(reason))
      setState('choosing')
    }
  }

  return (
    <div className="p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="change-validator-title" className="text-lg font-semibold tracking-tight">
            Change validator
          </h2>
          <p className="mt-1 truncate text-sm text-muted">{subnetLabel(getSubnet(netuid))}</p>
        </div>
        <Button variant="ghost" className="-mr-2 -mt-1 w-9 px-0" aria-label="Close" onClick={onClose}>
          <X className="size-4" />
        </Button>
      </div>

      {state === 'sent' ? (
        <div role="status">
          <p className="mt-5 text-pretty text-sm leading-relaxed text-muted">
            {dryRun
              ? 'Simulated. Nothing was signed or sent, and the result is in Jobs.'
              : `Your stake is moving to ${target?.name || 'the new validator'}. It takes about one block.`}
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <Button onClick={onViewJobs}>View jobs</Button>
            <Button variant="primary" onClick={onClose}>
              Done
            </Button>
          </div>
        </div>
      ) : !held || loading ? (
        <p className={cn('mt-5 flex items-center gap-2.5 text-sm', error ? 'text-negative' : 'text-muted')} role="status">
          {error || (
            <>
              <LogoLoader mono className="size-4" />
              Finding your validator
            </>
          )}
        </p>
      ) : !list?.length ? (
        <p className="mt-5 text-pretty text-sm leading-relaxed text-muted">
          {list
            ? 'No validator on this subnet is paying stakers right now, so there is no better one to move to.'
            : 'Validators could not be loaded. Close this and try again.'}
        </p>
      ) : !origin ? (
        <p className="mt-5 text-sm text-muted">You have nothing staked on this subnet.</p>
      ) : (
        <>
          <fieldset className="mt-5">
            <legend className="text-[13px] text-muted">From</legend>
            <div className="mt-2 divide-y divide-line rounded-lg border border-line">
              {held.map((holding) => (
                <Holding
                  key={holding.hotkey}
                  holding={holding}
                  choice={held.length > 1}
                  checked={holding === origin}
                  onChoose={() => {
                    setFrom(holding.hotkey)
                    if (holding.hotkey === to) setTo(null)
                  }}
                />
              ))}
            </div>
          </fieldset>

          {!onlyOne && (
            <div className="mt-5">
              <label htmlFor="change-validator-to" className="mb-2 block text-[13px] text-muted">
                To
              </label>
              <ValidatorPicker
                id="change-validator-to"
                inline
                netuid={netuid}
                network={network}
                value={to}
                onChange={setTo}
                current={origin.hotkey}
              />
            </div>
          )}

          <p className="mt-5 text-pretty text-sm leading-relaxed text-muted" aria-live="polite">
            {onlyOne ? (
              'This is the only validator paying stakers on this subnet, so there is nobody to move to.'
            ) : !target ? (
              'Your stake is already with the validator Lexeme recommends.'
            ) : (
              <>
                All of it moves without being unstaked, so there is no slippage and no swap fee. The network fee is about{' '}
                {NETWORK_FEE}.
                {paysLess && <span className="mt-2 block text-amber-200">The new validator pays less right now.</span>}
              </>
            )}
          </p>
          {error && (
            <p className="mt-3 text-pretty text-sm leading-relaxed text-negative" role="alert">
              {error}
            </p>
          )}

          <Button
            variant="primary"
            className="mt-5 h-10 w-full"
            busy={state === 'sending' && (dryRun ? 'Simulating' : 'Sending')}
            disabled={!target}
            onClick={() => {
              if (!needsUnlock) return void send()
              // This dialog sits above everything, so it has to close for the wallet window to be seen.
              onClose()
              setWalletOpen(true)
            }}
          >
            {needsUnlock ? 'Unlock wallet' : dryRun ? 'Dry run' : 'Change validator'}
          </Button>
          {dryRun && <p className="mt-3 text-pretty text-center text-[13px] text-faint">{dryRunReason}</p>}
          {realTao && (
            <p className="mt-3 text-pretty text-center text-[13px] text-amber-200">
              This moves real stake on mainnet, which Lexeme has not been tested with yet.
            </p>
          )}
        </>
      )}
    </div>
  )
}

/** One validator holding this stake. A choice when there are several, otherwise just stated. */
function Holding({
  holding,
  choice,
  checked,
  onChoose,
}: {
  holding: HoldingResponse
  choice: boolean
  checked: boolean
  onChoose: () => void
}) {
  const Row = choice ? 'label' : 'div'
  return (
    <Row className={cn('flex items-center gap-3 px-3 py-2.5', choice && 'cursor-pointer')}>
      {choice && (
        <input
          type="radio"
          name="change-validator-from"
          checked={checked}
          onChange={onChoose}
          className="size-4 shrink-0 accent-accent"
        />
      )}
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{holding.name || shortKey(holding.hotkey)}</span>
        <span className="mt-0.5 block text-[13px] tabular-nums text-muted" title={holding.hotkey}>
          {holding.name && shortKey(holding.hotkey)}
        </span>
      </span>
      <span className="ml-auto shrink-0 text-right text-sm tabular-nums">
        {formatTao(holding.amountTao)}
        <span className="mt-0.5 block text-[13px] text-muted">
          {holding.paying ? `${formatPct(holding.netApy)} net APY` : 'Not paying stakers'}
        </span>
      </span>
    </Row>
  )
}

function message(reason: unknown) {
  // fetch rejects with a TypeError when the server cannot be reached at all.
  if (reason instanceof TypeError || !(reason instanceof Error)) return 'Could not reach the Lexeme backend.'
  return reason.message
}
