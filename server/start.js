import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { api, host, port, origin } from './api.js'

const app = createServer(async (req, res) => {
  if (req.url.startsWith('/api/')) return api(req, res)
  const path = req.url.split('?')[0]
  if (
    !(/^\/(index\.html)?$/.test(path) || /^\/assets\/[\w.-]+\.(js|css)$/.test(path)) ||
    req.method !== 'GET' ||
    'http://' + req.headers.host !== origin
  ) {
    res.writeHead(404)
    res.end()
    return
  }
  try {
    const body = await readFile(
      new URL('../dist' + (path === '/' ? '/index.html' : path), import.meta.url),
    )
    const type = path.endsWith('.js')
      ? 'text/javascript'
      : path.endsWith('.css')
        ? 'text/css'
        : 'text/html'
    res.writeHead(200, {
      'Content-Type': type + '; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Content-Security-Policy':
        "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(body)
  } catch {
    res.writeHead(404)
    res.end('Build the app with npm run build.')
  }
})
app.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? 'Port 4178 is busy. Close the other server first.' : e.message)
  process.exitCode = 1
})
app.listen(port, host, () => {
  console.log('Divine Route  ' + origin + '\nKeep this terminal open. Press Ctrl+C to stop.')
  if (process.argv.includes('--open') && process.platform === 'win32')
    spawn('explorer.exe', [origin], { windowsHide: true, stdio: 'ignore' }).on('error', () =>
      console.log('Open ' + origin),
    )
})
