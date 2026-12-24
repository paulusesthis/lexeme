import React from 'react'

import { cn } from '../../lib/cn'

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /** primary: white, one per view. secondary: dark. ghost: text only. danger: abort, cancel. */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  /** sm: table rows. md: forms and bars. lg: hero. */
  size?: 'sm' | 'md' | 'lg'
}

export function Button({ variant = 'secondary', size = 'md', type = 'button', className, ...rest }: Props) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-medium',
        'transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.98]',
        'disabled:pointer-events-none disabled:opacity-50',
        variants[variant],
        sizes[size],
        className
      )}
      {...rest}
    />
  )
}

const variants = {
  primary: 'bg-ink text-canvas hover:bg-ink/85',
  secondary: 'bg-control text-ink hover:bg-control-hover',
  ghost: 'text-muted hover:bg-control hover:text-ink',
  danger: 'bg-negative-soft text-negative hover:bg-negative/20',
}

const sizes = {
  sm: 'h-8 rounded-md px-3 text-[13px]',
  md: 'h-9 rounded-lg px-4 text-sm',
  lg: 'h-11 rounded-xl px-5 text-base',
}
