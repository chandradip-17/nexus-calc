import { config } from './config.ts'
import { createApp } from './app.ts'
import { createProvider } from './providers/index.ts'

// The API as a Vercel function. scripts/vercel.mjs bundles this file, and Vercel serves the pages itself.
// Vercel puts one proxy in front and overwrites any address a visitor claims to have, so trusting it is safe.
export default createApp({ provider: createProvider(), aiRateLimit: config.aiRateLimit, trustProxy: 1, csp: true })
