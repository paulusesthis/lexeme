import React from 'react'

import { cn } from '../../lib/cn'

/** A titled part of a page. Unframed: only the panel you act in gets a Card. */
export function Section({
  title,
  aside,
  className,
  children,
}: {
  title: string
  aside?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <section className={cn('min-w-0', className)}>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-ink">{title}</h2>
        {aside && <div className="text-[13px] text-muted">{aside}</div>}
      </div>
      {children}
    </section>
  )
}

/** What a section says when there is nothing in it, and what to do about it. */
export function EmptyState({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mt-4 border-t border-line py-12 sm:py-16">
      <p className="text-[17px] font-medium text-ink">{title}</p>
      <p className="mt-1.5 max-w-[52ch] text-pretty text-[15px] leading-relaxed text-muted">{children}</p>
      {action && <div className="mt-6 flex flex-wrap gap-2">{action}</div>}
    </div>
  )
}
