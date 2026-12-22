/**
 * Checks an LLM's prose against the engine. Any figure that no engine result, tool input or
 * user message accounts for is reported, so an invented number cannot pass unnoticed.
 */
const NUMBER = /(?<![\w.])[-−]?\d[\d,]*(?:\.\d+)?(?:\s*(?:×|\\times)\s*10\^?\{?(-?\d+)\}?|e([+-]?\d+)\b)?/g
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹'

export function figures(text: string): { raw: string; value: number; digits: number }[] {
  const s = text.replace(/\{,\}/g, ',').replace(/(?<=\d)\u202f(?=\d)/g, '').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => `^${[...m].map((c) => SUP.indexOf(c)).join('')}`)
  return [...s.matchAll(NUMBER)].map((m) => {
    const mantissa = m[0].replace(/\s*(?:×|\\times).*$/, '').replace(/e[+-]?\d+$/, '').replace(/,/g, '').replace('−', '-')
    return { raw: m[0].trim().replace(/,$/, ''), value: Number(mantissa) * 10 ** Number(m[1] ?? m[2] ?? 0), digits: mantissa.replace(/^[-0.]+/, '').replace('.', '').length || 1 }
  }).filter((f) => Number.isFinite(f.value))
}

function collect(v: unknown, into: Set<number>, depth = 0): void {
  if (depth > 12) return
  if (typeof v === 'number') into.add(Math.abs(v))
  else if (typeof v === 'string') for (const f of figures(v)) into.add(Math.abs(f.value))
  else if (Array.isArray(v)) for (const x of v) collect(x, into, depth + 1)
  else if (v && typeof v === 'object') for (const x of Object.values(v)) collect(x, into, depth + 1)
}

export function unconfirmed(text: string, evidence: unknown[]): string[] {
  const known = new Set<number>()
  for (const e of evidence) collect(e, known)
  const values = [...known]
  const out: string[] = []
  for (const f of figures(text.replace(/^\s*\d+[.)]\s/gm, ''))) {
    const v = Math.abs(f.value)
    // Counting words and small ordinals ("step 2", "the 3 terms") carry no result.
    if (Number.isInteger(v) && v <= 12) continue
    const same = (k: number) => k === v || Number(k.toPrecision(Math.max(3, f.digits))) === v || Math.abs(k - v) <= 1e-9 * v || (f.raw.includes('.') && Number(k.toFixed(f.raw.split('.')[1].replace(/\D.*/, '').length)) === v) || (Number.isInteger(v) && v >= 100 && Math.round(k) === v)
    // The same figure read as a percentage, or in lakh, crore, thousand, million.
    if (values.some((k) => same(k) || same(k * 100) || same(k / 100) || same(k / 1e3) || same(k / 1e5) || same(k / 1e6) || same(k / 1e7))) continue
    if (!out.includes(f.raw)) out.push(f.raw)
  }
  return out
}
