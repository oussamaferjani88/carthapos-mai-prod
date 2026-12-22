import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'
import { fileURLToPath } from 'url'
import process from 'node:process'

const here = path.dirname(fileURLToPath(import.meta.url))

// Same-origin API in development and tests: with VITE_API_PROXY_TARGET set (e.g.
// http://localhost:3001) and VITE_API_URL=/api, the dev server forwards /api to the backend,
// so the admin and the API share one origin — the setup production needs for the
// SameSite=Strict session cookie (a /api rewrite on the static site, DEPLOY_ENV.md).
// The Host header is kept, so the backend's CSRF check sees a same-origin request.
const proxyTarget = process.env.VITE_API_PROXY_TARGET

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(here, "./src"),
    },
  },
  server: proxyTarget ? { proxy: { '/api': { target: proxyTarget, changeOrigin: false } } } : undefined,
})
