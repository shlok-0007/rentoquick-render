import process from 'node:process'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const upstream = loadEnv(mode, process.cwd(), '').API_PROXY_TARGET || 'http://localhost:5000';
  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/api': { target: upstream, changeOrigin: true, secure: false },
        '/uploads': { target: upstream, changeOrigin: true },
      },
    },
  };
});
