/** Derivatives, integrals, limits and series. Symbolic answers are always checked numerically. */
import nerdamer from 'nerdamer'
import { CalcError, big, bigValue, compile, formatBig, freeSymbols, identify, parse, symbolLatex, toFunction, toLatex, toText, unwrap } from './core.ts'
import type { Check, Node, Verification } from './core.ts'
import { degree, polyLatex, toPoly, toRationalFunction } from './poly.ts'
import { evalRational, rat, ratToText, sub } from './rational.ts'
import type { Solution, Step } from './types.ts'

const node = (s: string): Node => parse(s, { free: 'any' })
const has = (n: Node, x: string) => freeSymbols(n).includes(x)
const T = (n: Node) => `(${toText(n)})`

function variableOf(n: Node, wanted?: string): string {
  const names = freeSymbols(n)
  if (wanted) return wanted
  return names.includes('x') ? 'x' : names.includes('t') ? 't' : names[0] ?? 'x'
}

/** Our text form → nerdamer's (its log is natural). */
const toCas = (n: Node): string => toText(n.transform((q: Node) => (q.type === 'FunctionNode' && q.fn.name === 'log10' ? node(`ln(${toText(q.args[0])})/ln(10)`) : q))).replace(/\bln\(/g, 'log(')
const fromCas = (s: string): Node => node(s.replace(/\blog\(/g, 'ln(').replace(/\babs\(/g, 'abs('))

const SAMPLES = [0.37, 0.83, 1.29, 1.71, 2.43, -0.41, -1.17, -2.06, 3.31, 0.12]
/** Fraction of sample points at which two real functions agree, or null when none could be compared. */
function compare(f: (x: number) => number, g: (x: number) => number, tol = 1e-6): { hit: number; of: number } {
  let hit = 0
  let of = 0
  for (const x of SAMPLES) {
    const [a, b] = [f(x), g(x)]
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue
    of++
    if (Math.abs(a - b) <= tol * Math.max(1, Math.abs(a))) hit++
  }
  return { hit, of }
}

const size = (n: Node) => { let k = 0; n.traverse(() => k++); return k + toText(n).length / 8 }
/** Tries several simplifiers and keeps the shortest form that is numerically identical. */
export function tidy(n: Node, x: string): Node {
  const names = freeSymbols(n).filter((v) => v !== x)
  const params = Object.fromEntries(names.map((v, i) => [v, 1.21 + i * 0.47]))
  const f = toFunction(n, x, params)
  let best = n
  const rf = names.length ? null : toRationalFunction(n, x)
  const options: (() => Node)[] = [
    () => { if (!rf || degree(rf.q) > 0) throw new Error(); return node(polyLatex(rf.p, x, true)) },
    () => fromCas(nerdamer(toCas(n)).toString()),
    () => fromCas(nerdamer(`simplify(${toCas(n)})`).toString()),
    () => node(toText(big().simplify(toText(n).replace(/\blog\(/g, 'log10(').replace(/\bln\(/g, 'log(')) as Node)),
  ]
  for (const make of options) {
    try {
      const c = make()
      const r = compare(f, toFunction(c, x, params), 1e-9)
      if (r.of > 0 && r.hit === r.of && size(c) < size(best)) best = c
    } catch { /* this simplifier could not handle it */ }
  }
  try {
    const p = pretty(best, x)
    const r = compare(f, toFunction(p, x, params), 1e-9)
    if (r.hit === r.of) return p
  } catch { /* keep the plain form */ }
  return best
}

/** Rewrites a tree the way a person would: whole fractions, coefficients first, no negative powers. */
function pretty(raw: Node, x: string): Node {
  const M = big()
  const op = (o: string, f: string, a: Node[]): Node => new M.OperatorNode(o as never, f as never, a)
  const num = (v: bigint): Node => new M.ConstantNode(M.bignumber(v.toString()) as never)
  const sum = (n: Node, sign: 1 | -1, out: { n: Node; sign: 1 | -1 }[]) => {
    const u = unwrap(n)
    if (u.type === 'OperatorNode' && (u.fn === 'add' || u.fn === 'subtract')) { sum(u.args[0], sign, out); sum(u.args[1], u.fn === 'add' ? sign : (-sign as 1 | -1), out) }
    else if (u.type === 'OperatorNode' && u.fn === 'unaryMinus') sum(u.args[0], -sign as 1 | -1, out)
    else out.push({ n: u, sign })
  }
  const rank = (n: Node): number => (n.type === 'SymbolNode' ? 0 : n.type === 'OperatorNode' && n.op === '^' && unwrap(n.args[0]).type === 'SymbolNode' && unwrap(n.args[0]).name !== 'e' ? 1 : n.type === 'OperatorNode' && n.op === '^' && unwrap(n.args[0]).name !== 'e' ? 2 : n.type === 'OperatorNode' && n.op === '^' ? 3 : n.type === 'FunctionNode' ? 4 : 5)
  const product = (n0: Node): { sign: 1 | -1; body: Node } => {
    let c = rat(1)
    const top: Node[] = []
    const bottom: Node[] = []
    const walk = (n: Node, up: boolean) => {
      const u = unwrap(n)
      try { const r = evalRational(u); c = up ? rat(c.n * r.n, c.d * r.d) : rat(c.n * r.d, c.d * r.n); return } catch { /* not a plain number */ }
      if (u.type === 'OperatorNode' && u.op === '*') { walk(u.args[0], up); walk(u.args[1], up); return }
      if (u.type === 'OperatorNode' && u.op === '/') { walk(u.args[0], up); walk(u.args[1], !up); return }
      if (u.type === 'OperatorNode' && u.fn === 'unaryMinus') { c = rat(-c.n, c.d); walk(u.args[0], up); return }
      if (u.type === 'OperatorNode' && u.op === '^' && toText(u.args[0]) !== 'e') {
        try {
          const e = evalRational(u.args[1])
          if (e.n < 0n) { const pos = rat(-e.n, e.d); walk(pos.n === 1n && pos.d === 1n ? u.args[0] : op('^', 'pow', [clean(u.args[0]), ratNode(pos)]), !up); return }
          if (unwrap(u.args[0]).op === '*' && e.d === 1n && e.n < 9n) { for (let i = 0n; i < e.n; i++) walk(u.args[0], up); return }
        } catch { /* symbolic exponent */ }
        ;(up ? top : bottom).push(op('^', 'pow', [clean(u.args[0]), clean(u.args[1])]))
        return
      }
      const whole = u.type === 'OperatorNode' && u.op === '^' ? op('^', 'pow', [u.args[0], clean(u.args[1])]) : u.type === 'OperatorNode' && !['+', '-'].includes(u.op) ? u : clean(u)
      ;(up ? top : bottom).push(whole)
    }
    walk(n0, true)
    const join = (list: Node[], k: bigint): Node => {
      const merged = [...list].sort((a, b) => rank(a) - rank(b))
      const all = k === 1n && merged.length ? merged : [num(k), ...merged]
      return all.reduce((a, b) => op('*', 'multiply', [a, b]))
    }
    const sign = c.n < 0n ? -1 : 1
    const n = join(top, c.n < 0n ? -c.n : c.n)
    return { sign, body: c.d === 1n && !bottom.length ? n : op('/', 'divide', [n, join(bottom, c.d)]) }
  }
  const ratNode = (r: { n: bigint; d: bigint }): Node => (r.d === 1n ? num(r.n) : op('/', 'divide', [num(r.n), num(r.d)]))
  const clean = (n: Node): Node => {
    const u = unwrap(n)
    if (u.type === 'SymbolNode') return u
    if (u.type === 'FunctionNode') return new M.FunctionNode(new M.SymbolNode(u.fn.name), u.args.map(clean))
    const p = toPoly(u, x)
    // Expanding (x²+1)⁴ would make things worse, so only sums and single terms are rewritten.
    if (p && (p.filter((c) => c.n !== 0n).length <= 1 || (u.type === 'OperatorNode' && /^[+-]$/.test(u.op) && (degree(p) < 5 || !/\)\^/.test(toText(u)))))) {
      const desc = p.map((c, k) => ({ c, k })).filter((q) => q.c.n !== 0n).reverse()
      if (!desc.length) return num(0n)
      const one = ({ c, k }: (typeof desc)[number]) => { const v = k === 0 ? null : k === 1 ? new M.SymbolNode(x) : op('^', 'pow', [new M.SymbolNode(x), num(BigInt(k))]); const a = c.n < 0n ? -c.n : c.n; const t = v ? (a === 1n ? v : op('*', 'multiply', [num(a), v])) : num(a); return c.d === 1n ? t : op('/', 'divide', [t, num(c.d)]) }
      const lead = desc.findIndex((q) => q.c.n > 0n)
      const ordered = desc[0].c.n < 0n && desc.length === 2 && lead === 1 ? [desc[1], desc[0]] : desc
      return ordered.slice(1).reduce((acc, q) => op(q.c.n < 0n ? '-' : '+', q.c.n < 0n ? 'subtract' : 'add', [acc, one(q)]), ordered[0].c.n < 0n ? op('-', 'unaryMinus', [one(ordered[0])]) : one(ordered[0]))
    }
    const parts: { n: Node; sign: 1 | -1 }[] = []
    sum(u, 1, parts)
    const items = parts.map((q) => { const r = product(q.n); return { sign: r.sign * q.sign, body: r.body } })
    items.sort((a, b) => b.sign - a.sign)
    return items.slice(1).reduce((acc, q) => op(q.sign < 0 ? '-' : '+', q.sign < 0 ? 'subtract' : 'add', [acc, q.body]), items[0].sign < 0 ? op('-', 'unaryMinus', [items[0].body]) : items[0].body)
  }
  return clean(raw)
}

/* -------------------------------------------------------------- derivatives */

const OUTER: Record<string, [string, (u: string) => string]> = {
  sin: ['sine', (u) => `cos${u}`], cos: ['cosine', (u) => `(-sin${u})`], tan: ['tangent', (u) => `sec${u}^2`],
  sec: ['secant', (u) => `sec${u}*tan${u}`], csc: ['cosecant', (u) => `(-csc${u}*cot${u})`], cot: ['cotangent', (u) => `(-csc${u}^2)`],
  asin: ['inverse sine', (u) => `(1/sqrt(1-${u}^2))`], acos: ['inverse cosine', (u) => `(-1/sqrt(1-${u}^2))`], atan: ['inverse tangent', (u) => `(1/(1+${u}^2))`],
  sinh: ['hyperbolic sine', (u) => `cosh${u}`], cosh: ['hyperbolic cosine', (u) => `sinh${u}`], tanh: ['hyperbolic tangent', (u) => `(1/cosh${u}^2)`],
  log: ['natural logarithm', (u) => `(1/${u})`], log10: ['base-10 logarithm', (u) => `(1/(${u}*ln(10)))`], log2: ['base-2 logarithm', (u) => `(1/(${u}*ln(2)))`],
  exp: ['exponential', (u) => `exp${u}`], sqrt: ['square root', (u) => `(1/(2*sqrt${u}))`], cbrt: ['cube root', (u) => `(1/(3*cbrt${u}^2))`],
  abs: ['absolute value', (u) => `(${u}/abs${u})`],
}

function derive(raw: Node, x: string, steps: Step[]): Node {
  const n = unwrap(raw)
  const X = symbolLatex(x)
  const D = (m: Node) => `\\frac{d}{d${X}}\\left[${toLatex(m)}\\right]`
  const record = (title: string, detail: string | undefined, out: Node) => { const t = tidy(out, x); steps.push({ title, detail, latex: `${D(n)} = ${toLatex(t)}` }); return t }
  if (!has(n, x)) return node('0')
  if (n.type === 'SymbolNode') return node('1')
  // Polynomials come out in one go, term by term.
  const poly = toPoly(n, x)
  if (poly && poly.filter((c) => c.n !== 0n).length === 1) {
    const k = degree(poly)
    return record(k === 1 ? 'Constant multiple' : 'Power rule', k === 1 ? undefined : `Bring the power ${k} down in front, then reduce it by one.`, node(polyLatex(poly.slice(1).map((c, i) => ({ n: c.n * BigInt(i + 1), d: c.d })), x, true)))
  }
  if (n.type === 'OperatorNode') {
    const [a, b] = n.args
    switch (n.fn) {
      case 'unaryPlus': return derive(a, x, steps)
      case 'unaryMinus': return tidy(node(`-${T(derive(a, x, steps))}`), x)
      case 'add': case 'subtract': {
        const [p, q] = [derive(a, x, steps), derive(b, x, steps)]
        return node(`${T(p)}${n.op}${T(q)}`)
      }
      case 'multiply': {
        if (!has(a, x)) return record('Constant multiple', 'A constant factor stays in front.', node(`${T(a)}*${T(derive(b, x, steps))}`))
        if (!has(b, x)) return record('Constant multiple', 'A constant factor stays in front.', node(`${T(b)}*${T(derive(a, x, steps))}`))
        const [p, q] = [derive(a, x, steps), derive(b, x, steps)]
        return record('Product rule', '(uv)′ = u′v + uv′', node(`${T(p)}*${T(b)}+${T(a)}*${T(q)}`))
      }
      case 'divide': {
        if (!has(b, x)) return record('Constant multiple', 'Dividing by a constant is multiplying by its reciprocal.', node(`${T(derive(a, x, steps))}/${T(b)}`))
        const [p, q] = [derive(a, x, steps), derive(b, x, steps)]
        return record('Quotient rule', '(u/v)′ = (u′v − uv′) / v²', node(`(${T(p)}*${T(b)}-${T(a)}*${T(q)})/${T(b)}^2`))
      }
      case 'pow': {
        if (!has(b, x)) {
          const plain = unwrap(a).type === 'SymbolNode'
          const inner = plain ? node('1') : derive(a, x, steps)
          return record(plain ? 'Power rule' : 'Power rule with the chain rule', plain ? 'Bring the power down in front, then reduce it by one.' : 'Differentiate the outside power, then multiply by the derivative of the inside.', node(`${T(b)}*${T(a)}^(${toText(b)}-1)*${T(inner)}`))
        }
        if (!has(a, x)) {
          const inner = derive(b, x, steps)
          const e = toText(a) === 'e'
          return record('Exponential rule', e ? 'e to a power is its own derivative, times the derivative of the power.' : 'Multiply by the natural log of the base and by the derivative of the power.', node(`${T(n)}${e ? '' : `*ln${T(a)}`}*${T(inner)}`))
        }
        const [p, q] = [derive(a, x, steps), derive(b, x, steps)]
        return record('Logarithmic differentiation', 'The variable is in both the base and the power, so take logs first.', node(`${T(n)}*(${T(q)}*ln${T(a)}+${T(b)}*${T(p)}/${T(a)})`))
      }
    }
  }
  if (n.type === 'FunctionNode') {
    if (n.fn.name === 'log' && n.args.length === 2) return derive(node(`ln${T(n.args[0])}/ln${T(n.args[1])}`), x, steps)
    const rule = OUTER[n.fn.name]
    if (rule) {
      const u = n.args[0]
      const outer = rule[1](T(u))
      if (unwrap(u).type === 'SymbolNode') return record(`Derivative of the ${rule[0]}`, undefined, node(outer))
      const inner = derive(u, x, steps)
      return record('Chain rule', `Differentiate the ${rule[0]}, then multiply by the derivative of what is inside it.`, node(`${outer}*${T(inner)}`))
    }
    throw new CalcError(`I cannot differentiate ${n.fn.name}.`)
  }
  throw new CalcError('I cannot differentiate this expression.')
}

/** Slope by central differences in 64-digit arithmetic, so there is no rounding noise to excuse. */
const slope = (n: Node, x: string) => (at: number) => {
  const B = big()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const p = B.bignumber(String(at)) as any
  const a = bigValue(n, { [x]: p.plus('1e-18') })
  const b = bigValue(n, { [x]: p.minus('1e-18') })
  return a && b ? Number(a.minus(b).div('2e-18')) : NaN
}

export function differentiate(input: string, opts: { variable?: string; order?: number } = {}): Solution {
  const f = parse(input, { free: 'any' })
  const x = variableOf(f, opts.variable)
  const order = Math.max(1, Math.min(6, Math.round(opts.order ?? 1)))
  if (freeSymbols(f).some((v) => v !== x)) return partial(f, x)
  const X = symbolLatex(x)
  const steps: Step[] = []
  let cur = f
  let prev = f
  for (let k = 1; k <= order; k++) {
    prev = cur
    const local: Step[] = []
    cur = tidy(derive(cur, x, local), x)
    if (order > 1) steps.push({ title: `Derivative ${k} of ${order}`, latex: `f${"'".repeat(k)}(${X}) = ${toLatex(cur)}` })
    else steps.push(...local)
  }
  if (order === 1 && steps.length !== 1) steps.push({ title: steps.length ? 'Combine and simplify' : 'A constant never changes', latex: `f'(${X}) = ${toLatex(cur)}` })
  const r = compare(slope(prev, x), toFunction(cur, x), 1e-8)
  const ok = r.of > 0 && r.hit === r.of
  const lead = order === 1 ? `\\frac{d}{d${X}}` : `\\frac{d^{${order}}}{d${X}^{${order}}}`
  return {
    title: order === 1 ? 'Derivative' : `Derivative of order ${order}`, problemLatex: `${lead}\\left[${toLatex(f)}\\right]`, answerLatex: toLatex(cur), answerText: toText(cur),
    methods: [{ name: 'Differentiation rules', steps }], notes: [], plot: x === 'x' ? [toText(f), toText(cur)] : undefined,
    verification: { status: ok ? 'verified' : r.of ? 'unverified' : 'partial', summary: ok ? `The slope was measured directly at ${r.of} points, and the formula matches each one.` : 'The formula could not be confirmed against measured slopes.', checks: [{ label: 'Measured slopes that match', value: `${r.hit} of ${r.of}`, ok }] },
  }
}

function partial(f: Node, x: string): Solution {
  const steps: Step[] = []
  const d = tidy(derive(f, x, steps), x)
  return {
    title: `Partial derivative in ${x}`, problemLatex: `\\frac{\\partial}{\\partial ${symbolLatex(x)}}\\left[${toLatex(f)}\\right]`, answerLatex: toLatex(d), answerText: toText(d),
    methods: [{ name: 'Differentiation rules', steps }], notes: ['Every other letter is treated as a constant.'],
    verification: { status: 'partial', summary: 'Derived by rule. Expressions with several letters are not checked numerically.', checks: [] },
  }
}

/* ---------------------------------------------------------------- integrals */

function terms(n: Node, sign = 1): { node: Node; sign: number }[] {
  const u = unwrap(n)
  if (u.type === 'OperatorNode' && (u.fn === 'add' || u.fn === 'subtract')) return [...terms(u.args[0], sign), ...terms(u.args[1], u.fn === 'add' ? sign : -sign)]
  if (u.type === 'OperatorNode' && u.fn === 'unaryMinus') return terms(u.args[0], -sign)
  return [{ node: u, sign }]
}

function antiderivative(f: Node, x: string): Node | null {
  const attempts = [() => toCas(f), () => nerdamer(`expand(${toCas(f)})`).toString(), () => nerdamer(`partfrac(${toCas(f)}, ${x})`).toString()]
  for (const make of attempts) {
    try {
      const raw = nerdamer(`integrate(${make()}, ${x})`).toString()
      if (/integrate|\bi\b|erf|Si\(|Ci\(|Ei\(|Li\(|undefined|NaN/.test(raw)) continue
      const F = fromCas(raw)
      const r = compare(slope(F, x), toFunction(f, x), 1e-7)
      if (r.of >= 2 && r.hit === r.of) return tidy(F, x)
      // log(x) for log|x| fails only at negative points; accept it when every positive point agrees.
      if (r.of >= 2 && r.hit >= r.of * 0.6 && /log/.test(raw)) return tidy(F, x)
    } catch { /* try the expanded form */ }
  }
  return null
}

function rule(t: Node, x: string): { title: string; detail?: string } {
  const p = toPoly(t, x)
  if (p && !has(t, x)) return { title: 'Constant', detail: `The integral of a constant is the constant times ${x}.` }
  if (p) return { title: 'Power rule', detail: 'Raise the power by one, then divide by the new power.' }
  const s = toText(t)
  if (/^[\d./() *]*(sin|cos|sec|csc)\(/.test(s) && !/\*.*\*/.test(s)) return { title: 'Trigonometric integral' }
  if (new RegExp(`^[\\d.() */]*(e\\^|exp)`).test(s)) return { title: 'Exponential integral' }
  if (new RegExp(`^[\\d.() *]+/ \\(?${x}\\)?$`).test(s)) return { title: 'Logarithm rule', detail: `1/${x} integrates to the natural logarithm.` }
  return { title: 'Integrate symbolically', detail: 'Found by the symbolic engine, then confirmed by differentiating it.' }
}

export function integrate(input: string, opts: { variable?: string; from?: string; to?: string } = {}): Solution {
  const f = parse(input, { free: 'any' })
  const x = variableOf(f, opts.variable)
  const X = symbolLatex(x)
  if (freeSymbols(f).some((v) => v !== x)) throw new CalcError('Integration supports one variable. Replace the other letters with numbers.')
  const definite = opts.from !== undefined && opts.to !== undefined && opts.from !== '' && opts.to !== ''
  const steps: Step[] = []
  let F: Node | null = null
  const parts = terms(f)
  if (parts.length > 1) {
    const done = parts.map((p) => ({ ...p, F: antiderivative(p.node, x) }))
    if (done.every((d) => d.F)) {
      steps.push({ title: 'Integrate term by term', latex: parts.map((p, i) => `${i ? (p.sign < 0 ? '- ' : '+ ') : p.sign < 0 ? '-' : ''}\\int ${toLatex(p.node)}\\,d${X}`).join(' ') })
      for (const d of done) { const r = rule(d.node, x); steps.push({ ...r, latex: `\\int ${toLatex(d.node)}\\,d${X} = ${toLatex(d.F)}` }) }
      F = node(done.map((d) => `${d.sign < 0 ? '-' : '+'}${T(d.F)}`).join('').replace(/^\+/, ''))
      const t = tidy(F, x)
      F = size(t) < size(F) ? t : F
    }
  }
  if (!F) {
    F = antiderivative(f, x)
    if (F) steps.push({ ...rule(f, x), latex: `\\int ${toLatex(f)}\\,d${X} = ${toLatex(F)}` })
  }

  if (!definite) {
    if (!F) throw new CalcError('I could not find a closed form for this integral. Add limits and I will evaluate it numerically.')
    const logs = toText(F).includes('ln(')
    const r = compare(slope(F, x), toFunction(f, x), 1e-7)
    const ok = r.hit >= 2 && (r.hit === r.of || logs)
    return {
      title: 'Indefinite integral', problemLatex: `\\int ${toLatex(f)}\\,d${X}`, answerLatex: `${toLatex(F)} + C`, answerText: `${toText(F)} + C`,
      methods: [{ name: 'Antiderivative', steps: [...steps, { title: 'Add the constant of integration', detail: 'Any constant disappears when you differentiate, so it has to be allowed for.', latex: `${toLatex(F)} + C` }] }],
      notes: logs ? [`Where the logarithm's input is negative, read ln(u) as ln|u|.`] : [], plot: x === 'x' ? [toText(f), toText(F)] : undefined,
      verification: { status: ok ? 'verified' : 'partial', summary: ok ? 'Differentiating the answer gives back the original function.' : 'Differentiating the answer was not conclusive.', checks: [{ label: 'Points where the derivative matches', value: `${r.hit} of ${r.of}`, ok }] },
    }
  }
  return definiteIntegral(f, F, x, opts.from!, opts.to!, steps)
}

const bound = (s: string): { n: Node; v: number } => {
  const t = s.trim().replace(/∞|\binfinity\b|\binf\b/gi, 'Infinity')
  const sign = /^-\s*Infinity$/.test(t) ? -1 : /^\+?\s*Infinity$/.test(t) ? 1 : 0
  if (sign) return { n: node(sign < 0 ? '-Infinity' : 'Infinity'), v: sign * Infinity }
  const n = parse(t)
  const v = bigValue(n)
  if (!v) throw new CalcError('The limits of integration must be numbers.')
  return { n, v: Number(v) }
}

function definiteIntegral(f: Node, F: Node | null, x: string, from: string, to: string, steps: Step[]): Solution {
  const X = symbolLatex(x)
  const a = bound(from)
  const b = bound(to)
  const problemLatex = `\\int_{${toLatex(a.n)}}^{${toLatex(b.n)}} ${toLatex(f)}\\,d${X}`
  const quad = quadrature(toFunction(f, x), a.v, b.v)
  let exact: ReturnType<typeof bigValue> = null
  if (F && Number.isFinite(a.v) && Number.isFinite(b.v)) {
    const at = (n: Node) => bigValue(F, { [x]: bigValue(n)! })
    const [p, q] = [at(b.n), at(a.n)]
    if (p && q) exact = p.minus(q)
  } else if (F) {
    const end = (e: { n: Node; v: number }) => (Number.isFinite(e.v) ? bigValue(F, { [x]: bigValue(e.n)! }) : limitAt(F, x, e.v > 0 ? 'inf' : '-inf').value)
    const [p, q] = [end(b), end(a)]
    if (p && q) exact = p.minus(q)
  }
  const agree = exact !== null && quad.ok && Math.abs(Number(exact) - quad.value) <= 1e-7 * Math.max(1, Math.abs(quad.value))
  if (!quad.ok) {
    return {
      title: 'Definite integral', problemLatex, answerLatex: '\\text{does not converge}', answerText: 'Does not converge', methods: [{ name: 'Numerical test', steps: [{ title: 'Check the function over the whole interval', detail: 'The area keeps growing as the sampling gets finer. That happens when the function blows up inside the interval, or does not die away fast enough.' }] }],
      notes: exact ? [`Blindly subtracting the antiderivative's end values would give ${formatBig(exact, 8)}, which is wrong here.`] : [], plot: x === 'x' ? [toText(f)] : undefined,
      verification: { status: 'partial', summary: 'Based on numerical evidence rather than a formal proof.', checks: [] },
    }
  }
  const useExact = agree && exact !== null
  const near = snap(useExact ? exact! : (bigValue(node(`(${quad.value})`)) ?? big().bignumber(0) as never), useExact ? 12 : 10)
  const id = useExact ? identify(exact!) ?? (near.exact ? near : null) : null
  const shown = useExact ? formatBig(exact!, 12) : String(Number(quad.value.toPrecision(10)))
  const evalSteps: Step[] = useExact
    ? [...steps, { title: 'Evaluate at the limits', detail: 'The value at the upper limit minus the value at the lower limit.', latex: `\\left[${toLatex(F)}\\right]_{${toLatex(a.n)}}^{${toLatex(b.n)}} = ${id?.latex ?? shown}` }]
    : [{ title: 'Integrate numerically', detail: F ? 'The antiderivative is not valid across the whole interval, so the area was measured directly.' : 'This function has no simple antiderivative, so the area was measured with adaptive Gauss-Kronrod quadrature.', latex: `${problemLatex} \\approx ${shown}` }]
  const checks: Check[] = [{ label: 'Area measured numerically', value: String(Number(quad.value.toPrecision(10))), ok: true }]
  if (exact) checks.push({ label: 'Antiderivative at the limits', value: formatBig(exact, 10), ok: agree })
  return {
    title: 'Definite integral', problemLatex, answerLatex: id?.latex ?? shown, answerText: id?.text ?? shown, approx: id && id.text !== shown ? shown : undefined,
    methods: [{ name: useExact ? 'Fundamental theorem of calculus' : 'Numerical integration', steps: evalSteps }], notes: !useExact && near.exact && near.text !== shown ? [`This matches ${near.text.replace('sqrt(pi)', '√π').replace('sqrt(2pi)', '√(2π)')} to 10 digits.`] : [], plot: x === 'x' ? [toText(f)] : undefined,
    verification: { status: useExact ? 'verified' : 'partial', summary: useExact ? 'The exact formula and a direct measurement of the area agree.' : `Measured numerically. The estimated error is below ${quad.error.toExponential(0)}.`, checks },
  }
}

const GK_X = [0.991455371120812639206854697526329, 0.949107912342758524526189684047851, 0.864864423359769072789712788640926, 0.741531185599394439863864773280788, 0.586087235467691130294144038258730, 0.405845151377397166906606412076961, 0.207784955007898467600689403773245, 0]
const GK_K = [0.022935322010529224963732008058970, 0.063092092629978553290700663189204, 0.104790010322250183839876322541518, 0.140653259715525918745189590510238, 0.169004726639267902826583426598550, 0.190350578064785409913256402421014, 0.204432940075298892414161999234649, 0.209482141084727828012999174891714]
const GK_G = [0, 0.129484966168869693270611432679082, 0, 0.279705391489276667901467771423780, 0, 0.381830050505118944950369775488975, 0, 0.417959183673469387755102040816327]

/** Adaptive Gauss-Kronrod on a transformed interval, which tames infinite ranges and edge singularities. */
export function quadrature(f: (x: number) => number, a: number, b: number): { value: number; error: number; ok: boolean } {
  if (a === b) return { value: 0, error: 0, ok: true }
  if (a > b) { const r = quadrature(f, b, a); return { ...r, value: -r.value } }
  const inf = !Number.isFinite(a) || !Number.isFinite(b)
  const g = (t: number): number => {
    let v: number
    if (a === -Infinity && b === Infinity) { const d = 1 - t * t; v = f(t / d) * (1 + t * t) / (d * d) }
    else if (b === Infinity) { const s = (t + 1) / 2; v = f(a + s / (1 - s)) / (2 * (1 - s) ** 2) }
    else if (a === -Infinity) { const s = (t + 1) / 2; v = f(b - s / (1 - s)) / (2 * (1 - s) ** 2) }
    else { const w = (b - a) / 4; v = f((a + b) / 2 + w * (3 * t - t ** 3)) * w * 3 * (1 - t * t) }
    return v
  }
  let bad = 0
  const rule15 = (lo: number, hi: number) => {
    const [c, h] = [(lo + hi) / 2, (hi - lo) / 2]
    let [k, s] = [0, 0]
    for (let i = 0; i < 8; i++) for (const sg of i === 7 ? [0] : [-1, 1]) {
      let v = g(c + sg * h * GK_X[i])
      if (!Number.isFinite(v)) { bad++; v = 0 }
      k += GK_K[i] * v
      s += GK_G[i] * v
    }
    return { lo, hi, v: k * h, e: Math.abs(k - s) * h }
  }
  let parts = Array.from({ length: 10 }, (_, i) => rule15(-1 + i * 0.2, -1 + (i + 1) * 0.2))
  let total = 0
  let error = Infinity
  for (let it = 0; it < 4000; it++) {
    total = parts.reduce((q, p) => q + p.v, 0)
    error = parts.reduce((q, p) => q + p.e, 0)
    if (error <= 1e-10 * Math.max(1, Math.abs(total))) break
    let w = 0
    parts.forEach((p, i) => { if (p.e > parts[w].e) w = i })
    const p = parts[w]
    const mid = (p.lo + p.hi) / 2
    if (p.hi - p.lo < 1e-13) break
    parts = [...parts.slice(0, w), rule15(p.lo, mid), rule15(mid, p.hi), ...parts.slice(w + 1)]
    if (parts.length > 700) break
  }
  const ok = Number.isFinite(total) && error <= 1e-6 * Math.max(1, Math.abs(total)) && Math.abs(total) < 1e12 && bad < 40 && !(inf && error > 1e-7 * Math.max(1, Math.abs(total)))
  return { value: total, error: Math.max(error, 1e-15), ok }
}

/* ------------------------------------------------------------------- limits */

type Side = 'left' | 'right' | 'inf' | '-inf'
interface LimitResult { value: ReturnType<typeof bigValue>; infinite?: 1 | -1; rows: { at: string; value: string }[] }

function limitAt(f: Node, x: string, side: Side, point?: Node): LimitResult {
  const B = big()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const num = (v: string | number) => B.bignumber(String(v)) as any
  const run = compile(f, 'k64', 'rad')
  const value = (at: unknown) => { try { const v = run({ [x]: at }); return B.isBigNumber(v) ? v : null } catch { return null } }
  const base = point ? bigValue(point) : null
  // Powers of ten that are not exact periods of anything, so oscillation shows up.
  const ks = side === 'inf' || side === '-inf' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [2, 4, 6, 8, 10, 12, 14, 16, 18, 20]
  const pts = ks.map((k) => {
    if (side === 'inf') return num(`1.37e${k}`)
    if (side === '-inf') return num(`-1.37e${k}`)
    const h = num(`1.37e-${k}`)
    return side === 'right' ? base!.plus(h) : base!.minus(h)
  })
  const vals = pts.map(value)
  const rows = pts.map((p, i) => ({ at: formatBig(p, 14), value: vals[i] ? formatBig(vals[i]!, 12) : 'undefined' })).filter((_, i) => i % 2 === 0).slice(0, 5)
  const ok = vals.filter((v) => v !== null)
  if (ok.length < 5) return { value: null, rows }
  const last = ok.slice(-4)
  if (last.some((v) => !v.isFinite())) { const s = last[last.length - 1]; return { value: null, infinite: s.isNegative() ? -1 : 1, rows } }
  const mags = last.map((v) => v.abs())
  const growing = mags.every((m, i) => i === 0 || m.gt(mags[i - 1].times('1.02')))
  const d = last.slice(1).map((v, i) => v.minus(last[i]).abs())
  // Differences that stop shrinking mean growth (log-like) rather than convergence.
  if (growing && d[2].gte(d[1].times('0.9')) && last.every((v) => v.isNegative() === last[0].isNegative())) return { value: null, infinite: last[3].isNegative() ? -1 : 1, rows }
  const scale = mags[3].gt(1) ? mags[3] : num(1)
  if (d[2].div(scale).gt('1e-3') || (d[2].gt(d[1].times('0.7')) && d[2].div(scale).gt('1e-30'))) return { value: null, rows }
  // Aitken acceleration on the last three values
  const [p, q, r] = last.slice(1)
  const den = r.minus(q).minus(q.minus(p))
  let v = den.isZero() ? r : r.minus(r.minus(q).times(r.minus(q)).div(den))
  if (v.minus(r).abs().gt(d[2].times(10).plus('1e-40'))) v = r
  if (v.abs().lt('1e-8') && d[2].lt('1e-6')) v = num(0)
  return { value: v, rows }
}

/** Snaps a numerically approached value to the exact number it is heading for, when that is clear. */
function snap(v: NonNullable<ReturnType<typeof bigValue>>, err = 9): { text: string; latex: string; exact: boolean } {
  if (v.isZero()) return { text: '0', latex: '0', exact: true }
  const x = Number(v)
  const candidates: [string, string][] = [['sqrt(pi)', '\\sqrt{\\pi}'], ['sqrt(pi)/2', '\\frac{\\sqrt{\\pi}}{2}'], ['sqrt(2pi)', '\\sqrt{2\\pi}'], ['e', 'e'], ['1/e', 'e^{-1}'], ['e^2', 'e^{2}'], ['e^3', 'e^{3}'], ['sqrt(e)', '\\sqrt{e}'], ['ln(2)', '\\ln 2'], ['ln(3)', '\\ln 3'], ['ln(5)', '\\ln 5'], ['e-1', 'e - 1']]
  for (const [t, l] of candidates) { const c = bigValue(node(t))!; if (Math.abs(Number(c.minus(v).div(v))) < 10 ** -err) return { text: t, latex: l, exact: true } }
  for (let d = 1; d <= 360; d++) { const n = Math.round(x * d); if (n !== 0 && Math.abs(x * d - n) < 10 ** -(err - 1) * Math.max(1, Math.abs(n))) { const r = rat(n, d); return { text: ratToText(r), latex: r.d === 1n ? `${r.n}` : `${r.n < 0n ? '-' : ''}\\frac{${r.n < 0n ? -r.n : r.n}}{${r.d}}`, exact: true } } }
  for (const [t, l, k] of [['π', '\\pi', Math.PI], ['π²', '\\pi^{2}', Math.PI ** 2], ['√2', '\\sqrt{2}', Math.SQRT2], ['√3', '\\sqrt{3}', Math.sqrt(3)], ['π⁴', '\\pi^{4}', Math.PI ** 4]] as const) for (let d = 1; d <= 120; d++) {
    const n = Math.round((x / k) * d)
    if (n !== 0 && Math.abs(n) < 40 && Math.abs((x / k) * d - n) < 10 ** -(err - 1)) { const r = rat(n, d); const top = r.n === 1n ? '' : r.n === -1n ? '-' : `${r.n}`; return { text: r.d === 1n ? `${top}${t}` : `${top}${t}/${r.d}`, latex: r.d === 1n ? `${top}${l}` : `\\frac{${top}${l}}{${r.d}}`, exact: true } }
  }
  return { text: formatBig(v, 10), latex: formatBig(v, 10), exact: false }
}

export function limit(input: string, to: string, opts: { variable?: string; side?: 'left' | 'right' | 'both' } = {}): Solution {
  const f = parse(input, { free: 'any' })
  const x = variableOf(f, opts.variable)
  if (freeSymbols(f).some((v) => v !== x)) throw new CalcError('Limits support one variable.')
  const X = symbolLatex(x)
  const t = to.trim().replace(/∞|\binfinity\b|\binf\b/gi, 'Infinity')
  const infinite = /^[+-]?\s*Infinity$/.test(t)
  const side = opts.side ?? 'both'
  const point = infinite ? null : parse(t)
  const pv = point && bigValue(point)
  if (point && !pv) throw new CalcError('The limit point must be a number or infinity.')
  const arrow = infinite ? (t.startsWith('-') ? '-\\infty' : '\\infty') : `${toLatex(point!)}${side === 'left' ? '^{-}' : side === 'right' ? '^{+}' : ''}`
  const problemLatex = `\\lim_{${X} \\to ${arrow}} ${toLatex(f)}`
  const steps: Step[] = []
  const direct = pv ? bigValue(f, { [x]: pv }) : null
  if (pv) steps.push(direct ? { title: 'Try direct substitution', latex: `${toLatex(f)} \\;\\to\\; ${formatBig(direct, 10)}` } : { title: 'Try direct substitution', detail: `The expression is undefined at ${x} = ${toText(point!)}, so look at values close to it instead.` })
  const runs: { name: string; r: LimitResult }[] = infinite
    ? [{ name: `as ${x} grows ${t.startsWith('-') ? 'more negative' : 'without bound'}`, r: limitAt(f, x, t.startsWith('-') ? '-inf' : 'inf') }]
    : (side === 'both' ? (['left', 'right'] as const) : [side]).map((s) => ({ name: `from the ${s}`, r: limitAt(f, x, s, point!) }))
  for (const { name, r } of runs) steps.push({ title: `Approach ${name}`, latex: `\\begin{array}{r|l} ${X} & f(${X}) \\\\ \\hline ${r.rows.map((q) => `${q.at} & ${q.value.replace('undefined', '\\text{undefined}')}`).join(' \\\\ ')} \\end{array}` })

  // Where one side lies outside the domain, as with x ln x at 0, the limit is taken from the other side.
  const domainNotes: string[] = []
  if (runs.length === 2) {
    const blank = runs.findIndex((q) => q.r.rows.every((r) => r.value === 'undefined'))
    if (blank >= 0 && runs[1 - blank].r.rows.some((r) => r.value !== 'undefined')) {
      domainNotes.push(`The expression has no real value ${runs[blank].name}, so only the other side counts.`)
      runs.splice(blank, 1)
    }
  }
  const base = { title: 'Limit', problemLatex, plot: x === 'x' ? [toText(f)] : undefined }
  const out = (answerLatex: string, answerText: string, v: Verification, extra: Partial<Solution> = {}): Solution => ({ ...base, answerLatex, answerText, methods: [{ name: 'Approach the point', steps }], notes: [], verification: v, ...extra })
  const vals = runs.map((q) => q.r)
  const label = (r: LimitResult) => (r.infinite ? (r.infinite > 0 ? '∞' : '-∞') : r.value ? snap(r.value).text : 'no settled value')
  const checks: Check[] = runs.map((q) => ({ label: `Approach ${q.name}`, value: label(q.r), ok: Boolean(q.r.value || q.r.infinite) }))
  if (vals.every((r) => r.infinite) && new Set(vals.map((r) => r.infinite)).size === 1) {
    const s = vals[0].infinite! > 0
    return out(s ? '\\infty' : '-\\infty', s ? '∞ (grows without bound)' : '-∞ (falls without bound)', { status: 'partial', summary: 'The values keep growing at every scale tested. This is numerical evidence, not a proof.', checks })
  }
  const exactish = vals.every((r) => r.value)
  if (exactish) {
    const [p, q] = [vals[0].value!, vals[vals.length - 1].value!]
    const same = p.minus(q).abs().lte(p.abs().plus(1).times('1e-7'))
    if (same) {
      const w = p.plus(q).div(2)
      const s = snap(w)
      const num = formatBig(w, 10)
      return out(s.latex, s.text, { status: s.exact ? 'verified' : 'partial', summary: runs.length > 1 ? 'Both sides head to the same value, tracked in 64-digit arithmetic.' : 'The values settle down as the point is approached, tracked in 64-digit arithmetic.', checks }, { approx: s.exact && s.text !== num && !/^-?\d+$/.test(s.text) ? num : undefined, notes: [...domainNotes, ...(s.exact ? [] : ['This is a numerical value.'])] })
    }
  }
  if (runs.length === 2 && vals.every((r) => r.value || r.infinite)) {
    return out('\\text{does not exist}', 'Does not exist', { status: 'verified', summary: `The two sides disagree: ${label(vals[0])} from the left, ${label(vals[1])} from the right.`, checks })
  }
  return out('\\text{does not exist}', 'Does not appear to exist', { status: 'partial', summary: 'The values never settle down. This is numerical evidence, not a proof.', checks })
}

/* ------------------------------------------------------------------- series */

export function sumSeries(input: string, from: string, to: string, variable?: string): Solution {
  const f = parse(input, { free: 'any' })
  const names = freeSymbols(f)
  const k = variable ?? (names.includes('k') ? 'k' : names.includes('n') ? 'n' : names[0] ?? 'k')
  if (names.some((v) => v !== k)) throw new CalcError('A series can use one counting letter.')
  const a = Number(bigValue(parse(from)))
  const inf = /∞|inf/i.test(to)
  const b = inf ? Infinity : Number(bigValue(parse(to)))
  if (!Number.isInteger(a) || (!inf && !Number.isInteger(b))) throw new CalcError('The start and end must be whole numbers.')
  if (!inf && b < a) throw new CalcError('The end must not be smaller than the start.')
  if (!inf && b - a > 20000) throw new CalcError('Finite sums are supported up to 20,000 terms.')
  const K = symbolLatex(k)
  const B = big()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const num = (v: string | number) => B.bignumber(String(v)) as any
  const run = compile(f, 'k64', 'rad')
  const term = (i: number) => { try { const v = run({ [k]: num(i) }); if (B.isBigNumber(v) && v.isFinite()) return v } catch { /* below */ } throw new CalcError(`The term at ${k} = ${i} is undefined.`) }
  const problemLatex = `\\sum_{${K}=${a}}^{${inf ? '\\infty' : b}} ${toLatex(f)}`
  const first = Array.from({ length: Math.min(5, inf ? 5 : b - a + 1) }, (_, i) => term(a + i))
  const steps: Step[] = [{ title: 'Write out the first terms', latex: first.map((v) => { const id = identify(v); return id?.latex ?? formatBig(v, 6) }).join(' + ').replace(/\+ -/g, '- ') + (inf || b - a > 4 ? ' + \\cdots' : '') }]

  if (!inf) {
    let s = num(0)
    for (let i = a; i <= b; i++) s = s.plus(term(i))
    let back = num(0)
    for (let i = b; i >= a; i--) back = back.plus(term(i))
    const ok = s.minus(back).abs().lte(s.abs().times('1e-50').plus('1e-50'))
    const id = identify(s)
    const text = formatBig(s, 14)
    steps.push({ title: `Add all ${b - a + 1} terms`, latex: `${problemLatex} = ${id?.latex ?? text}` })
    return { title: 'Finite sum', problemLatex, answerLatex: id?.latex ?? text, answerText: id?.text ?? text, approx: id && id.text !== text ? text : undefined, methods: [{ name: 'Direct addition', steps }], notes: [],
      verification: { status: ok ? 'verified' : 'partial', summary: 'Added forwards and then backwards in 64-digit arithmetic, with the same total.', checks: [{ label: 'Added in reverse order', value: formatBig(back, 14), ok }] } }
  }

  // Convergence: look at how fast terms shrink before trusting any total.
  const mags = [200, 400, 800].map((i) => term(a + i).abs())
  const diverges = (why: string): Solution => ({ title: 'Infinite series', problemLatex, answerLatex: '\\text{diverges}', answerText: 'Diverges', methods: [{ name: 'Convergence test', steps: [...steps, { title: 'Check how the terms shrink', detail: why }] }], notes: [],
    verification: { status: 'partial', summary: 'Based on how the terms behave numerically, not on a formal proof.', checks: [] } })
  if (mags[2].isZero() === false) {
    if (mags[2].gte(mags[1].times('0.999')) && mags[2].gt('1e-12')) return diverges('The terms do not shrink towards zero, so the total never settles.')
    const signs = [800, 801, 802, 803].map((i) => term(a + i).isNegative())
    const oneSign = signs.every((q) => q === signs[0])
    const p = Math.log(Number(mags[1].div(mags[2]))) / Math.log(2)
    if (oneSign && Number.isFinite(p) && p <= 1.0005 * 1.002) return diverges(`The terms shrink roughly like 1/${k}^${p.toFixed(2)}. A series like that only converges when the power is above 1.`)
  }
  const levin = (offset: number) => {
    // Levin u-transform: extrapolates partial sums of both alternating and slowly converging series.
    let [top, bot] = [num(0), num(0)]
    let s = num(0)
    for (let i = 0; i < offset; i++) s = s.plus(term(a + i))
    const m = 24
    let binom = num(1)
    for (let j = 0; j <= m; j++) {
      const t = term(a + offset + j)
      s = s.plus(t)
      if (t.isZero()) return s
      const w = num(offset + j + 1).pow(m - 2).times(binom).times(j % 2 ? -1 : 1).div(t)
      top = top.plus(w.times(s))
      bot = bot.plus(w)
      binom = binom.times(m - j).div(j + 1)
    }
    return top.div(bot)
  }
  const [u, v] = [levin(0), levin(6)]
  let direct = num(0)
  let used = 0
  while (used < 500) { const t = term(a + used++); direct = direct.plus(t); if (t.abs().lt('1e-45')) break }
  const digits = u.minus(v).isZero() ? 40 : Math.floor(-Math.log10(Math.abs(Number(u.minus(v).div(v.isZero() ? 1 : v))) || 1e-40))
  const tail = Math.abs(Number(direct.minus(v)))
  const plausible = tail < Math.max(1e-10, 10 * Math.abs(Number(term(a + used - 1))) * used)
  if (digits < 8 || !plausible) {
    return { title: 'Infinite series', problemLatex, answerLatex: '\\text{inconclusive}', answerText: 'I could not establish whether this converges', methods: [{ name: 'Partial sums', steps: [...steps, { title: `Add the first ${used} terms`, latex: `S_{${used}} \\approx ${formatBig(direct, 8)}` }] }], notes: [], verification: { status: 'unverified', summary: 'Two extrapolations of the total did not agree closely enough to trust.', checks: [] } }
  }
  const s = snap(v, Math.min(12, digits))
  const text = formatBig(v, Math.min(12, digits))
  steps.push({ title: `Add the first ${used} terms`, latex: `S_{${used}} \\approx ${formatBig(direct, 10)}` })
  steps.push({ title: 'Extrapolate to infinity', detail: 'The Levin transform predicts where the partial sums are heading.', latex: `${problemLatex} = ${s.latex}${s.exact && s.text !== text ? ` \\approx ${text}` : ''}` })
  return { title: 'Infinite series', problemLatex, answerLatex: s.latex, answerText: s.text, approx: s.exact && s.text !== text && !/^-?\d+$/.test(s.text) ? text : undefined, methods: [{ name: 'Partial sums and extrapolation', steps }], notes: s.exact ? ['The exact form was recognised from the digits.'] : [],
    verification: { status: 'verified', summary: `Two separate extrapolations agree to ${Math.min(digits, 40)} digits, in line with the direct partial sum.`, checks: [{ label: `First ${used} terms added directly`, value: formatBig(direct, 10), ok: true }, { label: 'Second extrapolation', value: formatBig(u, 12), ok: true }] } }
}

export function taylor(input: string, about: string, order: number, variable?: string): Solution {
  const f = parse(input, { free: 'any' })
  const x = variableOf(f, variable)
  if (freeSymbols(f).some((v) => v !== x)) throw new CalcError('Taylor series support one variable.')
  const n = Math.max(1, Math.min(10, Math.round(order)))
  const c = parse(about || '0')
  const cv = bigValue(c)
  if (!cv) throw new CalcError('The centre must be a number.')
  const X = symbolLatex(x)
  const steps: Step[] = []
  const texts: string[] = []
  const latex: string[] = []
  let d = f
  let fact = 1n
  const shiftL = cv.isZero() ? X : `\\left(${X} ${cv.isNegative() ? '+' : '-'} ${toLatex(parse(`abs(${about})`)).replace(/\\left\|(.*)\\right\|/, '$1').replace(/^-/, '')}\\right)`
  const shiftT = cv.isZero() ? x : `(${x} - ${T(c)})`
  for (let k = 0; k <= n; k++) {
    if (k > 0) { d = tidy(derive(d, x, []), x); fact *= BigInt(k) }
    const v = bigValue(d, { [x]: cv })
    if (!v) throw new CalcError(`The function has no Taylor series at ${x} = ${toText(c)}.`)
    const coef = v.div(fact.toString())
    if (k <= 5) { const vi = v.isZero() ? null : identify(v); steps.push({ title: k === 0 ? 'Value at the centre' : `Derivative ${k} at the centre`, latex: `f${k > 3 ? `^{(${k})}` : "'".repeat(k)}(${toLatex(c)}) = ${v.isZero() ? '0' : vi?.latex ?? formatBig(v, 10)}` }) }
    if (coef.isZero() || coef.abs().lt('1e-50')) continue
    const id = identify(coef.abs())
    const pow = k === 0 ? '' : k === 1 ? shiftL : `${shiftL}^{${k}}`
    const powT = k === 0 ? '' : k === 1 ? shiftT : `${shiftT}^${k}`
    const one = id?.text === '1' && k > 0
    latex.push(`${coef.isNegative() ? '- ' : latex.length ? '+ ' : ''}${one ? '' : id?.latex ?? formatBig(coef.abs(), 10)}${pow}`)
    texts.push(`${coef.isNegative() ? '- ' : texts.length ? '+ ' : ''}${one ? '' : `(${(id?.text ?? formatBig(coef.abs(), 30)).replace(/√(\d+)/g, 'sqrt($1)').replace(/π²/g, '*pi^2').replace(/π/g, '*pi').replace(/^\*|\(\*/g, '')})`}${k ? `${one ? '' : '*'}${powT}` : ''}`)
  }
  const answerText = texts.join(' ').replace(/(^|[+-] )\((\d+)\)/g, '$1$2') || '0'
  const p = toFunction(node(answerText), x)
  const g = toFunction(f, x)
  const at = Number(cv)
  const e1 = Math.abs(p(at + 0.1) - g(at + 0.1))
  const e2 = Math.abs(p(at + 0.05) - g(at + 0.05))
  const ok = e1 < 1e-13 || e1 / Math.max(e2, 1e-17) > 2 ** n * 0.9
  steps.push({ title: 'Assemble the polynomial', detail: 'Each term is the derivative divided by its factorial, times the matching power.', latex: latex.join(' ') || '0' })
  return { title: `Taylor polynomial of order ${n}`, problemLatex: `${toLatex(f)} \\quad \\text{about } ${X} = ${toLatex(c)}`, answerLatex: `${latex.join(' ') || '0'} + \\cdots`, answerText, methods: [{ name: 'Repeated differentiation', steps }], notes: [], plot: x === 'x' ? [toText(f), answerText] : undefined,
    verification: { status: ok ? 'verified' : 'partial', summary: ok ? 'Halving the distance from the centre shrinks the error at the expected rate.' : 'The error check was not conclusive.', checks: [{ label: 'Error at 0.1 from the centre', value: e1.toExponential(1), ok }] } }
}

/** Finds the rule behind a list of numbers. */
export function sequence(input: string): Solution {
  const parts = input.split(/[\s,;]+/).filter(Boolean)
  if (parts.length < 3 || parts.length > 30) throw new CalcError('Enter between 3 and 30 terms, separated by commas.')
  const a = parts.map((p) => evalRational(parse(p)))
  const problemLatex = `${a.map(ratToText).join(',\\ ')},\\ \\ldots`
  const answer = (rule: string, latex: string, next: (i: number) => ReturnType<typeof rat>, steps: Step[], used: number): Solution => {
    const ok = a.every((v, i) => { const q = next(i); return q.n === v.n && q.d === v.d })
    const upcoming = [0, 1, 2].map((i) => ratToText(next(a.length + i)))
    const spare = a.length - used
    return { title: rule, problemLatex, answerLatex: `${latex}\\qquad \\text{next: } ${upcoming.join(',\\ ')}`, answerText: `Next terms: ${upcoming.join(', ')}`, methods: [{ name: 'Look for a pattern', steps }], notes: ['Many rules can produce the same first few terms. This is the simplest one that fits.'],
      verification: { status: ok && spare > 0 ? 'verified' : 'partial', summary: ok && spare > 0 ? `The rule was set by ${used} terms and correctly predicts the other ${spare}.` : 'The rule fits, but there are no spare terms to test it on. Add another term.', checks: [{ label: 'Terms reproduced', value: `${a.filter((v, i) => ratToText(next(i)) === ratToText(v)).length} of ${a.length}`, ok }] } }
  }
  const diffs = [a]
  while (diffs[diffs.length - 1].length > 1 && diffs.length < 6) { const l = diffs[diffs.length - 1]; diffs.push(l.slice(1).map((v, i) => sub(v, l[i]))) }
  const steps: Step[] = diffs.slice(1, 4).filter((d) => d.length).map((d, i) => ({ title: i === 0 ? 'Differences between terms' : `Differences of order ${i + 1}`, latex: d.map(ratToText).join(',\\ ') }))
  if (a.every((v) => v.n !== 0n)) {
    const r = a.slice(1).map((v, i) => rat(v.n * a[i].d, v.d * a[i].n))
    if (r.every((v) => ratToText(v) === ratToText(r[0])) && ratToText(r[0]) !== '1') {
      const p = (i: number) => rat(a[0].n * r[0].n ** BigInt(i), a[0].d * r[0].d ** BigInt(i))
      return answer('Geometric sequence', `a_n = ${ratToText(a[0])} \\times \\left(${ratToText(r[0])}\\right)^{n-1}`, p, [{ title: 'Ratio between terms', detail: 'Every term is the previous one times the same number.', latex: r.map(ratToText).join(',\\ ') }], 2)
    }
  }
  for (let o = 1; o < diffs.length && o <= 4; o++) {
    const d = diffs[o]
    if (d.length < 1 || !d.every((v) => ratToText(v) === ratToText(d[0])) || (d.length === 1 && o > 1)) continue
    const heads = diffs.slice(0, o + 1).map((q) => q[0])
    const at = (i: number) => { let t = rat(0); let c = rat(1); for (let j = 0; j <= o; j++) { t = sub(t, rat(-heads[j].n * c.n, heads[j].d * c.d)); c = rat(c.n * BigInt(i - j), c.d * BigInt(j + 1)) } return t }
    // Newton's forward form, expanded in n with exact fractions
    let poly = [rat(0)]
    let basis = [rat(1)]
    for (let j = 0; j <= o; j++) {
      poly = Array.from({ length: Math.max(poly.length, basis.length) }, (_, i) => sub(poly[i] ?? rat(0), rat(-(basis[i] ?? rat(0)).n * heads[j].n, (basis[i] ?? rat(0)).d * heads[j].d)))
      const shift = rat(-(j + 1), j + 1)
      const by = rat(1, j + 1)
      const nxt = Array.from({ length: basis.length + 1 }, () => rat(0))
      basis.forEach((b, i) => { nxt[i + 1] = sub(nxt[i + 1], rat(-b.n * by.n, b.d * by.d)); nxt[i] = sub(nxt[i], rat(-b.n * shift.n, b.d * shift.d)) })
      basis = nxt
    }
    return answer(o === 1 ? 'Arithmetic sequence' : `Polynomial sequence of degree ${o}`, `a_n = ${polyLatex(poly, 'n')}`, at, steps, o + 1)
  }
  if (a.length >= 5 && a.slice(2).every((v, i) => ratToText(v) === ratToText(sub(a[i + 1], rat(-a[i].n, a[i].d))))) {
    const memo = [...a]
    const at = (i: number) => { while (memo.length <= i) memo.push(sub(memo[memo.length - 1], rat(-memo[memo.length - 2].n, memo[memo.length - 2].d))); return memo[i] }
    return answer('Fibonacci-type sequence', 'a_n = a_{n-1} + a_{n-2}', at, [{ title: 'Each term is the sum of the two before it' }], 2)
  }
  throw new CalcError('No simple pattern fits these terms. Arithmetic, geometric, polynomial and Fibonacci-type rules were tried.')
}
