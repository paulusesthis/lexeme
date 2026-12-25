import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * The backend writes this token on first start. The proxy adds it here, on the server
 * side, so it never reaches the browser. Read per request because either side may start first.
 */
function apiToken() {
  if (process.env.LEXEME_API_TOKEN) return process.env.LEXEME_API_TOKEN
  try {
    return readFileSync(resolve(process.env.TAOROUTE_DATA_DIR ?? 'backend/data', 'api-token'), 'utf8').trim()
  } catch {
    return ''
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (request) => request.setHeader('Authorization', `Bearer ${apiToken()}`))
        },
      },
    },
  },
})
