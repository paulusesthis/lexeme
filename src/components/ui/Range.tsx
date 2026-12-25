import React from 'react'

import { cn } from '../../lib/cn'

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'min' | 'max'> & {
  value: number
  min: number
  max: number
}

/** Slider with a thin filled track. Styled by .lx-range in index.css. */
export function Range({ value, min, max, className, ...rest }: Props) {
  return (
    <input
      type="range"
      value={value}
      min={min}
      max={max}
      className={cn('lx-range block w-full', className)}
      style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
      {...rest}
    />
  )
}
