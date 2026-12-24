import React from 'react'

import { cn } from '../../lib/cn'

/** Scrolls sideways inside its card when narrow. Set a min width with className. */
export function Table({ className, ...rest }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full overflow-x-auto">
      <table className={cn('w-full border-collapse text-left text-sm', className)} {...rest} />
    </div>
  )
}

export function Th({ numeric, className, ...rest }: React.ThHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean }) {
  return (
    <th
      scope="col"
      className={cn(
        'h-10 whitespace-nowrap border-b border-line px-3 text-xs font-normal text-muted first:pl-5 last:pr-5',
        numeric && 'text-right',
        className
      )}
      {...rest}
    />
  )
}

/** Body row. With onClick it highlights on hover; keep a real button inside it for keyboards. */
export function Tr({ onClick, className, ...rest }: React.HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      onClick={onClick}
      className={cn(
        'border-b border-line last:border-0',
        onClick && 'cursor-pointer transition-[background-color] duration-150 ease-out hover:bg-raised',
        className
      )}
      {...rest}
    />
  )
}

/** `numeric` right-aligns and sets monospace tabular figures. */
export function Td({ numeric, className, ...rest }: React.TdHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean }) {
  return (
    <td
      className={cn(
        'h-13 whitespace-nowrap px-3 text-ink first:pl-5 last:pr-5',
        numeric && 'text-right font-mono text-[13px]',
        className
      )}
      {...rest}
    />
  )
}
