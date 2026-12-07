import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// 开发时把 /api 和 /ws 代理到后端容器暴露在宿主机的端口
const backend = process.env.VITE_BACKEND ?? 'http://localhost:28120'

export default defineConfig({
  plugins: [vue()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 28131,
    strictPort: true,
    proxy: {
      '/api': { target: backend, changeOrigin: true },
      '/ws': { target: backend, ws: true, changeOrigin: true },
    },
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
})
