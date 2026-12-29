import { blockSeconds } from '../data/mockData'

/** 1146 → "1,146"; formatNumber(142.5, 2) → "142.50" */
export function formatNumber(value: number, digits = 0) {
  return value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/** 142.5 → "142.50 TAO" */
export function formatTao(value: number, digits = 2) {
  return `${formatNumber(value, digits)} TAO`
}

/** 143.81 → "143.81 alpha", 0.0312 → "0.0312 alpha" */
export function formatAlpha(value: number) {
  return `${formatNumber(value, value < 1 ? 4 : 2)} alpha`
}

/** 1.87 → "+1.87", -4.18 → "-4.18" */
export function formatSigned(value: number, digits = 2) {
  return `${value > 0 ? '+' : ''}${formatNumber(value, digits)}`
}

/** 41.54 → "41.5%"; unknown → "—" */
export function formatPct(value: number | null, digits = 1) {
  return value === null ? '—' : `${formatNumber(value, digits)}%`
}

/** 2.4 → "+2.4%"; unknown → "—". Past 999% the exact figure means nothing, and does not fit. */
export function formatChange(value: number | null, digits = 1) {
  if (value === null) return '—'
  return value > 999 ? '>999%' : `${formatSigned(value, digits)}%`
}

/** Text color for a rise, a fall, or no known change. */
export function changeTone(value: number | null) {
  return !value ? 'text-muted' : value > 0 ? 'text-positive' : 'text-negative'
}

/** "SN8 Vanta", or just "SN8" when its owner has not named it. */
export function subnetLabel({ netuid, name }: { netuid: number; name: string }) {
  return name ? `SN${netuid} ${name}` : `SN${netuid}`
}

/** 4812940 → "#4,812,940" */
export function formatBlock(block: number) {
  return `#${formatNumber(block)}`
}

/** An Alpha price in TAO, to four significant digits: 0.0002740, 0.08840, 4.120 */
export function formatPrice(price: number) {
  if (!(price > 0)) return '0'
  return price.toFixed(Math.min(9, Math.max(2, 3 - Math.floor(Math.log10(price)))))
}

export const blocksToMinutes = (blocks: number) => (blocks * blockSeconds) / 60

/** A round length of time given in blocks: 300 → "1 hour", 7200 → "24 hours", 21600 → "3 days" */
export function formatDuration(blocks: number) {
  const hours = blocksToMinutes(blocks) / 60
  if (hours > 24) return `${Math.round(hours / 24)} days`
  return `${Math.round(hours)} ${Math.round(hours) === 1 ? 'hour' : 'hours'}`
}

/** 45 → "45 min", 556 → "9 h 16 min", 2880 → "2 days" */
export function formatMinutes(total: number) {
  const minutes = Math.round(total)
  if (minutes < 60) return `${Math.max(1, minutes)} min`
  if (minutes >= 2880) return `${Math.round(minutes / 1440)} days`
  const rest = minutes % 60
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ''}`
}
