import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const api = process.env.API_PROXY || 'http://127.0.0.1:8000'
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          material: ['@mui/material', '@emotion/react', '@emotion/styled'],
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': api,
      '/internal': api,
      '/static': api,
    },
  },
})
