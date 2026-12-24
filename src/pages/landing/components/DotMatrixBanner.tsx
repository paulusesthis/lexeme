import React from 'react'

/** "Lexeme" with its sliced-L mark as a lit dot matrix. Each glyph pixel is 2 × 2 dots, over a field of dim ones. */
export function DotMatrixBanner() {
  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="block w-full" role="img" aria-label="Lexeme">
      <defs>
        <pattern id="matrix-dim" width="1" height="1" patternUnits="userSpaceOnUse">
          <circle cx="0.5" cy="0.5" r="0.2" className="fill-line-strong" />
        </pattern>
        <pattern id="matrix-lit" width="1" height="1" patternUnits="userSpaceOnUse">
          <circle cx="0.5" cy="0.5" r="0.36" className="fill-ink" />
        </pattern>
        <pattern id="matrix-accent" width="1" height="1" patternUnits="userSpaceOnUse">
          <circle cx="0.5" cy="0.5" r="0.36" fill="#60a5fa" />
        </pattern>
      </defs>
      <rect width={WIDTH} height={HEIGHT} fill="url(#matrix-dim)" />
      <path d={noise} fill="url(#matrix-lit)" opacity="0.13" />
      <path d={mark} fill="url(#matrix-accent)" opacity="0.92" />
      <path d={word} fill="url(#matrix-lit)" opacity="0.62" />
    </svg>
  )
}

const DOTS = 2
const MARGIN_X = 11
const MARGIN_Y = 5

/** 9 rows per glyph, top to bottom. */
const glyphs: Record<string, string[]> = {
  mark: [
    '0000000',
    '1100111',
    '1100011',
    '1100000',
    '1100000',
    '1100000',
    '1001111',
    '0011111',
    '0000000',
  ],
  L: ['00000', '10000', '10000', '10000', '10000', '10000', '10000', '11111', '00000'],
  e: ['00000', '00000', '00000', '01110', '10001', '11111', '10000', '01110', '00000'],
  x: ['00000', '00000', '00000', '10001', '01010', '00100', '01010', '10001', '00000'],
  m: ['0000000', '0000000', '0000000', '0110110', '1001001', '1001001', '1001001', '1001001', '0000000'],
}

/** Path data for a run of glyphs, and the column it ends at. */
function draw(glyphRun: string[], startColumn: number, gap: number) {
  let column = startColumn
  let d = ''
  for (const char of glyphRun) {
    const rows = glyphs[char]
    rows.forEach((row, r) =>
      [...row].forEach((pixel, c) => {
        if (pixel === '1') {
          d += `M${(column + c) * DOTS} ${(MARGIN_Y + r) * DOTS}h${DOTS}v${DOTS}h-${DOTS}z`
        }
      })
    )
    column += rows[3].length + gap
  }
  return { d, end: column - gap }
}

const { d: mark, end: markEnd } = draw(['mark'], MARGIN_X, 2)
const { d: word, end: wordEnd } = draw([...'Lexeme'], markEnd + 4, 1)

const WIDTH = (wordEnd + MARGIN_X) * DOTS
const HEIGHT = (9 + MARGIN_Y * 2) * DOTS

/** Scattered brighter dots, the same on every render. */
const noise = Array.from({ length: WIDTH * HEIGHT }, (_, i) => {
  const hash = Math.abs(Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1
  return hash > 0.9 ? `M${i % WIDTH} ${Math.floor(i / WIDTH)}h1v1h-1z` : ''
}).join('')
