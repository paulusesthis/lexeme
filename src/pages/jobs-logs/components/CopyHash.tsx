import React, { useEffect, useState } from 'react'
import { Check, Copy, X } from 'lucide-react'

type CopyState = 'idle' | 'copied' | 'failed'

/** "0x8a3f...91c2" with a button that copies the full hash. */
export function CopyHash({ hash, slice }: { hash: string | null; slice: number }) {
  const [state, setState] = useState<CopyState>('idle')

  useEffect(() => {
    if (state === 'idle') return
    const timer = setTimeout(() => setState('idle'), 1500)
    return () => clearTimeout(timer)
  }, [state])

  if (!hash) return <span className="inline-flex h-8 items-center font-sans text-xs text-muted">Not submitted</span>

  const Icon = state === 'copied' ? Check : state === 'failed' ? X : Copy
  const label =
    state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : `Copy extrinsic hash for slice ${slice}`

  return (
    <span className="inline-flex items-center gap-1 text-muted">
      <span title={hash}>
        {hash.slice(0, 6)}...{hash.slice(-4)}
      </span>
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={async () => setState((await copyText(hash)) ? 'copied' : 'failed')}
        className="-mr-2 inline-flex size-8 items-center justify-center rounded-md transition-[background-color,color] duration-150 ease-out hover:bg-control hover:text-ink"
      >
        <Icon
          className={state === 'copied' ? 'size-3.5 text-positive' : state === 'failed' ? 'size-3.5 text-negative' : 'size-3.5'}
          aria-hidden="true"
        />
      </button>
      <span role="status" className="sr-only">
        {state === 'idle' ? '' : label}
      </span>
    </span>
  )
}

/** Falls back to a hidden field where the Clipboard API is blocked, such as an iframe. */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const field = document.createElement('textarea')
    field.value = text
    field.style.position = 'fixed'
    field.style.opacity = '0'
    document.body.appendChild(field)
    field.select()
    const copied = document.execCommand('copy')
    field.remove()
    return copied
  }
}
