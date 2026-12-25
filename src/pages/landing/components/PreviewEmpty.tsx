import React from 'react'

import { Button } from '../../../components/ui/Button'

/** A preview panel with nothing to show yet, and where to go to change that. */
export function PreviewEmpty({ children, action, onClick }: { children: React.ReactNode; action: string; onClick: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-start justify-center gap-5 px-4 py-14 sm:px-5">
      <p className="max-w-[44ch] text-pretty text-[17px] leading-relaxed text-muted">{children}</p>
      <Button onClick={onClick}>{action}</Button>
    </div>
  )
}
