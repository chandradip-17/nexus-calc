import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AddressInfo } from 'node:net'
import Anthropic from '@anthropic-ai/sdk'
import { createApp } from '../server/app.ts'
import type { AppOptions } from '../server/app.ts'
import { anthropic } from '../server/providers/anthropic.ts'
import { openaiCompatible } from '../server/providers/openai.ts'
import { ProviderError } from '../server/providers/types.ts'
import type { Provider } from '../server/providers/types.ts'

const open: (() => void)[] = []
afterEach(() => { open.splice(0).forEach((f) => f()); vi.restoreAllMocks() })
async function start(o: Partial<AppOptions>) {
  const s = createApp({ provider: null, aiRateLimit: 20, csp: true, ...o }).listen(0, '127.0.0.1')
  await new Promise((r) => s.once('listening', r))
  open.push(() => s.close())
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`
}
const post = (url: string, body: unknown, headers = {}) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) })
const events = async (r: Response) => (await r.text()).split('\n\n').filter(Boolean).map((l) => JSON.parse(l.slice(6)))
const say = (text: string) => ({ messages: [{ role: 'user', text }] })
const fake = (chat: Provider['chat']): Provider => ({ id: 'fake', model: 'fake-1', chat, read: async () => ({ expression: '2+2', confident: true }) })

describe('server', () => {
  it('reports health and sets security headers', async () => {
    const r = await fetch(`${await start({})}/api/health`)
    expect(await r.json()).toEqual({ ok: true, ai: null })
    expect(r.headers.get('content-security-policy')).toContain("script-src 'self'")
    expect(r.headers.get('content-security-policy')).not.toContain("'unsafe-eval'")
    expect(r.headers.get('x-powered-by')).toBeNull()
  })
  it('says so when no model is connected', async () => expect((await post(`${await start({})}/api/ai/chat`, say('hi'))).status).toBe(503))
  it('rejects malformed, oversized and cross-site requests', async () => {
    const u = await start({ provider: fake(async () => 'x') })
    expect((await post(`${u}/api/ai/chat`, { messages: [] })).status).toBe(400)
    expect((await post(`${u}/api/ai/chat`, '{nope')).status).toBe(400)
    expect((await post(`${u}/api/ai/chat`, { messages: [{ role: 'user', text: 'x'.repeat(400_000) }] })).status).toBe(413)
    expect((await post(`${u}/api/ai/vision`, { image: 'http://evil.example/x.png' })).status).toBe(400)
    expect((await post(`${u}/api/ai/chat`, say('hi'), { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
    expect((await fetch(`${u}/api/none`)).status).toBe(404)
  })
  it('limits AI requests per minute, then recovers', async () => {
    let t = 1e6
    const u = await start({ aiRateLimit: 2, now: () => t, provider: fake(async (_s, _t, _o, emit) => { emit({ type: 'text', text: 'ok' }); return 'ok' }) })
    const go = async () => (await post(`${u}/api/ai/chat`, say('hi'))).status
    expect([await go(), await go(), await go()]).toEqual([200, 200, 429])
    t += 61_000
    expect(await go()).toBe(200)
  })
  it('streams tool results and flags invented figures', async () => {
    const u = await start({ provider: fake(async (_s, _t, onTool, emit) => { onTool('calculate', { expression: '12*12' }); const text = 'It is 144, or maybe 155.'; emit({ type: 'text', text }); return text }) })
    const e = await events(await post(`${u}/api/ai/chat`, say('12 times 12')))
    expect(e.map((x) => x.type)).toEqual(['tool', 'text', 'done'])
    expect(e[0].cards[0].result.text).toBe('144')
    expect(e[2].unconfirmed).toEqual(['155'])
  })
  it('turns provider failures into readable errors without leaking details', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const a = await start({ provider: fake(async () => { throw new ProviderError('The AI provider is busy.') }) })
    expect((await events(await post(`${a}/api/ai/chat`, say('hi'))))[0]).toEqual({ type: 'error', error: 'The AI provider is busy.' })
    const b = await start({ provider: fake(async () => { throw new Error('secret sk-123') }) })
    expect(JSON.stringify(await events(await post(`${b}/api/ai/chat`, say('hi'))))).not.toContain('sk-123')
  })
  it('caches exchange rates and survives an outage', async () => {
    let t = 0; let calls = 0; let up = true
    const u = await start({ now: () => t, fetchRates: async () => { calls++; if (!up) throw new Error(); return { base: 'EUR', date: 'd', rates: { USD: 1.1 } } } })
    await fetch(`${u}/api/rates`); await fetch(`${u}/api/rates`); expect(calls).toBe(1)
    up = false; t = 1e9
    expect((await (await fetch(`${u}/api/rates`)).json()).rates.USD).toBe(1.1)
    expect((await fetch(`${await start({ fetchRates: async () => { throw new Error() } })}/api/rates`)).status).toBe(502)
  })
})

/** Replays canned API responses and records what was sent. */
function replay(...replies: ((n: number) => Response)[]) {
  const sent: any[] = []
  const f = (async (_u: unknown, init: RequestInit) => { sent.push({ headers: new Headers(init.headers as HeadersInit), body: JSON.parse(String(init.body)) }); return replies[Math.min(sent.length, replies.length) - 1](sent.length) }) as unknown as typeof fetch
  return { f, sent }
}
const sse = (blocks: object[], stop: string) => () => {
  const ev: any[] = [{ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }]
  blocks.forEach((b: any, index) => {
    ev.push({ type: 'content_block_start', index, content_block: b.type === 'text' ? { type: 'text', text: '' } : { ...b, input: {} } })
    ev.push({ type: 'content_block_delta', index, delta: b.type === 'text' ? { type: 'text_delta', text: b.text } : { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } })
    ev.push({ type: 'content_block_stop', index })
  })
  ev.push({ type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } }, { type: 'message_stop' })
  return new Response(ev.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } })
}
const run = (p: Provider) => { const seen: string[] = []; return { seen, done: p.chat('sys', [{ role: 'user', text: 'q' }], (n) => { seen.push(n); return { ok: true, content: '{"result":"4"}' } }, () => {}, new AbortController().signal) } }

describe('Anthropic provider', () => {
  const make = (f: typeof fetch) => anthropic('claude-opus-5-6', new Anthropic({ apiKey: 'test', baseURL: 'https://example.test', fetch: f, maxRetries: 0 }))
  it('runs the tool loop and returns results to the model', async () => {
    const { f, sent } = replay(sse([{ type: 'tool_use', id: 't1', name: 'calculate', input: { expression: '2+2' } }], 'tool_use'), sse([{ type: 'text', text: 'It is 4.' }], 'end_turn'))
    const r = run(make(f))
    expect(await r.done).toBe('It is 4.')
    expect(r.seen).toEqual(['calculate'])
    expect(sent[1].body.messages.at(-1).content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 't1', content: '{"result":"4"}' })
    expect(sent[0].body).toMatchObject({ model: 'claude-opus-5-6', fallbacks: 'default', output_config: { effort: 'medium' } })
    expect(sent[0].body).not.toHaveProperty('temperature')
  })
  it('handles refusals, bad keys and outages', async () => {
    await expect(run(make(replay(sse([], 'refusal')).f)).done).rejects.toThrow(/declined/)
    await expect(run(make(replay(() => Response.json({ type: 'error', error: { type: 'authentication_error', message: 'x' } }, { status: 401 })).f)).done).rejects.toThrow(/key was rejected/)
    await expect(run(make((async () => { throw new TypeError('fetch failed') }) as unknown as typeof fetch)).done).rejects.toThrow(/could not be reached/)
  })
  it('stops a model that never stops calling tools', async () => {
    const { f, sent } = replay(sse([{ type: 'tool_use', id: 't', name: 'calculate', input: {} }], 'tool_use'))
    await expect(run(make(f)).done).rejects.toThrow(/too many steps/)
    expect(sent.length).toBe(8)
  })
})

describe('OpenAI-compatible provider', () => {
  const make = (f: typeof fetch) => openaiCompatible({ baseUrl: 'https://example.test/v1', model: 'm' }, f)
  const msg = (message: object) => () => Response.json({ choices: [{ message }] })
  it('runs the tool loop', async () => {
    const { f, sent } = replay(msg({ content: null, tool_calls: [{ id: 'c', function: { name: 'calculate', arguments: '{"expression":"2+2"}' } }] }), msg({ content: 'It is 4.' }))
    expect(await run(make(f)).done).toBe('It is 4.')
    expect(sent[1].body.messages.at(-1)).toEqual({ role: 'tool', tool_call_id: 'c', content: '{"result":"4"}' })
  })
  it('explains failures', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(run(make((async () => new Response('no', { status: 429 })) as unknown as typeof fetch)).done).rejects.toThrow(/busy/)
    await expect(run(make((async () => new Response('html')) as unknown as typeof fetch)).done).rejects.toThrow(/could not be read/)
  })
})
