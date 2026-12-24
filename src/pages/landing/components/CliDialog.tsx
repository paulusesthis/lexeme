import React, { useEffect, useRef, useState } from 'react'
import { Check, Copy, X } from 'lucide-react'

import { Button } from '../../../components/ui/Button'
import { Segmented } from '../../../components/ui/Segmented'
import { installSnippets, type InstallTarget } from '../../../data/mockData'

export function CliDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [target, setTarget] = useState<InstallTarget>('cli')

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal()
    if (!open) dialog.current?.close()
  }, [open])

  return (
    <dialog
      ref={dialog}
      aria-labelledby="cli-title"
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="m-auto w-[calc(100%-2rem)] max-w-[520px] scale-[0.96] rounded-2xl border border-line-strong bg-raised p-0 text-ink opacity-0 transition-[opacity,scale,display,overlay] transition-discrete duration-200 ease-out backdrop:bg-canvas/80 open:scale-100 open:opacity-100 starting:open:scale-[0.96] starting:open:opacity-0"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="cli-title" className="text-lg font-semibold tracking-tight">
              Install Lexeme
            </h2>
            <p className="mt-1 text-sm text-muted">Runs locally and signs with your own coldkey.</p>
          </div>
          <Button variant="ghost" className="-mr-2 -mt-1 w-9 px-0" aria-label="Close" onClick={onClose}>
            <X className="size-4" />
          </Button>
        </div>
        <Segmented<InstallTarget>
          className="mt-5"
          label="Install"
          value={target}
          onChange={setTarget}
          options={(Object.keys(installSnippets) as InstallTarget[]).map((value) => ({
            value,
            label: installSnippets[value].label,
          }))}
        />
        <Snippet key={`${target}-install`} label="Install" code={installSnippets[target].install} />
        <Snippet key={`${target}-example`} label="Preview a TWAP" code={installSnippets[target].example} />
      </div>
    </dialog>
  )
}

function Snippet({ label, code }: { label: string; code: string }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      // Clipboard blocked: the text stays selectable.
    }
  }

  return (
    <div className="mt-4">
      <div className="flex h-8 items-center justify-between">
        <span className="text-[13px] text-muted">{label}</span>
        <button
          type="button"
          onClick={copy}
          aria-label={`Copy ${label.toLowerCase()} code`}
          className="inline-flex h-8 items-center gap-1.5 text-xs text-muted transition-[color] duration-150 ease-out hover:text-ink"
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto rounded-lg border border-line bg-canvas p-4 font-mono text-[13px] leading-6 text-ink">
        {code}
      </pre>
    </div>
  )
}
