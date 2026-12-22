/** Any endpoint that speaks the OpenAI chat-completions format, hosted or local. */
import { TOOL_SPECS } from '../../src/assistant/tools.ts'
import { MAX_ROUNDS, ProviderError, READ_PROMPT } from './types.ts'
import type { Provider } from './types.ts'

interface Message { role: string; content?: unknown; tool_calls?: { id: string; function: { name: string; arguments: string } }[]; tool_call_id?: string }
const tools = TOOL_SPECS.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } }))

export function openaiCompatible(o: { baseUrl: string; key?: string; model: string }, request: typeof fetch = fetch): Provider {
  const send = async (body: object, signal: AbortSignal): Promise<Message> => {
    let res: Response
    try {
      res = await request(`${o.baseUrl}/chat/completions`, { method: 'POST', signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]), headers: { 'content-type': 'application/json', ...(o.key ? { authorization: `Bearer ${o.key}` } : {}) }, body: JSON.stringify({ model: o.model, ...body }) })
    } catch (e) {
      if (signal.aborted) throw e
      throw new ProviderError('The AI provider could not be reached.')
    }
    if (!res.ok) {
      console.error('[openai-compatible]', res.status, (await res.text()).slice(0, 300))
      throw res.status === 401 || res.status === 403 ? new ProviderError('The server’s AI key was rejected. Check OPENAI_COMPAT_API_KEY.', 503) : res.status === 429 ? new ProviderError('The AI provider is busy. Try again in a minute.', 429) : new ProviderError('The AI provider returned an error.')
    }
    const m = ((await res.json().catch(() => null)) as { choices?: { message?: Message }[] } | null)?.choices?.[0]?.message
    if (!m) throw new ProviderError('The model’s reply could not be read.')
    return m
  }
  return {
    id: 'openai-compatible', model: o.model,
    async chat(system, turns, onTool, emit, signal) {
      const messages: Message[] = [{ role: 'system', content: system }, ...turns.map((t) => ({ role: t.role, content: t.text }))]
      let prose = ''
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const m = await send({ messages, tools }, signal)
        if (typeof m.content === 'string' && m.content.trim()) { const t = (prose ? '\n\n' : '') + m.content.trim(); prose += t; emit({ type: 'text', text: t }) }
        if (!m.tool_calls?.length) return prose
        messages.push({ role: 'assistant', content: m.content ?? null, tool_calls: m.tool_calls })
        for (const c of m.tool_calls) {
          let input: unknown
          try { input = JSON.parse(c.function.arguments || '{}') } catch { input = undefined }
          messages.push({ role: 'tool', tool_call_id: c.id, content: onTool(c.function.name, input).content })
        }
      }
      throw new ProviderError('This needed too many steps. Try splitting the question up.')
    },
    async read(image, signal) {
      const m = await send({ messages: [{ role: 'user', content: [{ type: 'text', text: `${READ_PROMPT} Reply with JSON only: {"expression": string, "confident": boolean}` }, { type: 'image_url', image_url: { url: `data:${image.mediaType};base64,${image.data}` } }] }] }, signal)
      try {
        const out = JSON.parse(String(m.content).match(/\{[\s\S]*\}/)![0]) as { expression?: unknown; confident?: unknown }
        return { expression: String(out.expression ?? '').slice(0, 500), confident: out.confident === true }
      } catch { throw new ProviderError('The model’s reply could not be read.') }
    },
  }
}
