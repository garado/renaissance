import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

const target = process.env.RENAISSANCE_API ?? 'http://127.0.0.1:4000'

const headers = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}

export default defineConfig({
  plugins: [svelte()],
  server: {
    headers,
    proxy: {
      '/api': { target, rewrite: (path) => path.replace(/^\/api/, '') },
    },
  },
  preview: { headers },
})
