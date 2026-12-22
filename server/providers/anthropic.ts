import Anthropic from '@anthropic-ai/sdk'
import { TOOL_SPECS } from '../../src/assistant/tools.ts'
import { MAX_ROUNDS, ProviderError, READ_PROMPT } from './types.ts'
import type { Provider } from './types.ts'

const BETAS = ['server-side-fallback-2026-07-01']
/** Models that accept the server-side fallback parameter. Others reject it with a 400. */
const FALLS_BACK = /^claude-(opus-5|fable-5|sonnet-5-[5-9])/

const tools = TOOL_SPECS.map((t) => ({ name: t.name, description: t.description, input_schema: t.schema as Anthropic.Beta.BetaTool.InputSchema, eager_input_streaming: true }))

export function anthropic(model: string, client = new Anthropic({ maxRetries: 2, timeout: 120_000 })): Provider {
  const fallback = FALLS_BACK.test(model) ? { betas: BETAS, fallbacks: 'default' as const } : {}
  return {
    id: 'anthropic', model,
    async chat(system, turns, onTool, emit, signal) {
      const messages: Anthropic.Beta.BetaMessageParam[] = turns.map((t) => ({ role: t.role, content: t.text }))
      let prose = ''
      try {
        for (let round = 0; round < MAX_ROUNDS; round++) {
          const stream = client.beta.messages.stream({ model, max_tokens: 16000, system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }], messages, tools, output_config: { effort: 'medium' }, ...fallback }, { signal })
          stream.on('text', (d) => { prose += d; emit({ type: 'text', text: d }) })
          const res = await stream.finalMessage()
          if (res.stop_reason === 'refusal') throw new ProviderError('The model declined to answer this one.', 422)
          if (res.stop_reason === 'max_tokens') throw new ProviderError('The answer was too long and got cut off. Try a narrower question.')
          if (res.stop_reason !== 'tool_use') return prose
          messages.push({ role: 'assistant', content: res.content as Anthropic.Beta.BetaContentBlockParam[] })
          // callTool validates every input against its schema, which eager input streaming requires.
          const results = res.content.filter((b) => b.type === 'tool_use').map((b): Anthropic.Beta.BetaToolResultBlockParam => {
            const r = onTool(b.name, b.input)
            return { type: 'tool_result', tool_use_id: b.id, content: r.content, is_error: !r.ok }
          })
          messages.push({ role: 'user', content: results })
          if (prose && !/\s$/.test(prose)) { prose += '\n\n'; emit({ type: 'text', text: '\n\n' }) }
        }
        throw new ProviderError('This needed too many steps. Try splitting the question up.')
      } catch (e) { throw translate(e) }
    },
    async read(image, signal) {
      try {
        const res = await client.beta.messages.create({
          model, max_tokens: 4000, ...fallback,
          output_config: { effort: 'medium', format: { type: 'json_schema', schema: { type: 'object', properties: { expression: { type: 'string' }, confident: { type: 'boolean' } }, required: ['expression', 'confident'], additionalProperties: false } } },
          messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } }, { type: 'text', text: READ_PROMPT }] }],
        }, { signal })
        if (res.stop_reason !== 'end_turn') throw new ProviderError('The model could not read this picture.')
        const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join('')
        const out = JSON.parse(text) as { expression?: unknown; confident?: unknown }
        return { expression: String(out.expression ?? '').slice(0, 500), confident: out.confident === true }
      } catch (e) { throw translate(e) }
    },
  }
}

function translate(e: unknown): Error {
  if (e instanceof ProviderError || e instanceof Anthropic.APIUserAbortError) return e
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return new ProviderError('The server’s AI key was rejected. Check ANTHROPIC_API_KEY.', 503)
  if (e instanceof Anthropic.NotFoundError) return new ProviderError('The configured AI model was not found. Check ANTHROPIC_MODEL.', 503)
  if (e instanceof Anthropic.RateLimitError) return new ProviderError('The AI provider is busy. Try again in a minute.', 429)
  if (e instanceof Anthropic.APIConnectionError) return new ProviderError('The AI provider could not be reached.')
  if (e instanceof Anthropic.APIError) { console.error('[anthropic]', e.status, e.message); return new ProviderError(/credit balance/i.test(e.message) ? 'The AI account has no credits left.' : 'The AI provider returned an error.') }
  if (e instanceof SyntaxError || e instanceof Anthropic.AnthropicError) return new ProviderError('The model’s reply could not be read.')
  return e instanceof Error ? e : new Error(String(e))
}
