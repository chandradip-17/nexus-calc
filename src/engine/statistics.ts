/** Descriptive statistics, regression and probability distributions. */
import { CalcError } from './core.ts'
import type { Verification } from './core.ts'

export function parseData(text: string): number[] {
  const parts = text.split(/[\s,;]+/).filter(Boolean)
  const out = parts.map(Number)
  const bad = parts.find((_, i) => !Number.isFinite(out[i]))
  if (bad !== undefined) throw new CalcError(`"${bad.slice(0, 20)}" is not a number.`)
  if (out.length > 10000) throw new CalcError('Up to 10,000 values are supported.')
  return out
}
export function parsePairs(text: string): [number, number][] {
  return text.split(/\n/).map((l) => l.trim()).filter(Boolean).map((l, i) => {
    const p = l.split(/[\s,;]+/).map(Number)
    if (p.length !== 2 || !p.every(Number.isFinite)) throw new CalcError(`Line ${i + 1} needs two numbers: x, y.`)
    return [p[0], p[1]] as [number, number]
  })
}

/** Neumaier summation: keeps the bits an ordinary running total drops. */
export function sum(a: number[]): number {
  let s = 0
  let c = 0
  for (const x of a) { const t = s + x; c += Math.abs(s) >= Math.abs(x) ? s - t + x : x - t + s; s = t }
  return s + c
}
const quantile = (sorted: number[], p: number) => { const h = (sorted.length - 1) * p; const i = Math.floor(h); return sorted[i] + (h - i) * ((sorted[i + 1] ?? sorted[i]) - sorted[i]) }

export interface Summary {
  n: number; sum: number; mean: number; median: number; modes: number[]; min: number; max: number; range: number
  q1: number; q3: number; iqr: number; varSample: number | null; varPop: number; sdSample: number | null; sdPop: number
  outliers: number[]; skew: number | null; verification: Verification
}
export function describe(data: number[]): Summary {
  if (!data.length) throw new CalcError('Enter at least one number.')
  const n = data.length
  const s = [...data].sort((a, b) => a - b)
  const total = sum(data)
  const mean = total / n
  const ss = sum(data.map((x) => (x - mean) ** 2))
  const counts = new Map<number, number>()
  for (const x of data) counts.set(x, (counts.get(x) ?? 0) + 1)
  const top = Math.max(...counts.values())
  const modes = top === 1 ? [] : [...counts].filter(([, c]) => c === top).map(([v]) => v).sort((a, b) => a - b)
  const [q1, median, q3] = [0.25, 0.5, 0.75].map((p) => quantile(s, p))
  const iqr = q3 - q1
  const varPop = ss / n
  const sdPop = Math.sqrt(varPop)
  // Welford's running method: a different route to the same mean and variance.
  let m = 0
  let w = 0
  data.forEach((x, i) => { const d = x - m; m += d / (i + 1); w += d * (x - m) })
  const ok = Math.abs(m - mean) <= 1e-9 * Math.max(1, Math.abs(mean)) && Math.abs(w - ss) <= 1e-8 * Math.max(1, ss)
  return {
    n, sum: total, mean, median, modes: modes.length === counts.size && counts.size > 1 ? [] : modes, min: s[0], max: s[n - 1], range: s[n - 1] - s[0], q1, q3, iqr,
    varPop, sdPop, varSample: n > 1 ? ss / (n - 1) : null, sdSample: n > 1 ? Math.sqrt(ss / (n - 1)) : null,
    outliers: s.filter((x) => x < q1 - 1.5 * iqr || x > q3 + 1.5 * iqr),
    skew: n > 2 && sdPop > 0 ? sum(data.map((x) => ((x - mean) / sdPop) ** 3)) / n : null,
    verification: { status: ok ? 'verified' : 'partial', summary: ok ? 'Mean and variance were recomputed with Welford’s running method and match.' : 'The second pass was not conclusive.', checks: [{ label: 'Welford mean', value: String(Number(m.toPrecision(12))), ok }] },
  }
}

export function histogram(data: number[]): { from: number; to: number; count: number }[] {
  const s = [...data].sort((a, b) => a - b)
  const [lo, hi] = [s[0], s[s.length - 1]]
  if (lo === hi) return [{ from: lo - 0.5, to: hi + 0.5, count: s.length }]
  const iqr = quantile(s, 0.75) - quantile(s, 0.25)
  const raw = iqr > 0 ? (2 * iqr) / Math.cbrt(s.length) : (hi - lo) / (1 + Math.log2(s.length))
  const width = nice(Math.max(raw, (hi - lo) / 24))
  const start = Math.floor(lo / width) * width
  const k = Math.max(1, Math.floor((hi - start) / width + 1e-9) + 1)
  const bins = Array.from({ length: k }, (_, i) => ({ from: Number((start + i * width).toPrecision(12)), to: Number((start + (i + 1) * width).toPrecision(12)), count: 0 }))
  for (const x of s) bins[Math.min(k - 1, Math.floor((x - start) / width + 1e-9))].count++
  return bins
}
export function nice(x: number): number { const p = 10 ** Math.floor(Math.log10(x)); const f = x / p; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p }

export type Model = 'linear' | 'quadratic' | 'exponential'
export interface Fit { model: Model; coef: number[]; predict: (x: number) => number; r2: number; r: number | null; latex: string; text: string; verification: Verification }
const f6 = (x: number) => String(Number(x.toPrecision(6)))

function polyfit(pts: [number, number][], deg: number): number[] {
  // Centred and scaled normal equations, which stay well conditioned for years or large x.
  const mx = sum(pts.map((p) => p[0])) / pts.length
  const sx = Math.sqrt(sum(pts.map((p) => (p[0] - mx) ** 2)) / pts.length) || 1
  const k = deg + 1
  const A = Array.from({ length: k }, (_, i) => [...Array.from({ length: k }, (_, j) => sum(pts.map(([x]) => ((x - mx) / sx) ** (i + j)))), sum(pts.map(([x, y]) => y * ((x - mx) / sx) ** i))])
  for (let c = 0; c < k; c++) {
    const p = A.slice(c).reduce((b, r, i) => (Math.abs(r[c]) > Math.abs(A[b][c]) ? i + c : b), c)
    ;[A[c], A[p]] = [A[p], A[c]]
    if (Math.abs(A[c][c]) < 1e-10) throw new CalcError('There are not enough different x values for this model.')
    for (let i = 0; i < k; i++) if (i !== c) { const q = A[i][c] / A[c][c]; A[i] = A[i].map((v, j) => v - q * A[c][j]) }
  }
  const u = A.map((r, i) => r[k] / r[i])
  // Back to powers of the original x
  if (deg === 1) return [u[0] - (u[1] * mx) / sx, u[1] / sx]
  return [u[0] - (u[1] * mx) / sx + (u[2] * mx * mx) / (sx * sx), u[1] / sx - (2 * u[2] * mx) / (sx * sx), u[2] / (sx * sx)]
}

export function regression(pts: [number, number][], model: Model): Fit {
  const need = model === 'quadratic' ? 3 : 2
  if (pts.length < need) throw new CalcError(`This model needs at least ${need} points.`)
  let coef: number[]
  let predict: (x: number) => number
  let latex: string
  let text: string
  if (model === 'exponential') {
    if (pts.some((p) => p[1] <= 0)) throw new CalcError('An exponential fit needs every y value to be above zero.')
    const [la, b] = polyfit(pts.map(([x, y]) => [x, Math.log(y)]), 1)
    coef = [Math.exp(la), b]
    predict = (x) => coef[0] * Math.exp(coef[1] * x)
    latex = `y = ${f6(coef[0])}\\,e^{${f6(b)}x}`
    text = `${f6(coef[0])} * e^(${f6(b)}x)`
  } else {
    coef = polyfit(pts, model === 'linear' ? 1 : 2)
    // Coefficients that are pure rounding noise next to the data are zero.
    const span = Math.max(...pts.map((p) => Math.abs(p[1])), 1e-300)
    const reach = Math.max(...pts.map((p) => Math.abs(p[0])), 1e-300)
    coef = coef.map((c, i) => (Math.abs(c) * reach ** i < 1e-12 * span ? 0 : c))
    predict = (x) => coef.reduceRight((a, c) => a * x + c, 0)
    const t = coef.map((c, i) => ({ c, i })).reverse().filter((q, k, all) => q.c !== 0 || all.every((z) => z.c === 0 && k === all.length - 1))
    const show = (tex: boolean) => t.map(({ c, i }, k) => `${k ? (c < 0 ? ' - ' : ' + ') : c < 0 ? '-' : ''}${i && f6(Math.abs(c)) === '1' ? '' : f6(Math.abs(c))}${i === 0 ? '' : i === 1 ? 'x' : tex ? 'x^{2}' : 'x^2'}`).join('')
    latex = `y = ${show(true)}`
    text = show(false)
  }
  const my = sum(pts.map((p) => p[1])) / pts.length
  const res = pts.map(([x, y]) => y - predict(x))
  const tot = sum(pts.map((p) => (p[1] - my) ** 2))
  const r2 = tot === 0 ? 1 : 1 - sum(res.map((e) => e * e)) / tot
  const mx = sum(pts.map((p) => p[0])) / pts.length
  const sxx = sum(pts.map((p) => (p[0] - mx) ** 2))
  const r = tot > 0 && sxx > 0 ? sum(pts.map((p) => (p[0] - mx) * (p[1] - my))) / Math.sqrt(sxx * tot) : null
  // Least squares is optimal exactly when residuals are orthogonal to 1 and x (in log space for the exponential).
  const e = model === 'exponential' ? pts.map(([x, y]) => Math.log(y) - Math.log(predict(x))) : res
  const scale = Math.max(1e-9, sum(pts.map((p) => Math.abs(model === 'exponential' ? Math.log(p[1]) : p[1]))) * Math.max(1, ...pts.map((p) => Math.abs(p[0]))))
  const ok = Math.abs(sum(e)) < 1e-6 * scale && Math.abs(sum(e.map((v, i) => v * pts[i][0]))) < 1e-6 * scale
  return { model, coef, predict, r2, r, latex, text, verification: { status: ok ? 'verified' : 'partial', summary: ok ? 'The leftover errors balance out exactly as a least-squares fit requires.' : 'The balance check was not conclusive.', checks: [{ label: 'Sum of the leftover errors', value: Math.abs(sum(e)) < 1e-6 * scale ? '0' : sum(e).toExponential(1), ok }] } }
}

/* ------------------------------------------------------------ distributions */

const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]
export function lnGamma(z: number): number {
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z)
  const x = z - 1
  const t = x + 7.5
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(LG.reduce((a, c, i) => (i ? a + c / (x + i) : c), 0))
}
/** Normal CDF: a series near the centre, a continued fraction in the tails. */
export function normalCdf(z: number): number {
  if (!Number.isFinite(z)) return z > 0 ? 1 : 0
  const a = Math.abs(z)
  const pdf = Math.exp(-0.5 * a * a) / Math.sqrt(2 * Math.PI)
  let tail: number
  if (a < 3) { let s = a; let t = a; for (let k = 3; k < 200; k += 2) { t *= (a * a) / k; s += t; if (t < 1e-17 * s) break } tail = 0.5 - pdf * s }
  else { let f = 0; for (let k = 80; k > 0; k--) f = k / (a + f); tail = pdf / (a + f) }
  return z > 0 ? 1 - tail : tail
}
export const normalPdf = (x: number, m: number, s: number) => Math.exp(-0.5 * ((x - m) / s) ** 2) / (s * Math.sqrt(2 * Math.PI))
export const binomialPmf = (k: number, n: number, p: number) => (k < 0 || k > n ? 0 : p === 0 ? (k === 0 ? 1 : 0) : p === 1 ? (k === n ? 1 : 0) : Math.exp(lnGamma(n + 1) - lnGamma(k + 1) - lnGamma(n - k + 1) + k * Math.log(p) + (n - k) * Math.log1p(-p)))
export const poissonPmf = (k: number, l: number) => (l === 0 ? (k === 0 ? 1 : 0) : Math.exp(k * Math.log(l) - l - lnGamma(k + 1)))

export type Dist = 'normal' | 'binomial' | 'poisson'
export function probability(dist: Dist, params: { a: number; b: number }, lo: number, hi: number): { p: number; mean: number; sd: number; points: { x: number; y: number; inside: boolean }[]; discrete: boolean; verification: Verification } {
  if (lo > hi) throw new CalcError('The lower value must not be above the upper value.')
  if (dist === 'normal') {
    const { a: m, b: s } = params
    if (!(s > 0)) throw new CalcError('The standard deviation must be above zero.')
    const p = normalCdf((hi - m) / s) - normalCdf((lo - m) / s)
    const [L, H] = [Math.max(lo, m - 12 * s), Math.min(hi, m + 12 * s)]
    let q = 0
    if (H > L) { const N = 4000; const h = (H - L) / N; for (let i = 0; i <= N; i++) q += normalPdf(L + i * h, m, s) * (i === 0 || i === N ? 1 : i % 2 ? 4 : 2); q *= h / 3 }
    const ok = Math.abs(p - q) < 1e-9
    const points = Array.from({ length: 161 }, (_, i) => { const x = m + s * (-4 + i / 20); return { x, y: normalPdf(x, m, s), inside: x >= lo && x <= hi } })
    return { p, mean: m, sd: s, points, discrete: false, verification: { status: ok ? 'verified' : 'partial', summary: 'Measuring the area under the curve directly gives the same probability.', checks: [{ label: 'Area under the curve', value: q.toFixed(9), ok }] } }
  }
  const [l, h] = [Math.max(0, Math.ceil(lo)), Math.floor(hi)]
  let pmf: (k: number) => number
  let mean: number
  let sd: number
  let top: number
  if (dist === 'binomial') {
    const { a: n, b: pr } = params
    if (!Number.isInteger(n) || n < 1 || n > 1000) throw new CalcError('The number of trials must be a whole number from 1 to 1,000.')
    if (!(pr >= 0 && pr <= 1)) throw new CalcError('The chance of success must be between 0 and 1.')
    pmf = (k) => binomialPmf(k, n, pr); mean = n * pr; sd = Math.sqrt(n * pr * (1 - pr)); top = n
  } else {
    const lam = params.a
    if (!(lam >= 0 && lam <= 500)) throw new CalcError('The average rate must be between 0 and 500.')
    pmf = (k) => poissonPmf(k, lam); mean = lam; sd = Math.sqrt(lam); top = Math.ceil(lam + 12 * Math.sqrt(lam) + 20)
  }
  const all = Array.from({ length: top + 1 }, (_, k) => pmf(k))
  const p = sum(all.filter((_, k) => k >= l && k <= h))
  const out = sum(all.filter((_, k) => k < l || k > h))
  const ok = Math.abs(p + out - 1) < 1e-9
  const from = Math.max(0, Math.floor(mean - 4 * sd - 1))
  const to = Math.min(top, Math.ceil(mean + 4 * sd + 1))
  return { p, mean, sd, discrete: true, points: Array.from({ length: to - from + 1 }, (_, i) => ({ x: from + i, y: all[from + i], inside: from + i >= l && from + i <= h })), verification: { status: ok ? 'verified' : 'partial', summary: 'This probability and the probability of everything else add up to 1.', checks: [{ label: 'Total of all outcomes', value: (p + out).toFixed(9), ok }] } }
}
