import { config } from '../config.ts'
import { anthropic } from './anthropic.ts'
import { openaiCompatible } from './openai.ts'
import type { Provider } from './types.ts'

/** Null means the app runs on its own engine alone, which is a supported way to run it. */
export function createProvider(): Provider | null {
  const { provider, openai } = config
  if (provider === 'none') return null
  if (provider === 'anthropic') return anthropic(config.anthropicModel)
  if (provider === 'openai-compatible') {
    if (openai.baseUrl && openai.model) return openaiCompatible({ baseUrl: openai.baseUrl, key: openai.key, model: openai.model })
    console.warn('OPENAI_COMPAT_BASE_URL and OPENAI_COMPAT_MODEL are both needed. Running without a language model.')
    return null
  }
  console.warn(`Unknown AI_PROVIDER "${provider}". Running without a language model.`)
  return null
}
