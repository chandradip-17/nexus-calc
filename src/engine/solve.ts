/** Equations and systems: exact where possible, numeric where not, substituted back every time. */
import { CalcError, bigValue, big, compile, formatBig, freeSymbols, identify, parse, symbolLatex, toFunction, toLatex, toText, unwrap } from './core.ts'
import type { Check, Node, Verification } from './core.ts'
import { degree, isZeroPoly, numericRoots, pDivmod, pEval, pGcd, pMul, pSub, polyLatex, quadraticRoots, rationalRoots, surdString, surdValue, toIntegers, toRationalFunction, trim } from './poly.ts'
import type { Poly } from './poly.ts'
import { add, div, evalRational, isZero, mul, neg, rat, ratToLatex, ratToText, sub, toNumber } from './rational.ts'
import type { Rat } from './rational.ts'
import type { Method, Solution, Step } from './types.ts'

const short = (x: number, d = 10) => String(Number(x.toPrecision(d)))
const cx = (re: number, im: number) => (Math.abs(im) < 1e-12 ? short(re) : `${Math.abs(re) < 1e-12 ? '' : `${short(re)} `}${im < 0 ? '-' : re === 0 || Math.abs(re) < 1e-12 ? '' : '+'}${Math.abs(re) < 1e-12 ? '' : ' '}${Math.abs(Math.abs(im) - 1) < 1e-12 ? '' : short(Math.abs(im))}i`)
const pickVariable = (names: string[], wanted?: string): string => {
  if (wanted) return wanted
  for (const v of ['x', 'y', 'z', 't', 'n']) if (names.includes(v)) return v
  return names[0]
}

export function splitEquation(input: string): [string, string] {
  const parts = input.split('=')
  if (parts.length > 2) throw new CalcError('Use a single equals sign per equation.')
  if (parts.length === 1) return [parts[0], '0']
  if (!parts[0].trim() || !parts[1].trim()) throw new CalcError('Both sides of the equation need a value.')
  return [parts[0], parts[1]]
}

interface Root { latex: string; text: string; re: number; im: number; approx?: string }

export function solveEquation(input: string, wanted?: string, vars: Record<string, string> = {}): Solution {
  const [l, r] = splitEquation(input)
  const lhs = parse(l, { free: 'any', vars })
  const rhs = parse(r, { free: 'any', vars })
  const names = [...new Set([...freeSymbols(lhs), ...freeSymbols(rhs)])]
  if (!names.length) {
    const a = bigValue(lhs)
    const b = bigValue(rhs)
    const same = a !== null && b !== null && a.minus(b).abs().lt('1e-40')
    return {
      title: 'Check a statement', problemLatex: `${toLatex(lhs)} = ${toLatex(rhs)}`,
      answerLatex: same ? '\\text{True}' : '\\text{False}', answerText: same ? 'True' : 'False',
      methods: [{ name: 'Evaluate both sides', steps: [
        { title: 'Left side', latex: `${toLatex(lhs)} = ${a ? formatBig(a) : '\\text{undefined}'}` },
        { title: 'Right side', latex: `${toLatex(rhs)} = ${b ? formatBig(b) : '\\text{undefined}'}` }] }],
      verification: { status: 'verified', summary: 'Both sides were evaluated in 64-digit arithmetic and compared.', checks: [] }, notes: [],
    }
  }
  const x = pickVariable(names, wanted)
  if (names.length > 1) {
    if (names.filter((n) => n !== x).length) return solveLiteral(lhs, rhs, x, names)
  }
  const X = symbolLatex(x)
  const problemLatex = `${toLatex(lhs)} = ${toLatex(rhs)}`
  const L = toRationalFunction(lhs, x)
  const R = toRationalFunction(rhs, x)
  const plot = x === 'x' ? [toText(lhs), toText(rhs)] : undefined

  if (L && R) {
    const p = trim(pSub(pMul(L.p, R.q), pMul(R.p, L.q)))
    const den = pMul(L.q, R.q)
    return solvePolynomial(p, den, { x, X, problemLatex, lhs, rhs, L, R, plot })
  }
  return solveTranscendental(lhs, rhs, x, problemLatex, plot)
}

interface Ctx { x: string; X: string; problemLatex: string; lhs: Node; rhs: Node; L: { p: Poly; q: Poly }; R: { p: Poly; q: Poly }; plot?: string[] }

function solvePolynomial(p0: Poly, den: Poly, c: Ctx): Solution {
  const { x, X } = c
  const setup: Step[] = []
  const hasDen = degree(den) > 0
  if (hasDen) {
    setup.push({ title: 'Clear the fractions', detail: `Multiply both sides by the denominators. ${x} may not make any of them zero.`, latex: `${polyLatex(p0, X)} = 0` })
  } else if (degree(p0) > 1 && !(degree(c.R.p) === 0 && isZero(trim(c.R.p)[0]))) {
    setup.push({ title: 'Move everything to one side', latex: `${polyLatex(p0, X)} = 0` })
  }
  const done = (roots: Root[], methods: Method[], notes: string[] = []): Solution => {
    const kept: Root[] = []
    for (const r of roots) {
      const bad = hasDen && Math.abs(r.im) < 1e-12 && isZeroAt(den, r)
      if (bad) notes.push(`${x} = ${r.text} was rejected because it makes a denominator zero.`)
      else kept.push(r)
    }
    return finish(kept, methods, notes, c)
  }

  if (isZeroPoly(p0)) return special('All real numbers', '\\text{every value of } ' + X, [...setup, { title: 'Both sides are identical', detail: 'The equation is true whatever the value is.', latex: '0 = 0' }], c)
  if (degree(p0) === 0) return special('No solution', '\\text{no solution}', [...setup, { title: 'The variable cancels', detail: 'What is left can never be true.', latex: `${ratToLatex(p0[0])} \\neq 0` }], c)

  if (degree(p0) === 1) {
    const steps = [...setup]
    if (!hasDen) {
      const [b, a] = [c.L.p[0] ?? rat(0), c.L.p[1] ?? rat(0)]
      const [d, e] = [c.R.p[0] ?? rat(0), c.R.p[1] ?? rat(0)]
      const A = sub(a, e)
      const B = sub(d, b)
      if (!isZero(e)) steps.push({ title: `Collect the ${x} terms on the left`, detail: `Subtract ${polyLatex([rat(0), e], x, true)} from both sides.`, latex: `${polyLatex([b, A], X)} = ${ratToLatex(d)}` })
      if (!isZero(b)) steps.push({ title: 'Move the constant to the right', detail: `${b.n < 0n ? `Add ${ratToText(neg(b))} to` : `Subtract ${ratToText(b)} from`} both sides.`, latex: `${polyLatex([rat(0), A], X)} = ${ratToLatex(B)}` })
      if (!(A.n === 1n && A.d === 1n)) steps.push({ title: `Divide both sides by ${ratToText(A)}`, latex: `${X} = ${ratToLatex(div(B, A))}` })
      if (steps.length === setup.length) steps.push({ title: 'Read off the answer', latex: `${X} = ${ratToLatex(div(B, A))}` })
    } else steps.push({ title: 'Solve the linear equation', latex: `${X} = ${ratToLatex(div(neg(p0[0]), p0[1]))}` })
    return done([rationalRoot(div(neg(p0[0]), p0[1]))], [{ name: 'Balance both sides', steps }])
  }

  if (degree(p0) === 2) {
    const q = quadraticRoots(p0)
    const intPoly = toIntegers(p0).ints.map((n) => rat(n))
    const roots: Root[] = q.roots.map(fromSurd)
    const tidy: Step[] = polyLatex(intPoly) !== polyLatex(p0) ? [{ title: 'Use whole-number coefficients', latex: `${polyLatex(intPoly, X)} = 0` }] : []
    const answers = roots.map((r) => `${X} = ${r.latex}`).join(',\\quad ')
    const methods: Method[] = []
    const formula: Method = { name: 'Quadratic formula', steps: [...setup, ...tidy,
      { title: 'Read off the coefficients', latex: `a = ${q.a},\\quad b = ${q.b},\\quad c = ${q.c}` },
      { title: 'Work out the discriminant', detail: q.disc > 0n ? 'It is positive, so there are two real solutions.' : q.disc === 0n ? 'It is zero, so there is one repeated solution.' : 'It is negative, so the solutions are complex numbers.', latex: `b^{2} - 4ac = ${q.b < 0n ? `(${q.b})` : q.b}^{2} - 4(${q.a})(${q.c}) = ${q.disc}` },
      { title: 'Apply the formula', latex: `${X} = \\frac{-b \\pm \\sqrt{b^{2}-4ac}}{2a} = \\frac{${-q.b} \\pm \\sqrt{${q.disc}}}{${2n * q.a}}` },
      { title: 'Simplify', latex: answers }] }
    const rational = q.roots.every((s) => isZero(s.q))
    if (rational) {
      const rs = q.roots.length === 1 ? [q.roots[0].p, q.roots[0].p] : q.roots.map((s) => s.p)
      const f = rs.map((v) => polyLatex([rat(-v.n), rat(v.d)], X))
      const lead = q.a / rs.reduce((acc, v) => acc * v.d, 1n)
      methods.push({ name: 'Factoring', steps: [...setup, ...tidy,
        { title: 'Factor the quadratic', detail: q.a === 1n ? `Find two numbers that multiply to ${q.c} and add to ${q.b}: ${rs.map((v) => ratToText(neg(v))).join(' and ')}.` : undefined, latex: `${lead === 1n ? '' : lead === -1n ? '-' : lead}${rs.length === 2 && f[0] === f[1] ? `\\left(${f[0]}\\right)^{2}` : f.map((t) => `\\left(${t}\\right)`).join('')} = 0` },
        { title: 'Set each factor to zero', detail: 'A product is zero only when one of its factors is.', latex: answers }] })
    }
    methods.push(formula)
    const h = rat(q.b, 2n * q.a)
    const k = rat(q.disc, 4n * q.a * q.a)
    methods.push({ name: 'Completing the square', steps: [...setup, ...tidy,
      ...(q.a === 1n ? [] : [{ title: `Divide by ${q.a}`, latex: `${polyLatex(intPoly.map((v) => div(v, rat(q.a))), X)} = 0` }]),
      { title: 'Write the left side as a square', latex: `\\left(${polyLatex([h, rat(1)], X)}\\right)^{2} = ${ratToLatex(k)}` },
      { title: 'Take the square root of both sides', latex: `${polyLatex([h, rat(1)], X)} = \\pm\\sqrt{${ratToLatex(k)}}` },
      { title: 'Solve for the variable', latex: answers }] })
    return done(roots, methods)
  }

  // Degree three and above
  const { roots: rr, rest } = rationalRoots(p0)
  const steps = [...setup]
  const roots: Root[] = []
  const notes: string[] = []
  for (const { r, m } of rr) {
    roots.push(rationalRoot(r))
    if (m > 1) notes.push(`${x} = ${ratToText(r)} is a repeated root (it appears ${m} times).`)
  }
  if (rr.length) {
    steps.push({ title: 'Look for simple roots', detail: 'Any fraction that solves it has a numerator dividing the constant term and a denominator dividing the leading coefficient.', latex: rr.map(({ r }) => `${X} = ${ratToLatex(r)}`).join(',\\quad ') })
    const factors = rr.map(({ r, m }) => `${isZero(r) ? X : `\\left(${polyLatex([neg(r), rat(1)], X)}\\right)`}${m > 1 ? `^{${m}}` : ''}`).join('')
    steps.push({ title: 'Divide those factors out', latex: `${factors}${degree(rest) > 0 ? `\\left(${polyLatex(rest, X)}\\right)` : ''} = 0` })
  }
  if (degree(rest) === 2) {
    const q = quadraticRoots(rest)
    roots.push(...q.roots.map(fromSurd))
    steps.push({ title: 'Solve the remaining quadratic', detail: `Its discriminant is ${q.disc}.`, latex: q.roots.map((s) => `${X} = ${surdString(s, true)}`).join(',\\quad ') })
  } else if (degree(rest) > 2) {
    const nr = numericRoots(rest)
    roots.push(...nr.map((z) => ({ latex: cx(z.re, z.im), text: cx(z.re, z.im), re: z.re, im: z.im })))
    steps.push({ title: 'Find the remaining roots numerically', detail: 'No simple exact form exists, so these come from Aberth’s simultaneous root-finding method.', latex: nr.map((z) => `${X} \\approx ${cx(z.re, z.im)}`).join(',\\quad ') })
    notes.push('Some roots are decimal approximations.')
  }
  return done(roots, [{ name: rr.length ? 'Factor and reduce' : 'Numerical roots', steps }], notes)
}

const isZeroAt = (den: Poly, r: Root) => {
  const v = den.map(toNumber).reduceRight((a, k) => a * r.re + k, 0)
  const size = den.map(toNumber).reduceRight((a, k) => a * Math.abs(r.re) + Math.abs(k), 0)
  return Math.abs(v) < 1e-9 * size
}
const rationalRoot = (r: Rat): Root => ({ latex: ratToLatex(r), text: ratToText(r), re: toNumber(r), im: 0, approx: r.d === 1n ? undefined : short(toNumber(r)) })
const fromSurd = (s: Parameters<typeof surdValue>[0]): Root => {
  const v = surdValue(s)
  const text = surdString(s, false)
  const approx = cx(v.re, v.im)
  return { latex: surdString(s, true), text, ...v, approx: approx.replace(/ /g, '') === text.replace(/ /g, '') ? undefined : approx }
}

/** Puts every root back into the original equation, not into the simplified one. */
export function substitute(lhs: Node, rhs: Node, x: string, roots: Root[]): Verification {
  const checks: Check[] = roots.map((r) => {
    let ok = false
    let value = 'Could not be evaluated'
    try {
      const B = big()
      const z = Math.abs(r.im) > 1e-13 ? B.complex(r.re, r.im) : r.re
      const scope = { [x]: z }
      const a = B.complex(compile(lhs, 'f64', 'rad')(scope) as never)
      const b = B.complex(compile(rhs, 'f64', 'rad')(scope) as never)
      const gap = Math.hypot(a.re - b.re, a.im - b.im)
      const scale = Math.max(1, Math.hypot(a.re, a.im), Math.hypot(b.re, b.im), Math.abs(r.re) ** 2)
      ok = gap <= 1e-7 * scale
      value = ok ? `Both sides equal ${cx(Number(a.re.toPrecision(10)), Math.abs(a.im) < 1e-9 * scale ? 0 : a.im)}` : `Sides differ by ${gap.toPrecision(3)}`
    } catch { /* keeps the default message */ }
    return { label: `Substitute ${x} = ${r.text}`, value, ok }
  })
  const all = checks.length > 0 && checks.every((k) => k.ok)
  return {
    status: all ? 'verified' : checks.some((k) => k.ok) ? 'partial' : 'unverified',
    summary: all ? 'Every solution was put back into the original equation, and both sides matched.' : checks.length ? 'Not every solution could be confirmed by substitution.' : 'There was nothing to substitute.',
    checks,
  }
}

function finish(roots: Root[], methods: Method[], notes: string[], c: { x: string; X: string; problemLatex: string; lhs: Node; rhs: Node; plot?: string[] }): Solution {
  if (!roots.length) return special('No solution', '\\text{no solution}', methods[0].steps, c, notes)
  const approx = roots.some((r) => r.approx) ? roots.map((r) => `${c.x} ≈ ${r.approx ?? r.text}`).join(', ') : undefined
  return {
    title: `Solve for ${c.x}`, problemLatex: c.problemLatex,
    answerLatex: roots.map((r) => `${c.X} = ${r.latex}`).join(',\\quad '),
    answerText: roots.map((r) => `${c.x} = ${r.text}`).join(', '),
    approx, methods, notes, plot: c.plot,
    verification: substitute(c.lhs, c.rhs, c.x, roots),
  }
}

function special(text: string, latex: string, steps: Step[], c: { x: string; problemLatex: string; lhs: Node; rhs: Node; plot?: string[] }, notes: string[] = []): Solution {
  const f = toFunction(c.lhs, c.x)
  const g = toFunction(c.rhs, c.x)
  const xs = [-3.7, -1.3, 0.41, 1.9, 5.3, 11.7].filter((v) => Number.isFinite(f(v)) && Number.isFinite(g(v)))
  const equal = xs.filter((v) => Math.abs(f(v) - g(v)) < 1e-9 * Math.max(1, Math.abs(f(v)))).length
  const ok = text.startsWith('All') ? equal === xs.length : equal === 0
  return {
    title: `Solve for ${c.x}`, problemLatex: c.problemLatex, answerLatex: latex, answerText: text, methods: [{ name: 'Simplify both sides', steps }], notes, plot: c.plot,
    verification: { status: ok ? 'verified' : 'partial', summary: ok ? `Both sides were compared at ${xs.length} test values, which agrees with this conclusion.` : 'Test values were not conclusive.', checks: [{ label: 'Test values where both sides match', value: `${equal} of ${xs.length}`, ok }] },
  }
}

/* ------------------------------------------------- equations beyond polynomials */

const contains = (n: Node, x: string) => freeSymbols(n).includes(x)
const node = (s: string) => parse(s, { free: 'any' })
const wrapT = (n: Node) => `(${toText(n)})`

/** Undoes one operation at a time when the variable appears once. Returns null if it gets stuck. */
function isolate(lhs: Node, rhs: Node, x: string): { value: Node; steps: Step[]; trig?: Node } | null {
  let count = 0
  for (const s of [lhs, rhs]) s.traverse((n: Node, path: string) => { if (n.type === 'SymbolNode' && path !== 'fn' && n.name === x) count++ })
  if (count !== 1) return null
  let [side, other] = contains(lhs, x) ? [unwrap(lhs), rhs] : [unwrap(rhs), lhs]
  const steps: Step[] = []
  const go = (title: string, inner: Node, next: string) => {
    side = unwrap(inner)
    other = simplifyNumeric(node(next))
    steps.push({ title, latex: `${toLatex(side)} = ${toLatex(other)}` })
  }
  for (let guard = 0; guard < 30 && side.type !== 'SymbolNode'; guard++) {
    const o = wrapT(other)
    if (side.type === 'OperatorNode') {
      const [a, b] = side.args
      if (side.fn === 'unaryMinus') { go('Multiply both sides by -1', a, `-${o}`); continue }
      const left = contains(a, x)
      const k = left ? b : a
      const kt = toText(k)
      if (side.op === '+') go(`Subtract ${kt} from both sides`, left ? a : b, `${o}-${wrapT(k)}`)
      else if (side.op === '-') left ? go(`Add ${kt} to both sides`, a, `${o}+${wrapT(k)}`) : go(`Rearrange around ${kt}`, b, `${wrapT(k)}-${o}`)
      else if (side.op === '*') go(`Divide both sides by ${kt}`, left ? a : b, `${o}/${wrapT(k)}`)
      else if (side.op === '/') left ? go(`Multiply both sides by ${kt}`, a, `${o}*${wrapT(k)}`) : go('Take reciprocals', b, `${wrapT(k)}/${o}`)
      else if (side.op === '^' && !left) go(kt === 'e' ? 'Take the natural logarithm of both sides' : `Take logarithms of both sides`, b, kt === 'e' ? `ln(${o})` : `ln(${o})/ln(${kt})`)
      else return null
    } else if (side.type === 'FunctionNode') {
      const f = side.fn.name
      const a = side.args[0]
      if (f === 'sqrt') go('Square both sides', a, `${o}^2`)
      else if (f === 'cbrt') go('Cube both sides', a, `${o}^3`)
      else if (f === 'log' && side.args.length === 1) go('Raise e to both sides', a, `e^${o}`)
      else if (f === 'log10') go('Raise 10 to both sides', a, `10^${o}`)
      else if (f === 'exp') go('Take the natural logarithm of both sides', a, `ln(${o})`)
      else if (/^(sin|cos|tan)$/.test(f)) return { value: other, steps, trig: side }
      else return null
    } else return null
  }
  return side.type === 'SymbolNode' ? { value: other, steps } : null
}

/** Collapses purely rational sub-results so steps read 2x = 6, not 2x = 8 - 2. */
function simplifyNumeric(n: Node): Node {
  try { return node(`(${ratToText(evalRational(n))})`) } catch { return n }
}

function solveTranscendental(lhs: Node, rhs: Node, x: string, problemLatex: string, plot?: string[]): Solution {
  const X = symbolLatex(x)
  const ctx = { x, X, problemLatex, lhs, rhs, plot }
  const iso = isolate(lhs, rhs, x)
  if (iso?.trig) {
    const s = solveTrig(iso.trig, iso.value, iso.steps, ctx)
    if (s) return s
  } else if (iso) {
    const v = bigValue(iso.value)
    if (v) {
      const id = identify(v)
      const num = formatBig(v, 12)
      const text = id?.text ?? toText(iso.value)
      const root: Root = { latex: id?.latex ?? toLatex(iso.value), text, re: Number(v), im: 0, approx: num === text ? undefined : num }
      const steps = [...iso.steps]
      if (root.approx) steps.push({ title: 'Evaluate', latex: `${X} = ${root.latex} \\approx ${num}` })
      const s = finish([root], [{ name: 'Undo each operation', steps }], [], ctx)
      if (s.verification.status === 'verified') return s
      // A root introduced by squaring fails substitution: the equation has no solution.
      if (iso.steps.some((k) => k.title.startsWith('Square'))) {
        return special('No solution', '\\text{no solution}', [...steps, { title: 'Check the candidate', detail: `${x} = ${text} does not satisfy the original equation. Squaring introduced it, so it is rejected.` }], ctx)
      }
    }
  }

  const f0 = toFunction(lhs, x)
  const g0 = toFunction(rhs, x)
  let reach = 100
  let found = scanRoots((v) => f0(v) - g0(v), -reach, reach)
  if (!found.length) { reach = 10000; found = scanRoots((v) => f0(v) - g0(v), -reach, reach, 40000) }
  const B = big()
  const diff = new B.OperatorNode('-', 'subtract', [lhs, rhs]) as Node
  const nearest = [...found].sort((a, b) => Math.abs(a) - Math.abs(b)).slice(0, 8)
  const roots: Root[] = nearest.map((r) => {
    const fine = refine(diff, x, r)
    const id = fine && identify(fine)
    const num = fine ? formatBig(fine, 12) : short(r)
    return { latex: id?.latex ?? num, text: id?.text ?? num, re: fine ? Number(fine) : r, im: 0, approx: id && id.text !== num ? num : undefined }
  })
  const shown = roots.sort((a, b) => a.re - b.re)
  const steps: Step[] = [
    { title: 'Rewrite as a search for zeros', latex: `f(${X}) = ${toLatex(diff)} = 0` },
    { title: 'Scan for sign changes', detail: `Between ${x} = -${reach} and ${x} = ${reach}, f touches or crosses zero ${found.length} time${found.length === 1 ? '' : 's'}.` },
  ]
  if (!roots.length) {
    return { title: `Solve for ${x}`, problemLatex, answerLatex: '\\text{no real solution found}', answerText: `No real solution found between -${reach} and ${reach}`, methods: [{ name: 'Numerical search', steps }], plot,
      notes: ['This was a numerical search, so it is evidence rather than proof. Plot both sides to look further out.'],
      verification: { status: 'partial', summary: 'A numerical search found nothing. That is not a proof that no solution exists.', checks: [] } }
  }
  steps.push({ title: 'Refine each root', detail: 'Newton’s method in 64-digit arithmetic, starting from each bracket.', latex: shown.map((r) => `${X} ${r.approx || r.text !== short(r.re, 12) ? '=' : '\\approx'} ${r.latex}`).join(',\\quad ') })
  const notes = found.length > 8 ? [`There are ${found.length} solutions between -${reach} and ${reach}. The eight closest to zero are shown.`] : [`The search covered -${reach} to ${reach}. Solutions may exist outside that range.`]
  if (found.length > 8) notes.push('A repeating pattern usually means there are infinitely many solutions.')
  return finish(shown, [{ name: 'Numerical search', steps }], notes, ctx)
}

/** sin, cos or tan of a straight-line expression equal to a constant: every solution, not just one. */
function solveTrig(call: Node, value: Node, before: Step[], c: { x: string; X: string; problemLatex: string; lhs: Node; rhs: Node; plot?: string[] }): Solution | null {
  const B = big()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const num = (v: string | number) => B.bignumber(String(v)) as any
  const f = call.fn.name as 'sin' | 'cos' | 'tan'
  const inner = call.args[0]
  const k = bigValue(value)
  const [a0, a1, a2] = [0, 1, 2].map((v) => bigValue(inner, { [c.x]: num(v) }))
  if (!k || !a0 || !a1 || !a2) return null
  const m = a1.minus(a0)
  if (m.isZero() || a2.minus(a1).minus(m).abs().gt('1e-40')) return null
  if (f !== 'tan' && k.abs().gt(1)) {
    return special('No real solution', '\\text{no real solution}', [...before, { title: 'Check the range', detail: `${f === 'sin' ? 'Sine' : 'Cosine'} is always between -1 and 1, so it can never equal ${formatBig(k, 6)}.` }], c)
  }
  const pi = bigValue(node('pi'))!
  const principal = bigValue(node(`a${f}(${toText(value)})`))
  if (!principal) return null
  const angles = f === 'tan' ? [principal] : f === 'sin' ? [principal, pi.minus(principal)] : [principal, principal.neg()]
  const period = (f === 'tan' ? pi : pi.times(2)).div(m.abs())
  const name = (v: typeof pi) => { const id = v.abs().lt('1e-40') ? { text: '0', latex: '0' } : identify(v); return id ?? { text: formatBig(v, 10), latex: formatBig(v, 10) } }
  const seen: (typeof pi)[] = []
  for (const t of angles) {
    let v = t.minus(a0).div(m)
    v = v.minus(period.times(v.div(period).floor()))
    if (period.minus(v).abs().lt('1e-40')) v = num(0)
    if (!seen.some((o) => o.minus(v).abs().lt('1e-40'))) seen.push(v)
  }
  seen.sort((p, q) => Number(p.minus(q)))
  const P = name(period)
  const families = seen.map((v) => ({ v, n: name(v) }))
  const line = (n: { text: string; latex: string }, tex: boolean) => tex ? `${c.X} = ${n.text === '0' ? '' : `${n.latex} + `}${P.latex}k` : `${c.x} = ${n.text === '0' ? '' : `${n.text} + `}${/^[\dπ.]+$/.test(P.text) ? `${P.text}k` : `(${P.text})k`}`
  const roots: Root[] = families.flatMap(({ v }) => [-1, 0, 1].map((j) => { const r = v.plus(period.times(j)); const n = name(r); return { latex: n.latex, text: n.text, re: Number(r), im: 0 } }))
  const answerLatex = families.map((q) => line(q.n, true)).join(',\\quad ')
  return {
    title: `Solve for ${c.x}`, problemLatex: c.problemLatex, answerLatex: `${answerLatex}\\quad (k \\in \\mathbb{Z})`,
    answerText: `${families.map((q) => line(q.n, false)).join(', ')} for any whole number k`,
    approx: `Smallest: ${families.map((q) => `${c.x} ≈ ${formatBig(q.v, 8)}`).join(', ')}`,
    methods: [{ name: 'Inverse function and period', steps: [...before,
      { title: `Take the inverse ${f === 'sin' ? 'sine' : f === 'cos' ? 'cosine' : 'tangent'}`, latex: `${toLatex(inner)} = ${name(principal).latex}` },
      ...(f === 'tan' ? [] : [{ title: 'Use the symmetry', detail: f === 'sin' ? 'Sine takes the same value at π minus the angle.' : 'Cosine takes the same value at the negative angle.', latex: `${toLatex(inner)} = ${name(angles[1]).latex}` }]),
      { title: 'Add the period', detail: `The pattern repeats every ${P.text}, so each solution generates infinitely many. k is any whole number.`, latex: answerLatex }] }],
    notes: ['Angles are in radians.'], plot: c.plot, verification: substitute(c.lhs, c.rhs, c.x, roots),
  }
}

export function scanRoots(f: (x: number) => number, a: number, b: number, samples = 8000): number[] {
  const out: number[] = []
  const h = (b - a) / samples
  // An irrational offset keeps the grid off round numbers, so a root is bracketed rather than hit.
  let x0 = a - h * 0.137
  let f0 = f(x0)
  let fm = NaN
  let xm = NaN
  const push = (r: number) => { if (r >= a - 1e-9 && r <= b + 1e-9 && !out.some((o) => Math.abs(o - r) < 1e-7 * Math.max(1, Math.abs(r)))) out.push(Math.abs(r) < 1e-13 ? 0 : r) }
  for (let i = 1; i <= samples + 1; i++) {
    const x1 = a - h * 0.137 + i * h
    const f1 = f(x1)
    if (Number.isFinite(f0) && Number.isFinite(f1)) {
      if (f0 === 0) push(x0)
      else if (f0 * f1 < 0) {
        const r = bisect(f, x0, x1, f0)
        // A sign change across a pole is not a root.
        if (Math.abs(f(r)) < Math.max(1e-6, 1e-6 * Math.min(Math.abs(f0), Math.abs(f1))) && Math.abs(f(r)) <= Math.max(Math.abs(f0), Math.abs(f1))) push(r)
      } else if (Number.isFinite(fm) && Math.abs(f0) < Math.abs(fm) && Math.abs(f0) <= Math.abs(f1) && Math.abs(f0) < 0.05) {
        const m = minimise((t) => Math.abs(f(t)), xm, x1)
        if (Math.abs(f(m)) < 1e-12) push(Number(m.toPrecision(7)) === 0 ? 0 : m)
      }
    } else if (Number.isFinite(f0) !== Number.isFinite(f1)) {
      // The edge of the domain can itself be a root, as in sqrt(x) = 0.
      let [lo, hi] = Number.isFinite(f1) ? [x0, x1] : [x1, x0]
      for (let k = 0; k < 80; k++) { const mid = (lo + hi) / 2; if (Number.isFinite(f(mid))) hi = mid; else lo = mid }
      if (Math.abs(f(hi)) < 1e-7) push(Math.abs(hi) < 1e-12 ? 0 : hi)
    }
    xm = x0; fm = f0; x0 = x1; f0 = f1
  }
  return out.sort((p, q) => p - q)
}
export function bisect(f: (x: number) => number, a: number, b: number, fa = f(a)): number {
  for (let i = 0; i < 200; i++) {
    const m = (a + b) / 2
    if (m === a || m === b) break
    const v = f(m)
    if (v === 0) return m
    if (v * fa < 0) b = m
    else { a = m; fa = v }
  }
  return Math.abs(f(a)) < Math.abs(f(b)) ? a : b
}
export function minimise(f: (x: number) => number, a: number, b: number): number {
  const g = (Math.sqrt(5) - 1) / 2
  let [c, d] = [b - g * (b - a), a + g * (b - a)]
  for (let i = 0; i < 100 && b - a > 1e-15 * Math.max(1, Math.abs(a)); i++) {
    if (f(c) < f(d)) b = d
    else a = c
    c = b - g * (b - a)
    d = a + g * (b - a)
  }
  return (a + b) / 2
}

/** Newton in 64-digit arithmetic with a secant slope. */
function refine(f: Node, x: string, start: number) {
  const B = big()
  const at = compile(f, 'k64', 'rad')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const num = (v: string | number) => B.bignumber(String(v)) as any
  try {
    let v = num(start)
    const h = num('1e-20')
    for (let i = 0; i < 12; i++) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const y = at({ [x]: v }) as any
      if (!B.isBigNumber(y)) return null
      if (y.isZero()) return v
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const slope = (B.subtract(at({ [x]: v.plus(h) }) as any, y) as any).div(h)
      if (slope.isZero()) return null
      const step = y.div(slope)
      v = v.minus(step)
      if (step.abs().lt('1e-52')) break
    }
    return v.minus(start).abs().lt(1e-3) && v.isFinite() ? v : null
  } catch {
    return null
  }
}

/** Rearranges a formula such as V = I*R for one of its letters. */
function solveLiteral(lhs: Node, rhs: Node, x: string, names: string[]): Solution {
  const problemLatex = `${toLatex(lhs)} = ${toLatex(rhs)}`
  const iso = isolate(lhs, rhs, x)
  if (!iso || iso.trig) throw new CalcError(`This has ${names.length} unknowns (${names.join(', ')}). Add more equations, or save values for the other letters.`)
  const scope: Record<string, number> = {}
  names.forEach((n, i) => { if (n !== x) scope[n] = 1.37 + i * 0.61 })
  const val = toFunction(iso.value, '_', scope)(0)
  const gap = Math.abs(toFunction(lhs, x, scope)(val) - toFunction(rhs, x, scope)(val))
  const ok = gap < 1e-9
  return {
    title: `Rearrange for ${x}`, problemLatex, answerLatex: `${symbolLatex(x)} = ${toLatex(iso.value)}`, answerText: `${x} = ${toText(iso.value)}`,
    methods: [{ name: 'Undo each operation', steps: iso.steps }], notes: ['The other letters are treated as fixed values.'],
    verification: { status: ok ? 'verified' : 'partial', summary: ok ? 'With sample numbers in place of the other letters, both sides match.' : 'A sample-number check was not conclusive.', checks: [{ label: 'Sample-number check', value: ok ? 'Both sides match' : 'Inconclusive', ok }] },
  }
}

/* ------------------------------------------------------------------ systems */

function linear(n0: Node, names: string[]): { k: Map<string, Rat>; c: Rat } | null {
  const go = (raw: Node): { k: Map<string, Rat>; c: Rat } => {
    const n = unwrap(raw)
    if (n.type === 'SymbolNode' && names.includes(n.name)) return { k: new Map([[n.name, rat(1)]]), c: rat(0) }
    if (n.type === 'OperatorNode' && freeSymbols(n).length) {
      const a = go(n.args[0])
      const scale = (v: typeof a, s: Rat) => ({ k: new Map([...v.k].map(([q, w]) => [q, mul(w, s)] as const)), c: mul(v.c, s) })
      const plus = (v: typeof a, w: typeof a) => { const k = new Map(v.k); for (const [q, z] of w.k) k.set(q, add(k.get(q) ?? rat(0), z)); return { k, c: add(v.c, w.c) } }
      if (n.fn === 'unaryMinus') return scale(a, rat(-1))
      if (n.fn === 'unaryPlus') return a
      const b = go(n.args[1])
      const constant = (v: typeof a) => [...v.k.values()].every(isZero)
      if (n.fn === 'add') return plus(a, b)
      if (n.fn === 'subtract') return plus(a, scale(b, rat(-1)))
      if (n.fn === 'multiply') { if (constant(a)) return scale(b, a.c); if (constant(b)) return scale(a, b.c) }
      if (n.fn === 'divide' && constant(b)) return scale(a, div(rat(1), b.c))
      throw new Error('nonlinear')
    }
    return { k: new Map(), c: evalRational(n) }
  }
  try { return go(n0) } catch { return null }
}

export function rref(m: Rat[][], cols: number, onStep?: (title: string, m: Rat[][]) => void): { m: Rat[][]; pivots: number[] } {
  const a = m.map((r) => [...r])
  const pivots: number[] = []
  let row = 0
  for (let c = 0; c < cols && row < a.length; c++) {
    const p = a.findIndex((r, i) => i >= row && !isZero(r[c]))
    if (p < 0) continue
    if (p !== row) { [a[p], a[row]] = [a[row], a[p]]; onStep?.(`Swap row ${row + 1} and row ${p + 1}`, a) }
    const lead = a[row][c]
    if (!(lead.n === 1n && lead.d === 1n)) { a[row] = a[row].map((v) => div(v, lead)); onStep?.(`Divide row ${row + 1} by ${ratToText(lead)}`, a) }
    let touched = false
    for (let i = 0; i < a.length; i++) if (i !== row && !isZero(a[i][c])) { const k = a[i][c]; a[i] = a[i].map((v, j) => sub(v, mul(k, a[row][j]))); touched = true }
    if (touched) onStep?.(`Clear the rest of column ${c + 1} using row ${row + 1}`, a)
    pivots.push(c)
    row++
  }
  return { m: a, pivots }
}

const augmented = (m: Rat[][]) => `\\left[\\begin{array}{${'r'.repeat(m[0].length - 1)}|r}${m.map((r) => r.map(ratToLatex).join(' & ')).join(' \\\\ ')}\\end{array}\\right]`

export function splitSystem(input: string): string[] {
  return input.split(/\s*(?:[;\n]|,(?=[^,;\n]*=)|\band\b)\s*/i).map((s) => s.trim()).filter(Boolean)
}

export function solveSystem(input: string | string[], vars: Record<string, string> = {}): Solution {
  const lines = Array.isArray(input) ? input.filter((s) => s.trim()) : splitSystem(input)
  if (lines.length < 2) return solveEquation(lines[0] ?? '', undefined, vars)
  if (lines.length > 8) throw new CalcError('Systems are supported up to 8 equations.')
  const eqs = lines.map((s) => { if (!s.includes('=')) throw new CalcError(`"${s}" has no equals sign.`); const [l, r] = splitEquation(s); return { l: parse(l, { free: 'any', vars }), r: parse(r, { free: 'any', vars }) } })
  const names = [...new Set(eqs.flatMap((e) => [...freeSymbols(e.l), ...freeSymbols(e.r)]))].sort()
  if (!names.length) throw new CalcError('These equations have no unknowns.')
  const problemLatex = `\\begin{cases}${eqs.map((e) => `${toLatex(e.l)} = ${toLatex(e.r)}`).join(' \\\\ ')}\\end{cases}`
  const rows = eqs.map((e) => { const a = linear(e.l, names); const b = linear(e.r, names); return a && b ? [...names.map((n) => sub(a.k.get(n) ?? rat(0), b.k.get(n) ?? rat(0))), sub(b.c, a.c)] : null })

  if (rows.some((r) => r === null)) return nonlinearPair(eqs, names, problemLatex)
  const m = rows as Rat[][]
  const steps: Step[] = [{ title: 'Write the coefficients as a grid', detail: `The columns are ${names.join(', ')}, then the right-hand side.`, latex: augmented(m) }]
  const { m: out, pivots } = rref(m, names.length, (title, s) => steps.push({ title, latex: augmented(s) }))
  const inconsistent = out.some((r) => r.slice(0, -1).every(isZero) && !isZero(r[names.length]))
  const title = `Solve for ${names.join(', ')}`
  const methods = [{ name: 'Row reduction', steps }]
  if (inconsistent) {
    return { title, problemLatex, answerLatex: '\\text{no solution}', answerText: 'No solution', methods, notes: ['One row reduces to 0 = a non-zero number, so the equations contradict each other.'],
      verification: { status: 'verified', summary: 'Exact fraction arithmetic reached a contradiction, so no solution can exist.', checks: [] } }
  }
  if (pivots.length < names.length) {
    const free = names.filter((_, i) => !pivots.includes(i))
    const parts = pivots.map((c, i) => {
      const terms = [rat(0), ...names.map((_, j) => (pivots.includes(j) ? rat(0) : neg(out[i][j])))]
      const rhs = [isZero(out[i][names.length]) ? '' : ratToLatex(out[i][names.length]), ...names.map((n, j) => (isZero(terms[j + 1]) ? '' : polyLatex([rat(0), terms[j + 1]], symbolLatex(n))))].filter(Boolean).join(' + ').replace(/\+ -/g, '- ')
      return `${symbolLatex(names[c])} = ${rhs || '0'}`
    })
    return { title, problemLatex, answerLatex: parts.join(',\\quad '), answerText: `Infinitely many solutions. ${free.join(', ')} can be any number.`, methods, notes: [`${free.join(', ')} can be any number, and the rest follow from it.`],
      verification: { status: 'verified', summary: 'Exact fraction arithmetic shows fewer independent equations than unknowns.', checks: [] } }
  }
  const sol = pivots.map((_, i) => out[i][names.length])
  const checks: Check[] = m.map((r, i) => { const v = r.slice(0, -1).reduce((acc, k, j) => add(acc, mul(k, sol[j])), rat(0)); const ok = isZero(sub(v, r[names.length])); return { label: `Equation ${i + 1}`, value: ok ? 'Exactly satisfied' : 'Not satisfied', ok } })
  return {
    title, problemLatex, answerLatex: names.map((n, i) => `${symbolLatex(n)} = ${ratToLatex(sol[i])}`).join(',\\quad '), answerText: names.map((n, i) => `${n} = ${ratToText(sol[i])}`).join(', '),
    approx: sol.some((s) => s.d !== 1n) ? names.map((n, i) => `${n} ≈ ${short(toNumber(sol[i]))}`).join(', ') : undefined, methods, notes: [],
    verification: { status: checks.every((k) => k.ok) ? 'verified' : 'unverified', summary: 'The values were put back into every equation using exact fractions.', checks },
  }
}

/** Two unknowns where one equation gives a letter in terms of the other. */
function nonlinearPair(eqs: { l: Node; r: Node }[], names: string[], problemLatex: string): Solution {
  if (eqs.length !== 2 || names.length !== 2) throw new CalcError('Non-linear systems are supported for two equations with two unknowns.')
  for (const [i, j] of [[0, 1], [1, 0]]) for (const y of [names[1], names[0]]) {
    const x = names.find((n) => n !== y)!
    const lin = linear(eqs[i].l, names)
    const lin2 = linear(eqs[i].r, names)
    let expr: Node | null = null
    if (lin && lin2) {
      const a = sub(lin.k.get(y) ?? rat(0), lin2.k.get(y) ?? rat(0))
      if (isZero(a)) continue
      expr = node(polyLatex([div(sub(lin2.c, lin.c), a), div(sub(lin2.k.get(x) ?? rat(0), lin.k.get(x) ?? rat(0)), a)], x, true))
    } else if (toText(eqs[i].l) === y && !contains(eqs[i].r, y)) expr = eqs[i].r
    else if (toText(eqs[i].r) === y && !contains(eqs[i].l, y)) expr = eqs[i].l
    if (!expr) continue
    const swap = (n: Node) => n.transform((q: Node, path: string) => (q.type === 'SymbolNode' && path !== 'fn' && q.name === y ? expr : q))
    const reduced = solveEquation(`${toText(swap(eqs[j].l))} = ${toText(swap(eqs[j].r))}`, x)
    if (!reduced.answerText.includes('=')) return { ...reduced, title: `Solve for ${names.join(', ')}`, problemLatex }
    const g = toFunction(expr, x)
    const pairs = reduced.answerText.split(', ').map((s) => s.split(' = ')[1]).map((t) => {
      const xn = bigValue(node(t.replace(/√(\d+)/g, 'sqrt($1)').replace(/π/g, 'pi')))
      const yv = xn && bigValue(expr!, { [x]: xn })
      const id = yv && identify(yv)
      return xn && yv ? { x: t, xl: '', y: id?.text ?? formatBig(yv), yl: id?.latex ?? formatBig(yv), xn: Number(xn), yn: g(Number(xn)) } : null
    }).filter((q) => q !== null)
    if (!pairs.length) throw new CalcError('This system has no real solutions.')
    const xl = reduced.answerLatex.split(',\\quad ').map((s) => s.split(' = ')[1])
    const checks: Check[] = pairs.map((q) => {
      const ok = eqs.every((e) => Math.abs(toFunction(e.l, x, { [y]: q.yn })(q.xn) - toFunction(e.r, x, { [y]: q.yn })(q.xn)) < 1e-7 * Math.max(1, q.xn ** 2, q.yn ** 2))
      return { label: `${x} = ${q.x}, ${y} = ${q.y}`, value: ok ? 'Satisfies both equations' : 'Does not fit', ok }
    })
    return {
      title: `Solve for ${names.join(', ')}`, problemLatex,
      answerLatex: pairs.map((q, k) => `\\left(${symbolLatex(x)},${symbolLatex(y)}\\right) = \\left(${xl[k] ?? q.x},\\ ${q.yl}\\right)`).join(',\\quad '),
      answerText: pairs.map((q) => `(${x}, ${y}) = (${q.x}, ${q.y})`).join(' or '), notes: [],
      methods: [{ name: 'Substitution', steps: [
        { title: `Write ${y} in terms of ${x}`, latex: `${symbolLatex(y)} = ${toLatex(expr)}` },
        { title: 'Substitute into the other equation', latex: reduced.problemLatex }, ...reduced.methods[0].steps,
        { title: `Find ${y} for each ${x}`, latex: pairs.map((q) => `${symbolLatex(y)} = ${q.yl}`).join(',\\quad ') }] }],
      verification: { status: checks.every((k) => k.ok) ? 'verified' : 'partial', summary: 'Each pair was put back into both equations.', checks },
    }
  }
  throw new CalcError('I could not isolate one unknown here. Try rewriting an equation as y = ...')
}

/* -------------------------------------------------------------- polynomials */

export function factorPolynomial(input: string): Solution {
  const n = parse(input, { free: 'any' })
  const names = freeSymbols(n)
  if (names.length !== 1) throw new CalcError('Factoring works on a polynomial with one unknown.')
  const x = names[0]
  const X = symbolLatex(x)
  const rf = toRationalFunction(n, x)
  if (!rf || degree(rf.q) > 0) throw new CalcError('Factoring works on polynomials, such as x^2 - 5x + 6.')
  const p = rf.p
  const { ints, factor } = toIntegers(p)
  const { roots, rest } = rationalRoots(ints.map((v) => rat(v)))
  let lead = mul(factor, rest[rest.length - 1])
  const parts: { f: Poly; m: number }[] = roots.map(({ r, m }) => { lead = div(lead, rat(r.d ** BigInt(m))); return { f: [rat(-r.n), rat(r.d)], m } })
  if (degree(rest) > 0) { const t = toIntegers(rest); lead = div(lead, div(rest[rest.length - 1], t.factor)); lead = mul(factor, rat(1)); parts.push({ f: t.ints.map((v) => rat(v)), m: 1 }) }
  // Recover the constant by comparing leading coefficients, which is immune to the bookkeeping above.
  const product = parts.reduce<Poly>((acc, q) => { for (let i = 0; i < q.m; i++) acc = pMul(acc, q.f); return acc }, [rat(1)])
  lead = div(trim(p)[degree(p)], product[product.length - 1])
  const show = (tex: boolean) => {
    const body = parts.map(({ f, m }) => { const s = polyLatex(f, tex ? X : x, !tex); const w = s === x || s === X ? s : tex ? `\\left(${s}\\right)` : `(${s})`; return m > 1 ? `${w}^${tex ? `{${m}}` : m}` : w }).join('')
    const k = lead.n === 1n && lead.d === 1n ? '' : lead.n === -1n && lead.d === 1n ? '-' : tex ? ratToLatex(lead) : lead.d === 1n ? ratToText(lead) : `(${ratToText(lead)})`
    if (!k && parts.length === 1 && parts[0].m === 1) return polyLatex(parts[0].f, tex ? X : x, !tex)
    return k + body || '0'
  }
  const back = pMul(product, [lead])
  const ok = isZeroPoly(pSub(back, p))
  const complete = parts.every((q) => degree(q.f) === 1)
  return {
    title: 'Factor', problemLatex: toLatex(n), answerLatex: show(true), answerText: show(false),
    methods: [{ name: 'Rational roots', steps: [
      { title: 'Write in standard form', latex: polyLatex(p, X) },
      { title: 'Find values that make it zero', detail: roots.length ? undefined : 'No fraction makes it zero, so it has no simple linear factors.', latex: roots.length ? roots.map(({ r }) => `${X} = ${ratToLatex(r)}`).join(',\\quad ') : undefined },
      { title: 'Turn each one into a factor', latex: show(true) }] }],
    notes: complete ? [] : ['The remaining factor has no roots that are fractions.'], plot: x === 'x' ? [toText(n)] : undefined,
    verification: { status: ok ? 'verified' : 'unverified', summary: ok ? 'Multiplying the factors back out gives the original polynomial exactly.' : 'Multiplying back did not match.', checks: [{ label: 'Multiply back out', value: polyLatex(back, x, true), ok }] },
  }
}

export function expandPolynomial(input: string): Solution {
  const n = parse(input, { free: 'any' })
  const names = freeSymbols(n)
  if (names.length > 1) throw new CalcError('Expanding works with one unknown.')
  const x = names[0] ?? 'x'
  const rf = toRationalFunction(n, x)
  if (!rf) throw new CalcError('Expanding works on polynomials, such as (x+1)^3.')
  const g = pGcd(rf.p, rf.q)
  const p = pDivmod(rf.p, g)[0]
  const q = pDivmod(rf.q, g)[0]
  const k = q[q.length - 1]
  const P = p.map((v) => div(v, k))
  const Q = q.map((v) => div(v, k))
  const single = degree(Q) === 0
  const X = symbolLatex(x)
  const at = rat(7, 3)
  const direct = toFunction(n, x)(7 / 3)
  const ok = Math.abs(direct - toNumber(pEval(P, at)) / toNumber(pEval(Q, at))) < 1e-9 * Math.max(1, Math.abs(direct))
  return {
    title: 'Expand and simplify', problemLatex: toLatex(n), answerLatex: single ? polyLatex(P, X) : `\\frac{${polyLatex(P, X)}}{${polyLatex(Q, X)}}`, answerText: single ? polyLatex(P, x, true) : `(${polyLatex(P, x, true)}) / (${polyLatex(Q, x, true)})`,
    methods: [{ name: 'Multiply out', steps: [{ title: 'Multiply every bracket', latex: toLatex(n) }, { title: 'Collect equal powers', latex: single ? polyLatex(P, X) : `\\frac{${polyLatex(P, X)}}{${polyLatex(Q, X)}}` }] }],
    notes: degree(g) > 0 ? [`A common factor of ${polyLatex(g, x, true)} was cancelled, so the original is undefined where it equals zero.`] : [], plot: x === 'x' ? [toText(n)] : undefined,
    verification: { status: ok ? 'verified' : 'partial', summary: ok ? 'Both forms give the same value at a test point.' : 'The test point was not conclusive.', checks: [{ label: `Compare at ${x} = 7/3`, value: ok ? 'Same value' : 'Inconclusive', ok }] },
  }
}
