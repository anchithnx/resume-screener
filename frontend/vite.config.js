import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // Forward /api requests to FastAPI during development
      // LIME analysis can take 60-120s+ on CPU, so set a generous timeout
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        timeout: 300000,       // 5 min — LIME is CPU-heavy
        proxyTimeout: 300000,  // 5 min server-side timeout
      }
    }
  }
})
