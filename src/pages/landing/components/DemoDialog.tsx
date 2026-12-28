import React, { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

import { Button } from '../../../components/ui/Button'
import { demoVideoId } from '../../../data/mockData'

/** Plays the demo video over the page. The player only loads while this is open, so closing it also stops the sound. */
export function DemoDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal()
    if (!open) dialog.current?.close()
  }, [open])

  return (
    <dialog
      ref={dialog}
      aria-labelledby="demo-title"
      onClose={onClose}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="m-auto w-[min(calc(100%-2rem),1080px,calc((100dvh-6rem)*16/9))] max-w-none scale-[0.96] overflow-hidden rounded-2xl border border-line-strong bg-raised p-0 text-ink opacity-0 transition-[opacity,scale,display,overlay] transition-discrete duration-200 ease-out backdrop:bg-canvas/90 open:scale-100 open:opacity-100 starting:open:scale-[0.96] starting:open:opacity-0"
    >
      <div className="flex h-12 items-center justify-between pl-4 pr-1.5 sm:pl-5">
        <h2 id="demo-title" className="text-sm font-medium">
          Demo video
        </h2>
        <Button variant="ghost" className="w-9 px-0" aria-label="Close" onClick={onClose}>
          <X className="size-4" />
        </Button>
      </div>
      <div className="aspect-video bg-black">
        {open && (
          <iframe
            title="Lexeme demo video"
            src={`https://www.youtube-nocookie.com/embed/${demoVideoId}?autoplay=1&rel=0&playsinline=1`}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            // YouTube refuses to play when it cannot see which site it is on.
            referrerPolicy="strict-origin-when-cross-origin"
            className="block size-full border-0"
          />
        )}
      </div>
    </dialog>
  )
}
