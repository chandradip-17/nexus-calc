/** Polynomials with exact rational coefficients, index = power. */
import { unwrap } from './print.ts'
import type { Node } from './print.ts'
import { add, div, evalRational, gcd, isZero, isqrt, mul, neg, pow, rat, ratToLatex, ratToText, sub, toNumber } from './rational.ts'
import type { Rat } from './rational.ts'

export type Poly = Rat[]
const ZERO = rat(0)
const ONE = rat(1)
export const trim = (p: Poly): Poly => { const q = [...p]; while (q.length > 1 && isZero(q[q.length - 1])) q.pop(); return q.length ? q : [ZERO] }
export const degree = (p: Poly) => trim(p).length - 1
export const isZeroPoly = (p: Poly) => degree(p) === 0 && isZero(trim(p)[0])
export const pAdd = (a: Poly, b: Poly) => trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => add(a[i] ?? ZERO, b[i] ?? ZERO)))
export const pNeg = (a: Poly) => a.map(neg)
export const pSub = (a: Poly, b: Poly) => pAdd(a, pNeg(b))
export const pMul = (a: Poly, b: Poly) => {
  const out: Poly = Array.from({ length: a.length + b.length - 1 }, () => ZERO)
  a.forEach((x, i) => b.forEach((y, j) => { out[i + j] = add(out[i + j], mul(x, y)) }))
  return trim(out)
}
export const pScale = (a: Poly, k: Rat) => trim(a.map((x) => mul(x, k)))
export const pEval = (p: Poly, x: Rat): Rat => p.reduceRight((acc, c) => add(mul(acc, x), c), ZERO)
export const pDeriv = (p: Poly): Poly => trim(p.slice(1).map((c, i) => mul(c, rat(i + 1))))
export function pDivmod(a: Poly, b: Poly): [Poly, Poly] {
  let r = trim(a)
  const d = trim(b)
  const q: Poly = Array.from({ length: Math.max(1, r.length - d.length + 1) }, () => ZERO)
  while (r.length >= d.length && !isZeroPoly(r)) {
    const k = r.length - d.length
    const c = div(r[r.length - 1], d[d.length - 1])
    q[k] = c
    const shifted: Poly = [...Array.from({ length: k }, () => ZERO), ...pScale(d, c)]
    r = trim(pSub(r, shifted).slice(0, r.length - 1))
    if (k === 0) break
  }
  return [trim(q), r]
}
export function pGcd(a: Poly, b: Poly): Poly {
  let [x, y] = [trim(a), trim(b)]
  while (!isZeroPoly(y)) [x, y] = [y, pDivmod(x, y)[1]]
  return pScale(x, div(ONE, x[x.length - 1]))
}

/** Reads a tree as numerator / denominator in one variable, or null when it is not a rational function. */
export function toRationalFunction(node: Node, x: string): { p: Poly; q: Poly } | null {
  const go = (raw: Node): { p: Poly; q: Poly } => {
    const n = unwrap(raw)
    if (n.type === 'SymbolNode' && n.name === x) return { p: [ZERO, ONE], q: [ONE] }
    if (n.type === 'OperatorNode') {
      const a = go(n.args[0])
      if (n.fn === 'unaryMinus') return { p: pNeg(a.p), q: a.q }
      if (n.fn === 'unaryPlus') return a
      if (n.fn === 'pow') {
        const e = evalRational(n.args[1])
        if (e.d !== 1n || e.n > 24n || e.n < -24n) throw new Error('power')
        let r = { p: [ONE] as Poly, q: [ONE] as Poly }
        const base = e.n < 0n ? { p: a.q, q: a.p } : a
        if (isZeroPoly(base.q)) throw new Error('zero')
        for (let i = 0n; i < (e.n < 0n ? -e.n : e.n); i++) r = { p: pMul(r.p, base.p), q: pMul(r.q, base.q) }
        return r
      }
      const b = go(n.args[1])
      switch (n.fn) {
        case 'add': return { p: pAdd(pMul(a.p, b.q), pMul(b.p, a.q)), q: pMul(a.q, b.q) }
        case 'subtract': return { p: pSub(pMul(a.p, b.q), pMul(b.p, a.q)), q: pMul(a.q, b.q) }
        case 'multiply': return { p: pMul(a.p, b.p), q: pMul(a.q, b.q) }
        case 'divide':
          if (isZeroPoly(b.p)) throw new Error('zero')
          return { p: pMul(a.p, b.q), q: pMul(a.q, b.p) }
      }
      throw new Error('op')
    }
    return { p: [evalRational(n)], q: [ONE] }
  }
  try {
    const r = go(node)
    if (r.p.length > 30) return null
    // A constant denominator belongs in the coefficients.
    return degree(r.q) === 0 ? { p: pScale(r.p, div(ONE, trim(r.q)[0])), q: [ONE] } : r
  } catch {
    return null
  }
}

export function toPoly(node: Node, x: string): Poly | null {
  const r = toRationalFunction(node, x)
  return r && degree(r.q) === 0 ? trim(r.p) : null
}

/** Scales to coprime integer coefficients with a positive leading term. */
export function toIntegers(p: Poly): { ints: bigint[]; factor: Rat } {
  const t = trim(p)
  const l = t.reduce((acc, c) => (acc * c.d) / gcd(acc, c.d), 1n)
  const scaled = t.map((c) => (c.n * l) / c.d)
  let g = scaled.reduce((acc, c) => gcd(acc, c), 0n) || 1n
  if (scaled[scaled.length - 1] < 0n) g = -g
  return { ints: scaled.map((c) => c / g), factor: rat(g, l) }
}

export function polyLatex(p: Poly, x = 'x', text = false): string {
  const t = trim(p)
  const f = text ? ratToText : ratToLatex
  const parts: string[] = []
  for (let k = t.length - 1; k >= 0; k--) {
    const c = t[k]
    if (isZero(c)) continue
    const negative = c.n < 0n
    const mag = negative ? neg(c) : c
    const v = k === 0 ? '' : k === 1 ? x : text ? `${x}^${k}` : `${x}^{${k}}`
    const coef = v && mag.n === 1n && mag.d === 1n ? '' : text && v && mag.d !== 1n ? `(${f(mag)})` : f(mag)
    parts.push(parts.length ? ` ${negative ? '-' : '+'} ${coef}${v}` : `${negative ? '-' : ''}${coef}${v}`)
  }
  return parts.join('') || '0'
}

/** Rational roots, each with its multiplicity, plus whatever cannot be split further over the rationals. */
export function rationalRoots(p: Poly): { roots: { r: Rat; m: number }[]; rest: Poly } {
  let rest = trim(p)
  const roots: { r: Rat; m: number }[] = []
  const take = (r: Rat) => {
    let m = 0
    while (degree(rest) > 0 && isZero(pEval(rest, r))) { rest = pDivmod(rest, [neg(r), ONE])[0]; m++ }
    if (m) roots.push({ r, m })
  }
  take(ZERO)
  if (degree(rest) === 0) return { roots, rest }
  const { ints } = toIntegers(rest)
  const divisors = (v: bigint): bigint[] | null => {
    const a = v < 0n ? -v : v
    if (a > 10n ** 10n) return null
    const out: bigint[] = []
    for (let k = 1n; k * k <= a; k++) if (a % k === 0n) { out.push(k); if (k * k !== a) out.push(a / k) }
    return out.sort((x, y) => (x < y ? -1 : 1))
  }
  const ps = divisors(ints[0])
  const qs = divisors(ints[ints.length - 1])
  if (ps && qs && ps.length * qs.length < 5000) {
    const seen = new Set<string>()
    for (const q of qs) for (const a of ps) for (const s of [1n, -1n]) {
      if (degree(rest) === 0) break
      const r = rat(s * a, q)
      const key = ratToText(r)
      if (!seen.has(key)) { seen.add(key); take(r) }
    }
  }
  return { roots, rest }
}

/** p + q√m, where m < 0 means an imaginary part. */
export interface Surd { p: Rat; q: Rat; m: bigint }
export function squareFree(n: bigint): [bigint, bigint] {
  let inner = n < 0n ? -n : n
  let outer = 1n
  const root = isqrt(inner)
  if (root * root === inner) return [root, n < 0n ? -1n : 1n]
  for (let k = 2n; k * k <= inner && k < 100000n; k++) while (inner % (k * k) === 0n) { inner /= k * k; outer *= k }
  return [outer, n < 0n ? -inner : inner]
}
export function quadraticRoots(p: Poly): { disc: bigint; roots: Surd[]; a: bigint; b: bigint; c: bigint } {
  const { ints: [c, b, a] } = toIntegers(p)
  const disc = b * b - 4n * a * c
  const [s, m] = squareFree(disc)
  const mid = rat(-b, 2n * a)
  const q = rat(s, 2n * a)
  if (disc === 0n) return { disc, a, b, c, roots: [{ p: mid, q: ZERO, m: 1n }] }
  if (m === 1n) return { disc, a, b, c, roots: [{ p: add(mid, q), q: ZERO, m: 1n }, { p: sub(mid, q), q: ZERO, m: 1n }] }
  return { disc, a, b, c, roots: [{ p: mid, q, m }, { p: mid, q: neg(q), m }] }
}
export function surdValue(s: Surd): { re: number; im: number } {
  const w = toNumber(s.q) * Math.sqrt(Math.abs(Number(s.m)))
  return s.m < 0n ? { re: toNumber(s.p), im: w } : { re: toNumber(s.p) + w, im: 0 }
}
export function surdString(s: Surd, latex: boolean): string {
  if (isZero(s.q)) return latex ? ratToLatex(s.p) : ratToText(s.p)
  const inner = s.m < 0n ? -s.m : s.m
  const unit = (inner === 1n ? '' : latex ? `\\sqrt{${inner}}` : `√${inner}`) + (s.m < 0n ? 'i' : '')
  const d = (s.p.d * s.q.d) / gcd(s.p.d, s.q.d)
  const pn = (s.p.n * d) / s.p.d
  const qn = (s.q.n * d) / s.q.d
  const mag = qn < 0n ? -qn : qn
  const term = (mag === 1n ? '' : mag.toString()) + unit
  const top = pn === 0n ? `${qn < 0n ? '-' : ''}${term}` : `${pn} ${qn < 0n ? '-' : '+'} ${term}`
  if (d === 1n) return top
  return latex ? `\\frac{${top}}{${d}}` : pn === 0n ? `${top}/${d}` : `(${top})/${d}`
}

export interface Cx { re: number; im: number }
/** All complex roots by Aberth iteration. */
export function numericRoots(p: Poly): Cx[] {
  const t = trim(p).map(toNumber)
  const n = t.length - 1
  if (n < 1) return []
  const lead = t[n]
  const c = t.map((x) => x / lead)
  const radius = 1 + Math.max(...c.slice(0, n).map(Math.abs))
  const z: Cx[] = Array.from({ length: n }, (_, k) => ({ re: radius * 0.6 * Math.cos((2 * Math.PI * k) / n + 0.4), im: radius * 0.6 * Math.sin((2 * Math.PI * k) / n + 0.4) }))
  const cm = (a: Cx, b: Cx): Cx => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re })
  const cd = (a: Cx, b: Cx): Cx => { const m = b.re * b.re + b.im * b.im || 1e-300; return { re: (a.re * b.re + a.im * b.im) / m, im: (a.im * b.re - a.re * b.im) / m } }
  for (let it = 0; it < 500; it++) {
    let move = 0
    for (let i = 0; i < n; i++) {
      let f: Cx = { re: 0, im: 0 }
      let g: Cx = { re: 0, im: 0 }
      for (let k = n; k >= 0; k--) { g = cm(g, z[i]); g = { re: g.re + f.re, im: g.im + f.im }; f = cm(f, z[i]); f.re += c[k] }
      const w = cd(f, g)
      let s: Cx = { re: 0, im: 0 }
      for (let j = 0; j < n; j++) if (j !== i) { const r = cd({ re: 1, im: 0 }, { re: z[i].re - z[j].re, im: z[i].im - z[j].im }); s = { re: s.re + r.re, im: s.im + r.im } }
      const ws = cm(w, s)
      const d = cd(w, { re: 1 - ws.re, im: -ws.im })
      z[i] = { re: z[i].re - d.re, im: z[i].im - d.im }
      move = Math.max(move, Math.hypot(d.re, d.im) / Math.max(1, Math.hypot(z[i].re, z[i].im)))
    }
    if (move < 1e-15) break
  }
  return z.map((r) => (Math.abs(r.im) < 1e-9 * Math.max(1, Math.abs(r.re)) ? { re: r.re, im: 0 } : r)).sort((a, b) => Number(a.im !== 0) - Number(b.im !== 0) || (Math.abs(a.re - b.re) > 1e-9 ? a.re - b.re : b.im - a.im))
}
export { pow as ratPow }
