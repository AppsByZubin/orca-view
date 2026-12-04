import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// ORCA API the dev server forwards /api to. Override per run, e.g.
//   ORCA_API=http://127.0.0.1:8001 npm run dev
const API_TARGET = process.env.ORCA_API ?? 'http://127.0.0.1:8000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: {
    // Forward API calls to `orca serve`, so the browser sees one origin.
    proxy: {
      '/api': API_TARGET,
      '/openapi.json': API_TARGET,
    },
  },
})
