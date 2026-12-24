import React from 'react'

import { cn } from '../../lib/cn'

/** Precision-sliced geometric "L" mark + "Lexeme". Pass onClick to make it a button. */
export function Logo({ onClick, className }: { onClick?: () => void; className?: string }) {
  const id = React.useId()
  const mark = (
    <>
      <svg
        viewBox="0 0 24 24"
        className="h-[1.28em] w-[1.28em] shrink-0"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${id}-stem`} x1="5" y1="3" x2="18" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#93c5fd" />
            <stop offset="55%" stopColor="#60a5fa" />
            <stop offset="100%" stopColor="#6366f1" />
          </linearGradient>
        </defs>
        {/* Primary vertical blade with precision 45° chamfer */}
        <path d="M4.5 3.5h4.3v11.7l-4.3 4.3V3.5Z" fill={`url(#${id}-stem)`} />
        {/* Crisp white horizontal rail completing the architectural L */}
        <path d="M10.2 15.7h9.3V20H5.9l4.3-4.3Z" fill="#ffffff" />
        {/* Subtle upper-right routing accent slice */}
        <path d="M12.6 3.5h6.9v3.6h-3.3l-3.6-3.6Z" fill={`url(#${id}-stem)`} fillOpacity="0.85" />
      </svg>
      <span>Lexeme</span>
    </>
  )
  const classes = cn(
    'inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-[15.5px] font-semibold tracking-[-0.03em] text-ink',
    className
  )
  if (!onClick) return <span className={classes}>{mark}</span>
  return (
    <button type="button" onClick={onClick} aria-label="Lexeme home" className={classes}>
      {mark}
    </button>
  )
}
