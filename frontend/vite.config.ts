import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// During local dev, the Vite dev server proxies /api to the local FastAPI
// backend (port 8016) so the frontend and API behave same-origin, exactly
// like nginx does in production.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8016',
    },
  },
})
