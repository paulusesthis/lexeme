import React, { useState } from 'react'

import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { TaoLogo } from '../../../components/ui/TaoLogo'
import { formatNumber } from '../../../lib/format'

const SEEN_KEY = 'lexeme:sandboxSeen'

function wasSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) !== null
  } catch {
    return false
  }
}

/** Tells a first-time visitor that the TAO they see is not real. Shown once in each browser. */
export function SandboxWelcome({ ready, freeTao }: { ready: boolean; freeTao: number }) {
  const [seen, setSeen] = useState(wasSeen)

  const close = () => {
    setSeen(true)
    try {
      localStorage.setItem(SEEN_KEY, '1')
    } catch {
      // Storage is blocked, so it shows again on the next visit.
    }
  }

  return (
    <Dialog open={ready && !seen} onClose={close} labelledBy="sandbox-welcome-title" className="max-w-[400px]">
      <div className="p-6 sm:p-7">
        <h2 id="sandbox-welcome-title" className="text-lg font-semibold tracking-tight">
          You are in the sandbox
        </h2>
        <p className="mt-6 flex items-center gap-3 text-[44px] font-semibold leading-none tracking-[-0.035em] tabular-nums">
          <TaoLogo />
          <span>
            {formatNumber(freeTao)} <span className="text-muted">TAO</span>
          </span>
        </p>
        <p className="mt-4 text-pretty text-[15px] leading-relaxed text-muted">
          This is play money to trade at live prices. No wallet needed, and nothing goes on chain.
        </p>
        <Button variant="primary" size="lg" className="mt-7 w-full" onClick={close}>
          Start trading
        </Button>
      </div>
    </Dialog>
  )
}
