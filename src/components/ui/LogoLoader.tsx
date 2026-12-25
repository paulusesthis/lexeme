import React, { useEffect, useId, useRef, useState } from 'react'
import { useReducedMotion } from 'framer-motion'

import { cn } from '../../lib/cn'

/**
 * The Lexeme mark filling the way an order does: slice by slice along the L, whole for a moment,
 * then draining in the same direction. `mono` takes the text color, for use inside buttons.
 * `once` plays it a single time, a little faster.
 */
export function LogoLoader({ mono, once, className }: { mono?: boolean; once?: boolean; className?: string }) {
  const id = useId()
  return (
    <svg viewBox="4 3 16 17.5" className={cn('lx-loader size-14', once && 'lx-loader-once', className)} fill="none" aria-hidden="true">
      <defs>
        {parts.map(({ name, shape }) => (
          <clipPath key={name} id={`${id}-${name}`}>
            <path d={shape} />
          </clipPath>
        ))}
      </defs>
      {parts.map(({ name, shape, fill, slices, axis, from, to }) => (
        <g key={name} fill={mono ? 'currentColor' : fill}>
          <path d={shape} opacity={mono ? 0.25 : 0.12} />
          <g clipPath={`url(#${id}-${name})`}>
            {slices.map(({ order, ...box }) => (
              <rect
                key={order}
                {...box}
                className={axis === 'x' ? 'lx-slice-x' : 'lx-slice-y'}
                style={{ '--i': order, '--from': from, '--to': to } as React.CSSProperties}
              />
            ))}
          </g>
        </g>
      ))}
    </svg>
  )
}

/** Timing of .lx-loader-once: the 12th slice starts after 11 steps of 55ms, and a cycle lasts 1.9s. */
const FULL_MS = 830 // Every slice has landed, so the mark is whole
const DRAINING_MS = 1000 // The first slices have started to leave
const PLAY_ONCE_MS = 1770 // Every slice has drained again
const FADE_MS = 180

/**
 * A short, deliberate pause between two lists. The mark fills until it is whole, then fades into whatever
 * comes next, so it always ends on the complete logo. If things are not `ready` by then it drains and refills.
 */
export function LogoInterlude({
  ready,
  onDone,
  className,
  children,
}: {
  ready: boolean
  onDone: () => void
  className?: string
  children: React.ReactNode
}) {
  const still = useReducedMotion()
  const [play, setPlay] = useState(0)
  const [leaving, setLeaving] = useState(false)
  const latest = useRef({ ready, onDone })
  latest.current = { ready, onDone }

  useEffect(() => {
    if (still) return
    const started = performance.now()
    const full = window.setTimeout(() => {
      // On a busy page this can run late, with the mark already draining. Then wait for the next time it is whole.
      const whole = performance.now() - started < DRAINING_MS
      if (latest.current.ready && whole) setLeaving(true)
    }, FULL_MS)
    const drained = window.setTimeout(() => setPlay(play + 1), PLAY_ONCE_MS)
    return () => {
      window.clearTimeout(full)
      window.clearTimeout(drained)
    }
  }, [play, still])

  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(() => latest.current.onDone(), FADE_MS)
    return () => window.clearTimeout(timer)
  }, [leaving])

  // With animations off there is nothing to wait for but the data.
  useEffect(() => {
    if (still && ready) latest.current.onDone()
  }, [still, ready])

  return (
    <div
      role="status"
      className={cn(
        'flex min-h-[200px] flex-col items-center justify-center gap-5 px-4 text-center transition-opacity duration-150 ease-out',
        leaving && 'opacity-0',
        className
      )}
    >
      <LogoLoader key={play} once className={leaving ? 'lx-loader-whole' : undefined} />
      <div className="min-h-12">
        <p className="text-[15px] text-ink">{children}</p>
        {play > 3 && <p className="mt-1 text-[13px] text-muted">This can take a little longer the first time.</p>}
      </div>
    </div>
  )
}

/** Something is on its way. Says what, and reassures if it is taking longer than usual. */
export function LoadingState({ children, className }: { children: React.ReactNode; className?: string }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 8000)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <div
      role="status"
      className={cn('lx-appear flex min-h-[320px] flex-col items-center justify-center gap-6 px-4 text-center', className)}
    >
      <LogoLoader />
      <div className="min-h-12">
        <p className="text-[15px] text-ink">{children}</p>
        {slow && <p className="mt-1 text-[13px] text-muted">This can take a little longer the first time.</p>}
      </div>
    </div>
  )
}

/** A small overlap, so a full mark shows no seams between its slices. */
const LAP = 0.15

/** Equal cuts along one side of a piece, numbered in the order they fill. */
function cut(axis: 'x' | 'y', start: number, end: number, count: number, cross: [number, number], firstOrder: number) {
  const size = (end - start) / count
  return Array.from({ length: count }, (_, i) => {
    const at = Math.min(start + size * i, start + size * i + (size < 0 ? size : 0))
    const along = { at: at - LAP, size: Math.abs(size) + LAP * 2 }
    return axis === 'x'
      ? { order: firstOrder + i, x: along.at, y: cross[0], width: along.size, height: cross[1] }
      : { order: firstOrder + i, x: cross[0], y: along.at, width: cross[1], height: along.size }
  })
}

/** The three pieces of the logo, in the order an order travels through them: in, down, and out. */
const parts = [
  {
    name: 'in',
    shape: 'M12.6 3.5h6.9v3.6h-3.3l-3.6-3.6Z',
    fill: '#7eb5fb',
    axis: 'x' as const,
    from: '100% 50%',
    to: '0% 50%',
    slices: cut('x', 19.5, 12.6, 3, [3, 5], 0),
  },
  {
    name: 'down',
    shape: 'M4.5 3.5h4.3v11.7l-4.3 4.3V3.5Z',
    fill: '#60a5fa',
    axis: 'y' as const,
    from: '50% 0%',
    to: '50% 100%',
    slices: cut('y', 3.5, 19.5, 5, [4, 6], 3),
  },
  {
    name: 'out',
    shape: 'M10.2 15.7h9.3V20H5.9l4.3-4.3Z',
    fill: '#ffffff',
    axis: 'x' as const,
    from: '0% 50%',
    to: '100% 50%',
    slices: cut('x', 5.9, 19.5, 4, [15, 6], 8),
  },
]
