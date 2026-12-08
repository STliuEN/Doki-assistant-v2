import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

const BACKEND_TARGET = process.env.VITE_BACKEND_TARGET || 'http://127.0.0.1:18000'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    // 端口固定在 Windows 动态端口区（1024-15000）之外，避免重启后被系统保留段征用。
    // strictPort: true 表示端口被占用时直接报错，而不是静默顺延到别的端口。
    port: 18080,
    strictPort: true,
    host: '0.0.0.0',
    proxy: {
      '/api': { target: BACKEND_TARGET, changeOrigin: true, ws: true },
      '/health': { target: BACKEND_TARGET, changeOrigin: true },
      // Do not reintroduce a Django write path; file ownership is deferred.
      '/file': { target: BACKEND_TARGET, changeOrigin: true },
    },
  },
})
