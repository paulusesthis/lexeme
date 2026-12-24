import React from 'react'
import { ArrowUpRight } from 'lucide-react'

import { Button } from '../../../components/ui/Button'

/** The button inside a clickable preview row; goes where the row goes. `label` names the row for screen readers. */
export function RowLink({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button
      size="sm"
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
    >
      {children}
      <span className="sr-only">{label}</span>
      <ArrowUpRight className="size-3.5" aria-hidden="true" />
    </Button>
  )
}
