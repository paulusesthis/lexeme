import React from 'react'

const MIN = 0.2
const MAX = 2

export function SlippageSlider({
  id,
  value,
  onChange,
}: {
  id: string
  value: number
  onChange: (value: number) => void
}) {
  const share = (value - MIN) / (MAX - MIN)
  return (
    <div>
      <div className="relative flex h-6 items-center rounded-md focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-transparent has-[:focus-visible]:outline-ink">
        <span className="absolute inset-x-0 h-1 rounded-full bg-control-hover" aria-hidden="true" />
        <span
          className="absolute left-0 h-1 rounded-full bg-ink"
          style={{ width: `${share * 100}%` }}
          aria-hidden="true"
        />
        <span
          className="absolute size-4 rounded-full bg-ink"
          style={{ left: `calc(${share} * (100% - 16px))` }}
          aria-hidden="true"
        />
        <input
          id={id}
          type="range"
          min={MIN}
          max={MAX}
          step={0.1}
          value={value}
          aria-valuetext={`${value.toFixed(1)}%`}
          onChange={(event) => onChange(Number(event.target.value))}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
      <div className="flex justify-between font-mono text-[11px] text-muted" aria-hidden="true">
        <span>{MIN.toFixed(1)}%</span>
        <span>{MAX.toFixed(1)}%</span>
      </div>
    </div>
  )
}
