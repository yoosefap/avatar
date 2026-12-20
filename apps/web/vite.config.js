import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
const backend = 'http://127.0.0.1:8080'
const proxy = {
  target: backend,
  changeOrigin: true,
  configure(server) {
    function forwardLocalOrigin(outgoing, request) {
      if (
        request.headers.origin === 'http://127.0.0.1:5173' &&
        request.headers.host === '127.0.0.1:5173'
      ) {
        outgoing.setHeader('origin', backend)
      } else {
        outgoing.setHeader('origin', 'null')
      }
    }
    server.on('proxyReq', forwardLocalOrigin)
    server.on('proxyReqWs', forwardLocalOrigin)
  },
}
export default defineConfig({
  plugins: [vue()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': proxy,
      '/ws': { ...proxy, ws: true },
    },
  },
  build: {
    rolldownOptions: {
      output: {
        entryFileNames: 'app.js',
        assetFileNames: ({ names }) => {
          const name = names[0]
          if (name.endsWith('.css')) return 'app.css'
          if (name.endsWith('.woff2'))
            return name.includes('-arabic-') ? 'arabic.woff2' : 'latin.woff2'
          return '[name][extname]'
        },
      },
    },
  },
})
