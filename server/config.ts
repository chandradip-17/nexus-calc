import { existsSync } from 'node:fs'

if (existsSync('.env')) process.loadEnvFile('.env')
const env = (k: string) => process.env[k]?.trim() || undefined

const wanted = env('AI_PROVIDER')?.toLowerCase()
const detected = env('ANTHROPIC_API_KEY') || env('ANTHROPIC_AUTH_TOKEN') || env('ANTHROPIC_PROFILE') ? 'anthropic' : env('OPENAI_COMPAT_BASE_URL') ? 'openai-compatible' : 'none'

export const config = {
  provider: wanted ?? detected,
  anthropicModel: env('ANTHROPIC_MODEL') ?? 'claude-opus-5-6',
  openai: { baseUrl: env('OPENAI_COMPAT_BASE_URL')?.replace(/\/+$/, ''), key: env('OPENAI_COMPAT_API_KEY'), model: env('OPENAI_COMPAT_MODEL') },
  port: Number(env('PORT') ?? 5173),
  host: env('HOST'),
  aiRateLimit: Math.max(1, Number(env('AI_RATE_LIMIT') ?? 20) || 20),
  /** Number of reverse proxies in front of this server, so per-IP limits see the real address. */
  trustProxy: Number(env('TRUST_PROXY') ?? 0) || 0,
}
