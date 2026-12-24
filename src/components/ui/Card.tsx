import React from 'react'

import { cn } from '../../lib/cn'

/** Dark bordered surface, unpadded so a table can run edge to edge. */
export function Card({ raised, className, ...rest }: React.HTMLAttributes<HTMLDivElement> & { raised?: boolean }) {
  return (
    <div
      className={cn(
        'min-w-0 overflow-hidden rounded-xl border border-line transition-[border-color] duration-200 ease-out hover:border-line-strong/80',
        raised ? 'bg-raised' : 'bg-card',
        className
      )}
      {...rest}
    />
  )
}

/** Title row with a hairline under it; children sit at the right. */
export function CardHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-13 flex-wrap items-center justify-between gap-x-4 gap-y-2.5 border-b border-line px-4 py-3 sm:min-h-14 sm:px-5">
      <h2 className="text-[14px] font-semibold text-ink sm:text-[15px]">{title}</h2>
      {children}
    </div>
  )
}
