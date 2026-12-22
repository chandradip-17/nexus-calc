import express from 'express'
import type { NextFunction, Request, Response } from 'express'
import { z } from 'zod'
import { callTool } from '../src/assistant/tools.ts'
import { unconfirmed } from '../src/assistant/ground.ts'
import { ProviderError } from './providers/types.ts'
import type { Provider } from './providers/types.ts'

export interface AppOptions { provider: Provider | null; aiRateLimit: number; trustProxy?: number; csp: boolean; fetchRates?: () => Promise<unknown>; now?: () => number }

const CSP = [
  "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:",
  "connect-src 'self' data: blob:", "worker-src 'self' blob:", "media-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ')
/** Sent with every page and reply. The Vercel build reads these too, so both hosts stay the same. */
export const SECURITY: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(), payment=()',
  'Content-Security-Policy': CSP,
}

const Chat = z.object({
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().min(1).max(6000) })).min(1).max(30).refine((m) => m[m.length - 1]?.role === 'user' && m[0]?.role === 'user', 'The conversation must start and end with the user.'),
  mode: z.enum(['standard', 'tutor']).default('standard'),
  angle: z.enum(['deg', 'rad']).default('deg'),
  currency: z.string().regex(/^[A-Z]{3}$/).default('INR'),
})
const Vision = z.object({ image: z.string().max(7_000_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/) })

const system = (o: z.infer<typeof Chat>) => `You are NEXUS AI, the maths assistant inside a calculator app.

Every number you state must come from a tool result or from the user. Call a tool for any calculation, however small, because the app checks your prose against tool results and flags anything else. If a tool returns an error, fix the input or tell the user what is missing. Never guess an amount the user has not given; ask for it.

The app shows each tool's full working, graph and verification under your message. Do not repeat all the steps. Say what the answer is, then explain the idea behind it in plain words. If the user shares their own working, check it with tools and name the exact step that went wrong. When several methods exist, mention that they can be compared below.

${o.mode === 'tutor' ? 'Tutor mode is on. Do not give the final answer first. Ask one guiding question or give one hint at a time, and confirm each step the user gets right. Give the full answer when they ask for it or have reached it.' : 'Keep answers short: two to five sentences unless asked for more.'}

Write plain text with Markdown bold where useful, and put maths between $ signs in LaTeX. Default angle unit: ${o.angle === 'deg' ? 'degrees' : 'radians'}. Default currency: ${o.currency}. You are not a financial adviser: explain the arithmetic and do not recommend investments.`

export function limiter(perMinute: number, now: () => number) {
  const hits = new Map<string, number[]>()
  return (req: Request, res: Response, next: NextFunction) => {
    const t = now()
    if (hits.size > 5000) for (const [k, v] of hits) if (t - v[v.length - 1] > 60_000) hits.delete(k)
    const key = req.ip ?? 'unknown'
    const recent = (hits.get(key) ?? []).filter((h) => t - h < 60_000)
    if (recent.length >= perMinute) { res.setHeader('Retry-After', Math.ceil((60_000 - (t - recent[0])) / 1000)); res.status(429).json({ error: 'That was a lot of questions in one minute. Wait a moment and try again.' }); return }
    recent.push(t)
    hits.set(key, recent)
    next()
  }
}

export function createApp(o: AppOptions) {
  const app = express()
  const now = o.now ?? Date.now
  app.disable('x-powered-by')
  if (o.trustProxy) app.set('trust proxy', o.trustProxy)
  app.use((_req, res, next) => {
    for (const [name, value] of Object.entries(SECURITY)) if (o.csp || name !== 'Content-Security-Policy') res.setHeader(name, value)
    next()
  })
  const api = express.Router()
  api.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    // Stops other websites from spending this server's AI quota through a visitor's browser.
    const site = req.get('sec-fetch-site')
    if (req.method === 'POST' && site && site !== 'same-origin') { res.status(403).json({ error: 'Cross-site requests are not allowed.' }); return }
    next()
  })
  api.get('/health', (_req, res) => { res.json({ ok: true, ai: o.provider ? { provider: o.provider.id, model: o.provider.model } : null }) })

  let rates: { at: number; body: unknown } | null = null
  api.get('/rates', async (_req, res) => {
    if (!rates || now() - rates.at > 6 * 3600_000) {
      try { rates = { at: now(), body: await (o.fetchRates ?? fetchRates)() } } catch { if (!rates) { res.status(502).json({ error: 'Exchange rates are not available right now.' }); return } }
    }
    res.json(rates.body)
  })

  const limit = limiter(o.aiRateLimit, now)
  const needProvider = (_req: Request, res: Response, next: NextFunction) => { if (o.provider) next(); else res.status(503).json({ error: 'No language model is connected to this server.' }) }

  api.post('/ai/chat', needProvider, limit, express.json({ limit: '300kb' }), async (req, res) => {
    const body = Chat.safeParse(req.body)
    if (!body.success) { res.status(400).json({ error: 'That request was not in the expected format.' }); return }
    const abort = new AbortController()
    res.on('close', () => abort.abort())
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' })
    const send = (e: object) => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(e)}\n\n`) }
    const evidence: unknown[] = body.data.messages.map((m) => m.text)
    try {
      const text = await o.provider!.chat(system(body.data), body.data.messages, (name, input) => {
        const r = callTool(name, input)
        evidence.push(r.content, r.cards)
        send({ type: 'tool', name, ok: r.ok, cards: r.cards })
        return r
      }, send, abort.signal)
      if (!text.trim()) throw new ProviderError('The model returned an empty answer.')
      send({ type: 'done', model: o.provider!.model, unconfirmed: unconfirmed(text, evidence) })
    } catch (e) {
      if (!abort.signal.aborted) { if (!(e instanceof ProviderError)) console.error('[chat]', e); send({ type: 'error', error: e instanceof ProviderError ? e.message : 'Something went wrong while answering.' }) }
    }
    res.end()
  })

  api.post('/ai/vision', needProvider, limit, express.json({ limit: '7mb' }), async (req, res) => {
    const body = Vision.safeParse(req.body)
    if (!body.success) { res.status(400).json({ error: 'Send a PNG, JPEG or WebP picture under 5 MB.' }); return }
    const [, mediaType, data] = body.data.image.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/)!
    const abort = new AbortController()
    res.on('close', () => abort.abort())
    try { res.json(await o.provider!.read({ mediaType: mediaType as 'image/png', data }, abort.signal)) }
    catch (e) { if (!abort.signal.aborted) { if (!(e instanceof ProviderError)) console.error('[vision]', e); res.status(e instanceof ProviderError ? e.status : 500).json({ error: e instanceof ProviderError ? e.message : 'The picture could not be read.' }) } }
  })
  api.use((_req, res) => { res.status(404).json({ error: 'Not found.' }) })
  api.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    res.status(err.status ?? 500).json({ error: err.status === 413 ? 'That is too large to send.' : err.status === 400 ? 'That request was not in the expected format.' : 'Something went wrong.' })
  })
  app.use('/api', api)
  return app
}

/** European Central Bank reference rates, published each working day. */
async function fetchRates(): Promise<unknown> {
  const res = await fetch('https://api.frankfurter.dev/v1/latest?base=EUR', { signal: AbortSignal.timeout(10_000) })
  if (!res.ok) throw new Error(`rates ${res.status}`)
  return z.object({ base: z.literal('EUR'), date: z.string(), rates: z.record(z.string(), z.number().positive()) }).parse(await res.json())
}
