# NEXUS CALC

**Beyond Numbers. Beyond Limits.**

A calculator that works out every answer twice, by two independent methods, and shows you both. It covers everyday and scientific calculation, algebra and calculus with worked steps, graphs, money, statistics, unit and currency conversion, programmer maths, a photo solver and an assistant you can talk to.

## Run it

Needs Node 24 or newer.

```
npm install
npm run build
npm start
```

Then open http://localhost:5173. For development with live reload, use `npm run dev` instead of the last two.

Nothing else is required. With no key, the assistant is answered by the built-in engine, in the browser, offline.

## Connect a language model (optional)

A model adds open-ended conversation and better photo reading. Copy `.env.example` to `.env`, then choose one:

**Anthropic.** Set `AI_PROVIDER=anthropic`, then sign in or add a key:

```
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

**Any OpenAI-compatible service**, hosted or local: set `AI_PROVIDER=openai-compatible` with `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_MODEL` and, if it needs one, `OPENAI_COMPAT_API_KEY`.

| Variable | Default | Purpose |
|---|---|---|
| `AI_PROVIDER` | detected from keys | `anthropic`, `openai-compatible` or `none` |
| `ANTHROPIC_API_KEY` | | Read on the server only |
| `ANTHROPIC_MODEL` | `claude-opus-5-6` | This model requires 30-day data retention |
| `OPENAI_COMPAT_BASE_URL`, `_API_KEY`, `_MODEL` | | For any compatible endpoint |
| `PORT` | `5173` | |
| `HOST` | `127.0.0.1` | Set to `0.0.0.0` to accept other devices or to deploy |
| `TRUST_PROXY` | `0` | Number of proxies in front, so rate limits see real addresses |
| `AI_RATE_LIMIT` | `20` | Assistant requests a minute, per address |

Keys never reach the browser. The page talks only to this server. If you deploy it with a key, put a sign-in in front: the rate limit slows abuse but does not stop strangers spending your credit. The camera needs HTTPS anywhere except localhost.

## Put it on Vercel

Import the repository and deploy. `vercel.json` holds the settings, so nothing needs changing in the dashboard. The pages are served as files, and everything under `/api` (exchange rates and the assistant) runs as one function.

To connect a language model, add the variables above under Settings, Environment Variables, then redeploy. Use a key there, since `ant auth login` only works on your own computer. `PORT`, `HOST` and `TRUST_PROXY` are not used on Vercel. The rate limit is counted separately by each running copy of the function, so treat it as a rough brake.

To see exactly what Vercel will receive, run `npm run build`, then `node scripts/vercel.mjs`, and look in `.vercel/output`.

## How it stays honest

1. **One parser.** Typed, tapped, spoken and photographed input all pass through one strict maths parser. `eval` is never used.
2. **Two methods.** Arithmetic is redone as exact fractions or at 96 digits. Solutions are substituted back. Derivatives are compared with measured slopes, and integrals with numerical area. Loans are simulated month by month.
3. **A visible verdict.** Each answer is marked checked, partly checked or not confirmed.
4. **A supervised model.** The language model must call the engine for numbers. Its reply is then compared with what the engine returned, and any figure it introduced itself is flagged on screen.

## Where things are

| Folder | What it holds |
|---|---|
| `src/engine` | Parser, exact arithmetic, solver, calculus, matrices, finance, statistics, graphs. No UI, no network. |
| `src/assistant` | Offline assistant, the tools offered to a model, and the figure check |
| `src/lib/glyphs.ts`, `ocr.ts` | The photo reader |
| `src/components`, `src/pages` | Interface |
| `server` | Express server, model providers, exchange rates |

The engine runs in both the browser and the server, so a model and a person get the same answer.

## Tests

```
npm test          # engine, assistant and server
npm run test:e2e  # the built app in a real browser (run npm run build first)
```

The browser tests use Microsoft Edge. Set `BROWSER_CHANNEL=chrome` to use Chrome.

## Limits

- Some integrals have no formula in ordinary functions. You get a numerical value and a note saying so.
- Equations outside the known types are solved numerically within a stated range.
- The on-device photo reader handles printed text, powers and simple stacked fractions. It does not read handwriting reliably, or roots.
- The income tax bands start as India's new regime for 2025–26. They are editable, and are not tax advice.
- Speech input uses the browser's own service. In Chrome and Edge that sends audio to the browser maker.
- Exchange rates come from the European Central Bank through frankfurter.dev, once a day.
