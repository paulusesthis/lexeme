/** 1146 → "1,146"; formatNumber(142.5, 2) → "142.50" */
export function formatNumber(value: number, digits = 0) {
  return value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/** 142.5 → "142.50 TAO" */
export function formatTao(value: number, digits = 2) {
  return `${formatNumber(value, digits)} TAO`
}

/** 1.87 → "+1.87", -4.18 → "-4.18" */
export function formatSigned(value: number, digits = 2) {
  return `${value > 0 ? '+' : ''}${formatNumber(value, digits)}`
}

/** 41.54 → "41.5%"; unknown → "—" */
export function formatPct(value: number | null, digits = 1) {
  return value === null ? '—' : `${formatNumber(value, digits)}%`
}

/** 2.4 → "+2.4%"; unknown → "—" */
export function formatChange(value: number | null, digits = 1) {
  return value === null ? '—' : `${formatSigned(value, digits)}%`
}

/** Text color for a rise, a fall, or an unknown change. */
export function changeTone(value: number | null) {
  return value === null ? 'text-muted' : value >= 0 ? 'text-positive' : 'text-negative'
}

/** 4812940 → "#4,812,940" */
export function formatBlock(block: number) {
  return `#${formatNumber(block)}`
}
