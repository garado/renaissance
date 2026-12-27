import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

const target = process.env.RENAISSANCE_API ?? 'http://127.0.0.1:4000'

export default defineConfig({
  plugins: [svelte()],
  server: {
    proxy: {
      '/api': { target, rewrite: (path) => path.replace(/^\/api/, '') },
    },
  },
})
