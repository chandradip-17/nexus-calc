import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import compression from 'compression'
import express from 'express'
import { config } from './config.ts'
import { createApp } from './app.ts'
import { createProvider } from './providers/index.ts'

const dev = process.argv.includes('--dev')
const provider = createProvider()
const app = createApp({ provider, aiRateLimit: config.aiRateLimit, trustProxy: config.trustProxy, csp: !dev })
const host = config.host ?? '127.0.0.1' // Reachable from this computer only, unless HOST says otherwise.

const server = createServer(app)

if (dev) {
  const { createServer: createVite } = await import('vite')
  const vite = await createVite({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' })
  app.use(vite.middlewares)
} else {
  const dist = path.resolve('dist')
  if (!existsSync(path.join(dist, 'index.html'))) { console.error('There is no build yet. Run "npm run build" first.'); process.exit(1) }
  app.use(compression()) // Pages and scripts only. The API is mounted earlier, so streamed replies are never held back.
  app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }))
  app.use(express.static(dist, { setHeaders: (res, file) => { if (/(sw\.js|index\.html|\.webmanifest)$/.test(file)) res.setHeader('Cache-Control', 'no-cache') } }))
  app.get('/*path', (req, res) => {
    if (path.extname(req.path)) { res.status(404).end(); return }
    res.setHeader('Cache-Control', 'no-cache')
    res.sendFile(path.join(dist, 'index.html'))
  })
}
// Listen only once every route is in place.
server.on('error', (err: NodeJS.ErrnoException) => { console.error(err.code === 'EADDRINUSE' ? `Port ${config.port} is already in use. Set PORT to another number.` : err.message); process.exit(1) })
server.listen(config.port, host, () => console.log(`NEXUS CALC on http://localhost:${config.port}  (AI: ${provider ? `${provider.id}, ${provider.model}` : 'built-in engine only'})`))
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { server.close(); process.exit(0) })
