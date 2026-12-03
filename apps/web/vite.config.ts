// apps/web/vite.config.ts
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Identificador de build opcional (variavel BUILD_ID no build). Sem ela, o HTML sai igual.
const buildId = process.env.BUILD_ID
const buildIdPlugin: Plugin = {
  name: 'build-id',
  transformIndexHtml: (html) =>
    buildId && /^[0-9a-f]{10}$/.test(buildId)
      ? html
          .replace('<html', `<html data-b="${buildId}"`)
          .replace('</head>', `<style>:root{--b:"${buildId}"}</style></head>`)
      : html,
}

export default defineConfig({
  plugins: [
    buildIdPlugin,
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@openparty/protocol': '../packages/protocol/src/index.ts',
    },
  },
  // Proxy de desenvolvimento: encaminha requisicoes para o server Bun na porta 3000.
  // Util quando VITE_SERVER_URL nao esta definida no .env local.
  server: {
    proxy: {
      // WebSocket: troca de eventos em tempo real
      '/ws': {
        target: 'ws://localhost:3000',
        ws: true,
        changeOrigin: true,
      },
      // REST: rotas HTTP do servidor (rooms, health, etc.)
      '/rooms': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/health': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
  },
})
