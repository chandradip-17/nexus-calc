import { ask } from '../assistant/local.ts'
import type { Card, Reply } from '../assistant/types.ts'
import { money } from './format.ts'
import { useChat, useMemory, useSettings } from './store.ts'

const options = () => { const s = useSettings.getState(); return { angle: s.angle, vars: useMemory.getState().vars, money: (n: number) => money(n, s.currency) } }
/** Answers with the engine in this browser. Never touches the network. */
export function answerLocally(text: string): Reply {
  const c = useChat.getState()
  const r = ask(text, c.ctx, options())
  c.setCtx(r.ctx)
  return r.reply
}
export const answerOnce = (text: string): Reply => ask(text, {}, options()).reply

let running: AbortController | null = null
export const stop = () => running?.abort()
export async function send(text: string, useModel: boolean) {
  const c = useChat.getState()
  c.push({ role: 'user', text })
  if (!useModel) { c.push({ role: 'assistant', ...answerLocally(text) }); return }
  const id = c.push({ role: 'assistant', text: '', cards: [], source: 'llm', pending: true })
  const abort = (running = new AbortController())
  const patch = useChat.getState().patch
  try {
    const history = useChat.getState().messages.filter((m) => m.id !== id && m.text.trim()).slice(-20).map((m) => ({ role: m.role, text: m.text.slice(0, 6000) }))
    while (history[0]?.role === 'assistant') history.shift()
    const { angle, currency } = useSettings.getState()
    const res = await fetch('/api/ai/chat', { method: 'POST', signal: abort.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: history, angle, currency, mode: c.tutor ? 'tutor' : 'standard' }) })
    if (!res.ok || !res.body) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? 'The assistant’s server did not respond.')
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
    let buf = ''
    let finished = false
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buf += value
      const parts = buf.split('\n\n')
      buf = parts.pop()!
      for (const p of parts) {
        if (!p.startsWith('data: ')) continue
        const e = JSON.parse(p.slice(6)) as { type: string; text?: string; cards?: Card[]; error?: string; model?: string; unconfirmed?: string[] }
        if (e.type === 'text') patch(id, (m) => ({ text: m.text + e.text }))
        else if (e.type === 'tool' && e.cards?.length) patch(id, (m) => ({ cards: [...(m.cards ?? []), ...e.cards!] }))
        else if (e.type === 'error') throw new Error(e.error)
        else if (e.type === 'done') { finished = true; patch(id, { pending: false, model: e.model, unconfirmed: e.unconfirmed }) }
      }
    }
    if (!finished) throw new Error('The connection closed before the answer was complete.')
  } catch (e) {
    if (abort.signal.aborted) { patch(id, (m) => ({ pending: false, text: m.text || 'Stopped.' })); return }
    // The engine is right here, so a failed model call never leaves the question unanswered.
    const why = e instanceof TypeError ? 'The language model could not be reached.' : (e as Error).message
    patch(id, { ...answerLocally(text), pending: false, notice: `${why} The built-in engine answered instead.` })
  } finally { if (running === abort) running = null }
}
