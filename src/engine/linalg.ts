/** Matrix tools in exact fractions, with step-by-step row reduction. */
import { CalcError, parse } from './core.ts'
import type { Check } from './core.ts'
import { add, div, evalRational, isZero, mul, neg, rat, ratToLatex, ratToText, sub, toNumber } from './rational.ts'
import type { Rat } from './rational.ts'
import { rref } from './solve.ts'
import { numericRoots, quadraticRoots, polyLatex, pMul, pSub, rationalRoots, surdString, degree, toIntegers } from './poly.ts'
import type { Poly } from './poly.ts'
import type { Solution, Step } from './types.ts'

export type MatrixOp = 'det' | 'inv' | 'transpose' | 'rref' | 'rank' | 'eigen' | 'add' | 'sub' | 'mul'
export type M = Rat[][]

export function readMatrix(cells: string[][], name = 'Matrix'): M {
  return cells.map((r, i) => r.map((c, j) => {
    try { return evalRational(parse(c.trim() || '0')) } catch { throw new CalcError(`${name}, row ${i + 1}, column ${j + 1} needs a number or fraction.`) }
  }))
}
export const matLatex = (m: M) => `\\begin{bmatrix}${m.map((r) => r.map(ratToLatex).join(' & ')).join(' \\\\ ')}\\end{bmatrix}`
export const matText = (m: M) => `[${m.map((r) => `[${r.map(ratToText).join(', ')}]`).join(', ')}]`
const identity = (n: number): M => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => rat(i === j ? 1 : 0)))
export const matMul = (a: M, b: M): M => a.map((r) => b[0].map((_, j) => r.reduce((s, v, k) => add(s, mul(v, b[k][j])), rat(0))))
const same = (a: M, b: M) => a.every((r, i) => r.every((v, j) => v.n === b[i][j].n && v.d === b[i][j].d))
const square = (a: M) => { if (a.length !== a[0].length) throw new CalcError('This operation needs a square matrix.') }

function det(a: M, steps?: Step[]): Rat {
  const m = a.map((r) => [...r])
  let d = rat(1)
  for (let c = 0; c < m.length; c++) {
    const p = m.findIndex((r, i) => i >= c && !isZero(r[c]))
    if (p < 0) { steps?.push({ title: `Column ${c + 1} has no pivot`, detail: 'The determinant is zero.' }); return rat(0) }
    if (p !== c) { [m[p], m[c]] = [m[c], m[p]]; d = neg(d); steps?.push({ title: `Swap rows ${c + 1} and ${p + 1}`, detail: 'Swapping two rows flips the sign.', latex: matLatex(m) }) }
    d = mul(d, m[c][c])
    let hit = false
    for (let i = c + 1; i < m.length; i++) if (!isZero(m[i][c])) { const k = div(m[i][c], m[c][c]); m[i] = m[i].map((v, j) => sub(v, mul(k, m[c][j]))); hit = true }
    if (hit) steps?.push({ title: `Clear below the pivot in column ${c + 1}`, detail: 'Adding a multiple of one row to another leaves the determinant unchanged.', latex: matLatex(m) })
  }
  steps?.push({ title: 'Multiply the diagonal', latex: `${m.map((r, i) => ratToLatex(r[i])).join(' \\times ')}${m.length && cmpSign(m, d) ? ' \\times (-1)' : ''} = ${ratToLatex(d)}` })
  return d
}
const cmpSign = (m: M, d: Rat) => { const p = m.reduce((s, r, i) => mul(s, r[i]), rat(1)); return p.n !== d.n }

function cofactor(a: M): Rat {
  if (a.length === 1) return a[0][0]
  return a[0].reduce((s, v, j) => (isZero(v) ? s : add(s, mul(j % 2 ? neg(v) : v, cofactor(a.slice(1).map((r) => r.filter((_, k) => k !== j)))))), rat(0))
}

export function matrixOperation(op: MatrixOp, a: M, b?: M): Solution {
  const steps: Step[] = []
  const base = (title: string, problemLatex: string, answerLatex: string, answerText: string, summary: string, checks: Check[], notes: string[] = [], method = 'Row operations'): Solution => ({
    title, problemLatex, answerLatex, answerText, methods: [{ name: method, steps }], notes,
    verification: { status: checks.every((c) => c.ok) ? (checks.length ? 'verified' : 'partial') : 'unverified', summary, checks },
  })
  const A = matLatex(a)
  if (op === 'add' || op === 'sub') {
    if (!b || a.length !== b.length || a[0].length !== b[0].length) throw new CalcError('Both matrices need the same size to be added or subtracted.')
    const r = a.map((row, i) => row.map((v, j) => (op === 'add' ? add : sub)(v, b[i][j])))
    const back = r.map((row, i) => row.map((v, j) => (op === 'add' ? sub : add)(v, b[i][j])))
    steps.push({ title: `${op === 'add' ? 'Add' : 'Subtract'} matching entries`, latex: matLatex(r) })
    return base(op === 'add' ? 'Matrix sum' : 'Matrix difference', `${A} ${op === 'add' ? '+' : '-'} ${matLatex(b)}`, matLatex(r), matText(r), 'Reversing the operation gives back the first matrix.', [{ label: 'Reverse the operation', value: 'Matches', ok: same(back, a) }], [], 'Entry by entry')
  }
  if (op === 'mul') {
    if (!b || a[0].length !== b.length) throw new CalcError('To multiply A by B, the columns of A must equal the rows of B.')
    const r = matMul(a, b)
    steps.push({ title: 'Each entry is a row times a column', detail: 'Multiply matching entries of a row of A and a column of B, then add.', latex: `\\text{top left: } ${a[0].map((v, k) => `(${ratToLatex(v)})(${ratToLatex(b[k][0])})`).join(' + ')} = ${ratToLatex(r[0][0])}` }, { title: 'Repeat for every entry', latex: matLatex(r) })
    const ones: M = b[0].map(() => [rat(1)])
    return base('Matrix product', `${A}\\,${matLatex(b)}`, matLatex(r), matText(r), 'Applying B and then A to a test vector matches applying the product.', [{ label: 'Test vector', value: 'Matches', ok: same(matMul(r, ones), matMul(a, matMul(b, ones))) }], [], 'Row by column')
  }
  if (op === 'transpose') {
    const r = a[0].map((_, j) => a.map((row) => row[j]))
    steps.push({ title: 'Turn rows into columns', latex: matLatex(r) })
    return base('Transpose', `${A}^{T}`, matLatex(r), matText(r), 'Transposing twice gives back the original.', [{ label: 'Transpose again', value: 'Matches', ok: same(r[0].map((_, j) => r.map((row) => row[j])), a) }], [], 'Swap rows and columns')
  }
  if (op === 'rref' || op === 'rank') {
    const { m, pivots } = rref(a, a[0].length, (title, s) => steps.push({ title, latex: matLatex(s) }))
    if (!steps.length) steps.push({ title: 'Already reduced', latex: A })
    const t = a[0].map((_, j) => a.map((row) => row[j]))
    const r2 = rref(t, t[0].length).pivots.length
    const checks = [{ label: 'Rank of the transpose', value: String(r2), ok: r2 === pivots.length }]
    if (op === 'rank') return base('Rank', `\\operatorname{rank}${A}`, String(pivots.length), String(pivots.length), 'A matrix and its transpose always have equal rank, and these do.', checks)
    return base('Reduced row echelon form', A, matLatex(m), matText(m), 'The rank matches the rank of the transpose.', checks, [`The rank is ${pivots.length}.`])
  }
  square(a)
  if (op === 'det') {
    const d = det(a, steps)
    const checks = a.length <= 7 ? [{ label: 'Cofactor expansion', value: ratToText(cofactor(a)), ok: ratToText(cofactor(a)) === ratToText(d) }] : []
    return base('Determinant', `\\det${A}`, ratToLatex(d), ratToText(d), 'Row reduction and cofactor expansion give the same value.', checks, isZero(d) ? ['A zero determinant means the matrix has no inverse.'] : [])
  }
  if (op === 'inv') {
    if (isZero(det(a))) throw new CalcError('This matrix has no inverse because its determinant is zero.')
    const n = a.length
    const both = a.map((r, i) => [...r, ...identity(n)[i]])
    const show = (m: M) => `\\left[\\begin{array}{${'r'.repeat(n)}|${'r'.repeat(n)}}${m.map((r) => r.map(ratToLatex).join(' & ')).join(' \\\\ ')}\\end{array}\\right]`
    steps.push({ title: 'Place the identity alongside', latex: show(both) })
    const { m } = rref(both, n, (title, s) => steps.push({ title, latex: show(s) }))
    const r = m.map((row) => row.slice(n))
    return base('Inverse', `${A}^{-1}`, matLatex(r), matText(r), 'The matrix times its inverse is exactly the identity, in both orders.', [{ label: 'A × A⁻¹', value: 'Identity', ok: same(matMul(a, r), identity(n)) }, { label: 'A⁻¹ × A', value: 'Identity', ok: same(matMul(r, a), identity(n)) }])
  }
  // Eigenvalues from the exact characteristic polynomial
  if (a.length > 5) throw new CalcError('Eigenvalues are supported up to 5 × 5.')
  const n = a.length
  const charDet = (m: Poly[][]): Poly => (m.length === 1 ? m[0][0] : m[0].reduce<Poly>((s, v, j) => { const t = pMul(v, charDet(m.slice(1).map((r) => r.filter((_, k) => k !== j)))); return j % 2 ? pSub(s, t) : pSub(s, t.map(neg)) }, [rat(0)]))
  let p = charDet(a.map((r, i) => r.map((v, j) => (i === j ? [v, rat(-1)] : [v]))))
  if (p[n].n < 0n) p = p.map(neg)
  steps.push({ title: 'Form the characteristic polynomial', detail: 'Subtract λ from the diagonal and take the determinant.', latex: `${polyLatex(p, '\\lambda')} = 0` })
  const { roots, rest } = rationalRoots(p)
  const tex: string[] = []
  const txt: string[] = []
  let sum = 0
  for (const { r, m } of roots) for (let k = 0; k < m; k++) { tex.push(ratToLatex(r)); txt.push(ratToText(r)); sum += toNumber(r) }
  if (degree(rest) === 2) for (const s of quadraticRoots(toIntegers(rest).ints.map((v) => rat(v))).roots) { tex.push(surdString(s, true)); txt.push(surdString(s, false)); sum += toNumber(s.p) + (s.m > 0n ? toNumber(s.q) * Math.sqrt(Number(s.m)) : 0) }
  else if (degree(rest) > 2) for (const z of numericRoots(rest)) { const f = (v: number) => String(Number(v.toPrecision(9))); const t = z.im ? `${f(z.re)} ${z.im < 0 ? '-' : '+'} ${f(Math.abs(z.im))}i` : f(z.re); tex.push(t); txt.push(t); sum += z.re }
  steps.push({ title: 'Solve it', latex: tex.map((t, i) => `\\lambda_{${i + 1}} = ${t}`).join(',\\quad ') })
  const trace = toNumber(a.reduce((s, r, i) => add(s, r[i]), rat(0)))
  const vectors = roots.map(({ r }) => {
    const { m, pivots } = rref(a.map((row, i) => row.map((v, j) => (i === j ? sub(v, r) : v))), n)
    return Array.from({ length: n }, (_, j) => j).filter((j) => !pivots.includes(j)).map((free) => ({ r, v: Array.from({ length: n }, (_, j) => (j === free ? rat(1) : pivots.includes(j) ? neg(m[pivots.indexOf(j)][free]) : rat(0))) }))
  }).flat()
  if (vectors.length) steps.push({ title: 'Find the matching eigenvectors', detail: 'Shown for the eigenvalues that are fractions.', latex: vectors.map(({ r, v }) => `\\lambda = ${ratToLatex(r)}:\\; ${matLatex(v.map((c) => [c]))}`).join(',\\quad ') })
  const checks: Check[] = [{ label: 'Eigenvalues add up to the trace', value: `${Number(sum.toPrecision(10))} and ${Number(trace.toPrecision(10))}`, ok: Math.abs(sum - trace) < 1e-7 * Math.max(1, Math.abs(trace)) }]
  if (vectors.length) checks.push({ label: 'A·v = λ·v for each vector shown', value: 'Holds exactly', ok: vectors.every(({ r, v }) => same(matMul(a, v.map((c) => [c])), v.map((c) => [mul(c, r)]))) })
  return base('Eigenvalues', A, tex.map((t, i) => `\\lambda_{${i + 1}} = ${t}`).join(',\\quad '), txt.join(', '), 'The eigenvalues add up to the trace, as they must.', checks, [], 'Characteristic polynomial')
}
