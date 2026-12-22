/** Exact arithmetic on fractions of big integers. A second, independent route to every rational answer. */
import { unwrap } from './print.ts'
import type { Node } from './print.ts'

export interface Rat { n: bigint; d: bigint }
class NotRational extends Error {}
const no = (): never => { throw new NotRational('not rational') }

const abs = (a: bigint) => (a < 0n ? -a : a)
export const gcd = (a: bigint, b: bigint): bigint => { a = abs(a); b = abs(b); while (b) [a, b] = [b, a % b]; return a }
export function rat(n: bigint | number, d: bigint | number = 1n): Rat {
  let a = BigInt(n)
  let b = BigInt(d)
  if (b === 0n) no()
  if (b < 0n) { a = -a; b = -b }
  const g = gcd(a, b) || 1n
  return { n: a / g, d: b / g }
}
export const add = (a: Rat, b: Rat) => rat(a.n * b.d + b.n * a.d, a.d * b.d)
export const sub = (a: Rat, b: Rat) => rat(a.n * b.d - b.n * a.d, a.d * b.d)
export const mul = (a: Rat, b: Rat) => rat(a.n * b.n, a.d * b.d)
export const div = (a: Rat, b: Rat) => rat(a.n * b.d, a.d * b.n)
export const neg = (a: Rat): Rat => ({ n: -a.n, d: a.d })
export const isZero = (a: Rat) => a.n === 0n
export const eq = (a: Rat, b: Rat) => a.n === b.n && a.d === b.d
export const cmp = (a: Rat, b: Rat) => { const x = a.n * b.d - b.n * a.d; return x < 0n ? -1 : x > 0n ? 1 : 0 }
export function pow(a: Rat, e: bigint): Rat {
  const k = abs(e)
  const bits = BigInt(Math.max(a.n.toString(2).length, a.d.toString(2).length))
  if (k > 20000n || bits * k > 60000n) no()
  return e < 0n ? rat(a.d ** k, a.n ** k) : { n: a.n ** k, d: a.d ** k }
}
export const toNumber = (a: Rat): number => {
  const direct = Number(a.n) / Number(a.d)
  return Number.isFinite(direct) ? direct : Number(ratToDecimal(a, 20))
}

/** Exact fraction of a decimal literal such as "-1.25e-3". */
export function fromDecimal(s: string): Rat {
  const m = s.match(/^(-?)(\d*)\.?(\d*)(?:e([+-]?\d+))?$/i)
  if (!m) return no()
  const e = Number(m[4] ?? 0)
  if (Math.abs(e) > 2000) no()
  const digits = BigInt((m[2] + m[3]) || '0') * (m[1] ? -1n : 1n)
  const shift = e - m[3].length
  return shift >= 0 ? rat(digits * 10n ** BigInt(shift)) : rat(digits, 10n ** BigInt(-shift))
}

const integer = (r: Rat): bigint => (r.d === 1n ? r.n : no())

/** Evaluates a tree exactly, or throws as soon as it meets anything irrational. */
export function evalRational(node: Node): Rat {
  const n = unwrap(node)
  switch (n.type) {
    case 'ConstantNode': return fromDecimal(n.value.toFixed ? (typeof n.value === 'number' ? String(n.value) : n.value.toFixed()) : String(n.value))
    case 'FunctionNode': {
      const f: string = n.fn.name
      if (!['factorial', 'percent', 'percentOf', 'abs', 'combinations', 'permutations', 'gcd', 'lcm', 'floor', 'ceil', 'min', 'max', 'mean', 'sqrt', 'sign'].includes(f)) return no()
      const a: Rat[] = n.args.map(evalRational)
      switch (f) {
        case 'percent': return div(a[0], rat(100))
        case 'percentOf': return div(mul(a[0], a[1]), rat(100))
        case 'abs': return { n: abs(a[0].n), d: a[0].d }
        case 'sign': return rat(a[0].n > 0n ? 1 : a[0].n < 0n ? -1 : 0)
        case 'floor': return rat(floor(a[0]))
        case 'ceil': return rat(-floor(neg(a[0])))
        case 'min': return a.reduce((x, y) => (cmp(x, y) <= 0 ? x : y))
        case 'max': return a.reduce((x, y) => (cmp(x, y) >= 0 ? x : y))
        case 'mean': return div(a.reduce(add), rat(a.length))
        case 'gcd': return rat(a.map(integer).reduce(gcd))
        case 'lcm': return rat(a.map(integer).reduce((x, y) => abs(x * y) / (gcd(x, y) || 1n)))
        case 'sqrt': {
          if (a[0].n < 0n) return no()
          const p = isqrt(a[0].n)
          const q = isqrt(a[0].d)
          return p * p === a[0].n && q * q === a[0].d ? rat(p, q) : no()
        }
        case 'factorial': {
          const k = integer(a[0])
          if (k < 0n || k > 3000n) return no()
          return rat(range(1n, k))
        }
        case 'permutations':
        case 'combinations': {
          const [N, K] = a.map(integer)
          if (N < 0n || K < 0n || N > 10000n) return no()
          if (K > N) return rat(0)
          const top = range(N - K + 1n, N)
          return rat(f === 'permutations' ? top : top / range(1n, K))
        }
      }
      return no()
    }
    case 'OperatorNode': {
      const a: Rat[] = n.args.map(evalRational)
      switch (n.fn) {
        case 'unaryMinus': return neg(a[0])
        case 'unaryPlus': return a[0]
        case 'add': return add(a[0], a[1])
        case 'subtract': return sub(a[0], a[1])
        case 'multiply': return mul(a[0], a[1])
        case 'divide': return div(a[0], a[1])
        case 'mod': return sub(a[0], mul(a[1], rat(floor(div(a[0], a[1])))))
        case 'pow': return pow(a[0], integer(a[1]))
      }
      return no()
    }
    default: return no()
  }
}

function range(a: bigint, b: bigint): bigint {
  if (a > b) return 1n
  if (b - a < 8n) { let r = a; for (let k = a + 1n; k <= b; k++) r *= k; return r }
  const mid = (a + b) / 2n
  return range(a, mid) * range(mid + 1n, b)
}
const floor = (r: Rat): bigint => { const q = r.n / r.d; return r.n < 0n && q * r.d !== r.n ? q - 1n : q }
export function isqrt(n: bigint): bigint {
  if (n < 2n) return n
  let x = 1n << BigInt((n.toString(2).length + 1) >> 1)
  for (;;) { const y = (x + n / x) >> 1n; if (y >= x) return x; x = y }
}

export const ratToText = (r: Rat) => (r.d === 1n ? r.n.toString() : `${r.n}/${r.d}`)
export const ratToLatex = (r: Rat) => (r.d === 1n ? r.n.toString() : `${r.n < 0n ? '-' : ''}\\frac{${abs(r.n)}}{${r.d}}`)
export function ratToDecimal(r: Rat, digits: number): string {
  if (r.n === 0n) return '0'
  const s = r.n < 0n ? '-' : ''
  const lead = abs(r.n).toString().length - r.d.toString().length
  const shift = BigInt(Math.max(0, digits - lead + 2))
  return `${s}${(abs(r.n) * 10n ** shift) / r.d}e-${shift}`
}
