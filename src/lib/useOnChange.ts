import { useLayoutEffect, useRef } from 'react'

/** Runs when `value` changes, but not at first. It runs before the screen is drawn, so nothing outdated is seen. */
export function useOnChange(value: unknown, run: () => void) {
  const last = useRef(value)
  useLayoutEffect(() => {
    if (last.current === value) return
    last.current = value
    run()
  }, [value])
}
