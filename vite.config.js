import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { api, host, port } from './server/api.js'
export default defineConfig({
  server: { host, port, strictPort: true, cors: false },
  plugins: [
    react(),
    {
      name: 'local-api',
      configureServer(server) {
        server.middlewares.use((req, res, next) =>
          req.url.startsWith('/api/') ? api(req, res) : next(),
        )
      },
    },
  ],
})
