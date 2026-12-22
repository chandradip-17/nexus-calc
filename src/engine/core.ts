/**
 * The calculation kernel.
 *
 * Nothing here uses eval(). Input is parsed to a syntax tree, every node is checked against an
 * allow-list, and only then is it evaluated. Each result is computed more than once (64-digit
 * decimal, 96-digit decimal, exact rational, ordinary float) and the agreement is reported.
 */
import { create, parts } from './mathjs.ts'
import type { BigNumber, MathJsInstance } from 'mathjs'
import { normalize } from './normalize.ts'
import { toLatex, toText, unwrap, symbolLatex, numberLatex } from './print.ts'
import type { Node } from './print.ts'
import { evalRational, ratToLatex, ratToText, ratToDecimal } from './rational.ts'
import type { Rat } from './rational.ts'

export type Angle = 'deg' | 'rad'
export class CalcError extends Error {
  position?: number
  constructor(message: string, position?: number) {
    super(message)
    this.name = 'CalcError'
    this.position = position
  }
}

export interface Check { label: string; value: string; ok: boolean }
export interface Verification {
  status: 'verified' | 'partial' | 'unverified'
  /** One plain sentence a non-specialist can read. */
  summary: string
  checks: Check[]
}
export interface EvalResult {
  input: string
  expression: string
  latex: string
  kind: 'real' | 'complex' | 'matrix'
  /** Rounded for reading. */
  text: string
  /** Full-precision, re-parseable. */
  full: string
  resultLatex: string
  exact?: { text: string; latex: string }
  number: number | null
  notes: string[]
  verification: Verification
}
export interface EvalOptions { angle?: Angle; vars?: Record<string, string>; digits?: number }

const MAX_LENGTH = 1000
const MAX_NODES = 400

/** User-facing function name → [internal name, min args, max args]. */
const FUNCTIONS: Record<string, [string, number, number]> = {
  sin: ['sin', 1, 1], cos: ['cos', 1, 1], tan: ['tan', 1, 1], sec: ['sec', 1, 1], csc: ['csc', 1, 1], cot: ['cot', 1, 1],
  asin: ['asin', 1, 1], acos: ['acos', 1, 1], atan: ['atan', 1, 1],
  sinh: ['sinh', 1, 1], cosh: ['cosh', 1, 1], tanh: ['tanh', 1, 1],
  asinh: ['asinh', 1, 1], acosh: ['acosh', 1, 1], atanh: ['atanh', 1, 1],
  ln: ['log', 1, 1], log: ['log10', 1, 2], log2: ['log2', 1, 1], exp: ['exp', 1, 1],
  sqrt: ['sqrt', 1, 1], cbrt: ['cbrt', 1, 1], nthRoot: ['nthRoot', 1, 2], root: ['nthRoot', 1, 2],
  abs: ['abs', 1, 1], floor: ['floor', 1, 1], ceil: ['ceil', 1, 1], round: ['round', 1, 2], sign: ['sign', 1, 1],
  factorial: ['factorial', 1, 1], gamma: ['gamma', 1, 1],
  nCr: ['combinations', 2, 2], nPr: ['permutations', 2, 2], gcd: ['gcd', 2, 20], lcm: ['lcm', 2, 20],
  min: ['min', 1, 100], max: ['max', 1, 100], mean: ['mean', 1, 100], median: ['median', 1, 100],
  re: ['re', 1, 1], im: ['im', 1, 1], conj: ['conj', 1, 1], arg: ['arg', 1, 1],
  det: ['det', 1, 1], inv: ['inv', 1, 1], transpose: ['transpose', 1, 1], trace: ['trace', 1, 1],
  dot: ['dot', 2, 2], cross: ['cross', 2, 2],
}
export const FUNCTION_NAMES = Object.keys(FUNCTIONS)
const LOWER = new Map(FUNCTION_NAMES.map((f) => [f.toLowerCase(), f]))
const CONSTANTS = new Set(['pi', 'e', 'phi', 'tau', 'i', 'Infinity', 'deg'])
const OPERATORS = new Set(['add', 'subtract', 'multiply', 'divide', 'pow', 'unaryMinus', 'unaryPlus', 'factorial', 'mod', 'ctranspose'])
export const isReserved = (name: string) => CONSTANTS.has(name) || LOWER.has(name.toLowerCase()) || name === 'mod' || name === 'of' || name === 'to' || name === 'in'

/* ------------------------------------------------------------------ kernels */

interface Kernel { math: MathJsInstance; setAngle(a: Angle): void }

function makeKernel(precision: number | null): Kernel {
  const math = create(parts, precision ? { number: 'BigNumber', precision } : { number: 'number' }) as MathJsInstance
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const m = math as any
  const big = precision !== null
  let angle: Angle = 'rad'
  const lift = (v: number | string) => (big ? m.bignumber(String(v)) : Number(v))
  const piOver180 = () => m.divide(big ? m.pi : Math.PI, lift(180))
  const tiny = big ? 10 ** -(precision! - 14) : 1e-15
  const isReal = (x: unknown) => typeof x === 'number' || m.isBigNumber(x)
  const zero = (x: unknown) => isReal(x) && Number(x) === 0
  const integer = (x: unknown): x is number => isReal(x) && m.isInteger(x)

  /** Exact values at multiples of 30° so sin(180°) is 0, not 1.2e-16. */
  const SIN30: Record<number, string> = { 0: '0', 30: '0.5', 90: '1', 150: '0.5', 180: '0', 210: '-0.5', 270: '-1', 330: '-0.5' }
  const sine = (x: unknown, shift: 0 | 90): unknown => {
    if (!isReal(x)) {
      if (!m.isComplex(x)) throw new CalcError('Trigonometric functions need a number.')
      const r = angle === 'deg' ? m.multiply(x, Math.PI / 180) : x
      return shift ? m.cos(r) : m.sin(r)
    }
    if (angle === 'deg') {
      const d = m.mod(m.add(x, lift(shift)), lift(360))
      const known = SIN30[Number(d)]
      if (known !== undefined && m.isInteger(d)) return lift(known)
      const r = m.multiply(d, piOver180())
      return m.sin(r)
    }
    if (Math.abs(Number(x)) > 1e15) throw new CalcError('That angle is too large to evaluate reliably.')
    const v = shift ? m.cos(x) : m.sin(x)
    return Math.abs(Number(v)) < tiny ? lift(0) : v
  }
  const sin = (x: unknown) => sine(x, 0)
  const cos = (x: unknown) => sine(x, 90)
  const quotient = (a: unknown, b: unknown, name: string) => {
    if (zero(b)) throw new CalcError(`${name} is undefined at this angle.`)
    return m.divide(a, b)
  }
  const fromRad = (v: unknown) => (angle === 'deg' && isReal(v) ? m.divide(v, piOver180()) : v)
  const whole = (x: unknown, what: string, limit: number) => {
    if (!integer(x) || Number(x) < 0) throw new CalcError(`${what} needs whole numbers that are zero or more.`)
    if (Number(x) > limit) throw new CalcError(`${what} supports values up to ${limit.toLocaleString('en-US')}.`)
    return x
  }

  m.import({
    nx_sin: sin,
    nx_cos: cos,
    nx_tan: (x: unknown) => quotient(sin(x), cos(x), 'Tangent'),
    nx_sec: (x: unknown) => quotient(lift(1), cos(x), 'Secant'),
    nx_csc: (x: unknown) => quotient(lift(1), sin(x), 'Cosecant'),
    nx_cot: (x: unknown) => quotient(cos(x), sin(x), 'Cotangent'),
    nx_asin: (x: unknown) => fromRad(m.asin(x)),
    nx_acos: (x: unknown) => fromRad(m.acos(x)),
    nx_atan: (x: unknown) => fromRad(m.atan(x)),
    nx_arg: (x: unknown) => fromRad(lift(m.arg(m.isBigNumber(x) ? Number(x) : x))),
    nx_log: (x: unknown, b?: unknown) => {
      if (zero(x)) throw new CalcError('The logarithm of zero is undefined.')
      if (b !== undefined && (zero(b) || Number(b) === 1)) throw new CalcError('A logarithm base must be positive and not 1.')
      return b === undefined ? m.log(x) : m.log(x, b)
    },
    nx_log10: (x: unknown) => {
      if (zero(x)) throw new CalcError('The logarithm of zero is undefined.')
      return m.log10(x)
    },
    nx_log2: (x: unknown) => {
      if (zero(x)) throw new CalcError('The logarithm of zero is undefined.')
      return m.log2(x)
    },
    nx_divide: (a: unknown, b: unknown) => {
      if (zero(b)) throw new CalcError('Division by zero is undefined.')
      return m.divide(a, b)
    },
    nx_mod: (a: unknown, b: unknown) => {
      if (zero(b)) throw new CalcError('Division by zero is undefined.')
      return m.mod(a, b)
    },
    nx_pow: (a: unknown, b: unknown) => {
      if (zero(a) && isReal(b) && Number(b) < 0) throw new CalcError('Division by zero is undefined.')
      if (m.isMatrix(a) && Number(b) > 200) throw new CalcError('Matrix powers are supported up to 200.')
      return m.pow(a, b)
    },
    nx_factorial: (x: unknown) => {
      if (!isReal(x)) throw new CalcError('Factorial needs a real number.')
      if (integer(x)) return m.factorial(whole(x, 'Factorial', 3000))
      if (Number(x) < -1 || Number(x) > 170) throw new CalcError('Factorial of a decimal is supported from -1 to 170.')
      return lift(math.gamma(Number(x) + 1))
    },
    nx_gamma: (x: unknown) => {
      if (!isReal(x)) throw new CalcError('Gamma needs a real number.')
      if (Number(x) > 170 || (integer(x) && Number(x) <= 0)) throw new CalcError('Gamma is undefined or too large here.')
      return lift(math.gamma(Number(x)))
    },
    nx_combinations: (n: unknown, k: unknown) => {
      whole(n, 'nCr', 10000); whole(k, 'nCr', 10000)
      return Number(k) > Number(n) ? lift(0) : m.combinations(n, k)
    },
    nx_permutations: (n: unknown, k: unknown) => {
      whole(n, 'nPr', 10000); whole(k, 'nPr', 10000)
      return Number(k) > Number(n) ? lift(0) : m.permutations(n, k)
    },
    nx_percent: (x: unknown) => m.divide(x, lift(100)),
    nx_percentOf: (p: unknown, base: unknown) => m.divide(m.multiply(p, base), lift(100)),
    nx_deg: () => (angle === 'deg' ? lift(1) : piOver180()),
  })
  return { math, setAngle: (a) => { angle = a } }
}

const cache = new Map<string, Kernel>()
const kernel = (key: 'k64' | 'k96' | 'f64'): Kernel => {
  let k = cache.get(key)
  if (!k) cache.set(key, (k = makeKernel(key === 'k64' ? 64 : key === 'k96' ? 96 : null)))
  return k
}
/** The 64-digit instance, for symbolic helpers that need mathjs directly. */
export const big = () => kernel('k64').math
/** Ordinary floating point, for plotting and sampling. */
export const float = () => kernel('f64').math

/* ------------------------------------------------------------------ parsing */

const fn = (math: MathJsInstance, name: string, args: Node[]): Node => new math.FunctionNode(new math.SymbolNode(name), args)

function build(math: MathJsInstance, source: string, vars: Record<string, string>, free: ReadonlySet<string> | 'any', depth: number): Node {
  let tree: Node
  try {
    tree = math.parse(source)
  } catch (e) {
    throw friendlySyntax(e, source)
  }
  let count = 0
  const walk = (n: Node): Node => {
    if (++count > MAX_NODES) throw new CalcError('This expression is too complex. Try splitting it up.')
    switch (n.type) {
      case 'ConstantNode':
        if (typeof n.value === 'string' || typeof n.value === 'boolean' || n.value === null || n.value === undefined) {
          throw new CalcError('Enter an expression to calculate.')
        }
        return n
      case 'ParenthesisNode': return new math.ParenthesisNode(walk(n.content))
      case 'SymbolNode': {
        const name: string = n.name
        if (CONSTANTS.has(name)) return n
        if (free !== 'any' ? free.has(name) : !(name in vars)) return checkName(n, name)
        if (Object.hasOwn(vars, name)) {
          if (depth > 8) throw new CalcError(`The saved value "${name}" refers back to itself.`)
          return new math.ParenthesisNode(build(math, normalize(vars[name]), vars, free, depth + 1))
        }
        if (LOWER.has(name.toLowerCase())) throw new CalcError(`${name} needs a value in brackets, for example ${name}(2).`)
        throw new CalcError(`I don't recognise "${name}". Save it as a variable first, or check the spelling.`)
      }
      case 'ArrayNode': {
        if (n.items.length > 10) throw new CalcError('Matrices are supported up to 10 × 10.')
        return new math.ArrayNode(n.items.map(walk))
      }
      case 'FunctionNode': {
        const raw: string = n.fn?.name
        const known = LOWER.get(String(raw).toLowerCase())
        if (!known) {
          // x(x+1) and pi(3) are products, not calls.
          const isValue = CONSTANTS.has(raw) || Object.hasOwn(vars, raw) || (free === 'any' ? /^[a-zA-Z]$/.test(raw) : free.has(raw))
          if (isValue && n.args.length === 1) {
            return new math.OperatorNode('*', 'multiply', [walk(new math.SymbolNode(raw)), new math.ParenthesisNode(walk(n.args[0]))], true)
          }
          throw new CalcError(`"${raw}" is not a function I know.`)
        }
        const [name, min, max] = FUNCTIONS[known]
        if (n.args.length < min || n.args.length > max) {
          throw new CalcError(min === max ? `${known} takes ${min} value${min > 1 ? 's' : ''}.` : `${known} takes ${min} to ${max} values.`)
        }
        const args = n.args.map(walk)
        if (known === 'log' && args.length === 2) return fn(math, 'log', args)
        return fn(math, name, args)
      }
      case 'OperatorNode': {
        if (!OPERATORS.has(n.fn)) throw new CalcError(`The operator "${n.op}" is not supported here.`)
        if (n.fn === 'ctranspose') return fn(math, 'percent', [walk(n.args[0])])
        if (n.fn === 'factorial') return fn(math, 'factorial', [walk(n.args[0])])
        const args = n.args.map(walk)
        // 200 + 10% means 200 plus ten percent of 200.
        if ((n.fn === 'add' || n.fn === 'subtract') && args[1].type === 'FunctionNode' && args[1].fn.name === 'percent') {
          args[1] = fn(math, 'percentOf', [args[1].args[0], args[0]])
        }
        return new math.OperatorNode(n.op, n.fn, args, n.implicit)
      }
      default:
        throw new CalcError('That kind of input is not supported in a calculation.')
    }
  }
  return walk(tree)
}

function checkName(n: Node, name: string): Node {
  if (LOWER.has(name.toLowerCase())) throw new CalcError(`${name} needs a value in brackets, for example ${name}(2).`)
  if (name.length > 1 && !/^[a-zA-Z]+_?\d*$/.test(name)) throw new CalcError(`"${name}" is not a valid name.`)
  return n
}

function friendlySyntax(e: unknown, source: string): CalcError {
  const err = e as { message?: string; char?: number }
  const msg = err.message ?? ''
  const opens = (source.match(/[([]/g) ?? []).length
  const closes = (source.match(/[)\]]/g) ?? []).length
  if (opens > closes) return new CalcError('A closing bracket is missing.', err.char)
  if (closes > opens) return new CalcError('There is a closing bracket without a matching opening one.', err.char)
  if (/Unexpected end/i.test(msg)) return new CalcError('The expression looks unfinished.', err.char)
  if (/Value expected/i.test(msg)) return new CalcError('A number is missing next to an operator.', err.char)
  return new CalcError('I could not read that expression. Check for a stray symbol.', err.char)
}

function prepare(input: string): string {
  if (typeof input !== 'string' || !input.trim()) throw new CalcError('Enter an expression to calculate.')
  if (input.length > MAX_LENGTH) throw new CalcError(`Expressions can be up to ${MAX_LENGTH} characters.`)
  try {
    return normalize(input)
  } catch (e) {
    throw new CalcError((e as Error).message)
  }
}

/** Parses to a validated tree. `free` lists symbols allowed to stay unknown; 'any' allows all. */
export function parse(input: string, opts: { vars?: Record<string, string>; free?: string[] | 'any'; using?: 'k64' | 'f64' } = {}): Node {
  const free = opts.free === 'any' ? 'any' : new Set(opts.free ?? [])
  return build(kernel(opts.using ?? 'k64').math, prepare(input), opts.vars ?? {}, free, 0)
}

export function freeSymbols(node: Node): string[] {
  const out = new Set<string>()
  node.traverse((n: Node, path: string) => {
    if (n.type === 'SymbolNode' && path !== 'fn' && !CONSTANTS.has(n.name)) out.add(n.name)
  })
  return [...out].sort()
}

/* --------------------------------------------------------------- evaluation */

const WRAPPED = new Set(['sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'asin', 'acos', 'atan', 'arg', 'log', 'log10', 'log2', 'factorial', 'gamma', 'combinations', 'permutations', 'percent', 'percentOf'])
const WRAPPED_OPS: Record<string, string> = { divide: 'nx_divide', mod: 'nx_mod', pow: 'nx_pow' }

/** Rebuilds a canonical tree on another kernel, pointing at the guarded functions. */
function lower(math: MathJsInstance, n: Node): Node {
  switch (n.type) {
    case 'ParenthesisNode': return lower(math, n.content)
    case 'ConstantNode': {
      const v = String(n.value)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const isBig = (math.config({}) as any).number === 'BigNumber'
      return new math.ConstantNode((isBig ? math.bignumber(v) : Number(v)) as never)
    }
    case 'SymbolNode': return n.name === 'deg' ? fn(math, 'nx_deg', []) : new math.SymbolNode(n.name)
    case 'ArrayNode': return new math.ArrayNode(n.items.map((x: Node) => lower(math, x)))
    case 'FunctionNode': return fn(math, WRAPPED.has(n.fn.name) ? `nx_${n.fn.name}` : n.fn.name, n.args.map((a: Node) => lower(math, a)))
    case 'OperatorNode': {
      const args = n.args.map((a: Node) => lower(math, a))
      return WRAPPED_OPS[n.fn] ? fn(math, WRAPPED_OPS[n.fn], args) : new math.OperatorNode(n.op, n.fn, args)
    }
    default: throw new CalcError('That kind of input is not supported in a calculation.')
  }
}

type Compiled = (scope?: Record<string, unknown>) => unknown
export function compile(node: Node, using: 'k64' | 'k96' | 'f64', angle: Angle): Compiled {
  const k = kernel(using)
  const code = lower(k.math, node).compile()
  return (scope = {}) => {
    k.setAngle(angle)
    return code.evaluate(scope)
  }
}

/** A plain number → number function. Returns NaN wherever the expression is undefined or complex. */
export function toFunction(node: Node, variable: string, params: Record<string, number> = {}, angle: Angle = 'rad'): (x: number) => number {
  const run = compile(node, 'f64', angle)
  const scope: Record<string, unknown> = { ...params }
  return (x) => {
    scope[variable] = x
    try {
      const v = run(scope)
      return typeof v === 'number' ? v : NaN
    } catch {
      return NaN
    }
  }
}

/** High-precision value of a real expression, or null when undefined there. */
export function bigValue(node: Node, scope: Record<string, BigNumber> = {}, angle: Angle = 'rad'): BigNumber | null {
  try {
    const v = compile(node, 'k64', angle)(scope)
    return big().isBigNumber(v) && v.isFinite() ? v : typeof v === 'number' && Number.isFinite(v) ? big().bignumber(String(v)) as BigNumber : null
  } catch {
    return null
  }
}

function friendlyRuntime(e: unknown): CalcError {
  if (e instanceof CalcError) return e
  const msg = (e as Error)?.message ?? ''
  if (/dimension|size/i.test(msg)) return new CalcError('The matrix sizes do not fit this operation.')
  if (/singular|determinant is zero/i.test(msg)) return new CalcError('This matrix has no inverse because its determinant is zero.')
  if (/square/i.test(msg)) return new CalcError('This operation needs a square matrix.')
  if (/type|convert/i.test(msg)) return new CalcError('Those values cannot be combined with this operation.')
  return new CalcError('This expression could not be evaluated.')
}

export function formatBig(v: BigNumber, digits = 12): string {
  const d = v.toSignificantDigits(digits)
  if (d.isZero()) return '0'
  const e = d.e
  if (e >= 15 || e < -7) return d.toExponential().replace('e+', 'e')
  return d.toFixed()
}

export { group } from './group.ts'

const formatComplex = (re: number, im: number, digits: number): string => {
  const scale = Math.max(Math.abs(re), Math.abs(im))
  const f = (x: number) => String(Number((Math.abs(x) < scale * 1e-14 ? 0 : x).toPrecision(Math.min(digits, 14))))
  const a = f(re)
  const b = f(im)
  if (b === '0') return a
  const mag = b.replace('-', '')
  const imag = mag === '1' ? 'i' : `${mag}i`
  if (a === '0') return b.startsWith('-') ? `-${imag}` : imag
  return `${a} ${b.startsWith('-') ? '-' : '+'} ${imag}`
}

/** Digits on which two values agree. */
function agreement(a: BigNumber, b: BigNumber): number {
  if (a.eq(b)) return 64
  const scale = a.abs().gt(b.abs()) ? a.abs() : b.abs()
  const rel = a.minus(b).abs().div(scale)
  return Math.max(0, Math.floor(-Number(rel.logarithm(10))))
}

/** Recognises 64-digit values that are really k·√n / m, or a rational multiple of π. */
export function identify(v: BigNumber): { text: string; latex: string } | null {
  const B = big()
  const abs = v.abs()
  if (abs.isZero() || abs.gt(1e9) || abs.lt(1e-9)) return null
  const sign = v.isNegative() ? '-' : ''
  const rational = (x: BigNumber, maxDen: number): [bigint, bigint] | null => {
    let [h0, h1, k0, k1] = [0n, 1n, 1n, 0n]
    let r = x
    for (let i = 0; i < 40; i++) {
      const a = r.floor()
      const ai = BigInt(a.toFixed(0))
      ;[h0, h1] = [h1, ai * h1 + h0]
      ;[k0, k1] = [k1, ai * k1 + k0]
      if (k1 > BigInt(maxDen)) return null
      const err = x.minus((B.bignumber(h1.toString()) as BigNumber).div(k1.toString())).abs()
      if (err.lt((x.gt(1) ? x : B.bignumber(1) as BigNumber).times('1e-48'))) return [h1, k1]
      const f = r.minus(a)
      if (f.isZero()) return [h1, k1]
      r = (B.bignumber(1) as BigNumber).div(f)
    }
    return null
  }
  const frac = (n: bigint, d: bigint, symT: string, symL: string) => {
    const nT = n === 1n ? symT : `${n}${symT}`
    const nL = n === 1n ? symL : `${n}${symL}`
    return d === 1n ? { text: sign + nT, latex: sign + nL } : { text: `${sign}${nT}/${d}`, latex: `${sign}\\frac{${nL}}{${d}}` }
  }
  const plain = rational(abs, 100000)
  if (plain) return { text: sign + (plain[1] === 1n ? `${plain[0]}` : `${plain[0]}/${plain[1]}`), latex: sign + (plain[1] === 1n ? `${plain[0]}` : `\\frac{${plain[0]}}{${plain[1]}}`) }
  const overPi = rational(abs.div(B.bignumber('3.14159265358979323846264338327950288419716939937510582097494459') as BigNumber), 5000)
  if (overPi) return frac(overPi[0], overPi[1], 'π', '\\pi')
  const sq = rational(abs.times(abs), 100000)
  if (sq) {
    // √(p/q) = √(pq)/q, then pull square factors out of pq
    const pq = sq[0] * sq[1]
    if (pq < 10n ** 12n) {
      let inner = pq
      let outer = 1n
      for (let k = 2n; k * k <= inner && k < 100000n; k++) while (inner % (k * k) === 0n) { inner /= k * k; outer *= k }
      let d = sq[1]
      const g = gcd(outer, d)
      outer /= g
      d /= g
      if (inner !== 1n) return frac(outer, d, `√${inner}`, `\\sqrt{${inner}}`)
    }
  }
  const pi2 = rational(abs.div(B.bignumber('9.8696044010893586188344909998761511353136994072407906264133493762') as BigNumber), 5000)
  if (pi2) return frac(pi2[0], pi2[1], 'π²', '\\pi^{2}')
  return null
}
const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? a : gcd(b, a % b))

export function evaluate(input: string, opts: EvalOptions = {}): EvalResult {
  const angle = opts.angle ?? 'rad'
  const digits = opts.digits ?? 12
  const node = parse(input, { vars: opts.vars })
  const notes: string[] = []
  let v: unknown
  try {
    v = compile(node, 'k64', angle)()
  } catch (e) {
    throw friendlyRuntime(e)
  }
  const base = { input, expression: toText(node), latex: toLatex(node), notes }
  const B = big()

  if (B.isMatrix(v) || Array.isArray(v)) {
    const rows = (B.isMatrix(v) ? v.toArray() : v) as unknown[]
    if (rows.flat(3).some((c) => !Number.isFinite(Number(c)) && !B.isComplex(c))) throw new CalcError('This matrix has no inverse because its determinant is zero.')
    const cell = (c: unknown): string => (B.isBigNumber(c) ? formatBig(c, digits) : B.isComplex(c) ? formatComplex(c.re, c.im, digits) : String(c))
    const is2d = Array.isArray(rows[0])
    const text = is2d ? `[${(rows as unknown[][]).map((r) => `[${r.map(cell).join(', ')}]`).join(', ')}]` : `[${rows.map(cell).join(', ')}]`
    const latex = `\\begin{bmatrix}${is2d ? (rows as unknown[][]).map((r) => r.map((c) => numberLatex(cell(c))).join(' & ')).join(' \\\\ ') : rows.map((c) => numberLatex(cell(c))).join(' & ')}\\end{bmatrix}`
    let ok = false
    try {
      const w = compile(node, 'f64', angle)() as { toArray?: () => unknown }
      const flat = (x: unknown): number[] => (Array.isArray(x) ? x.flatMap(flat) : [Number(x)])
      const a = flat(rows)
      const b = flat(w.toArray ? w.toArray() : w)
      ok = a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= 1e-9 * Math.max(1, Math.abs(x)))
    } catch { /* reported below */ }
    return {
      ...base, kind: 'matrix', text, full: text, resultLatex: latex, number: null,
      verification: {
        status: ok ? 'verified' : 'partial',
        summary: ok ? 'Two separate arithmetic systems gave the same matrix.' : 'Computed once in 64-digit arithmetic. The second pass was not conclusive.',
        checks: [{ label: 'Second pass in floating point', value: ok ? 'Matches' : 'Inconclusive', ok }],
      },
    }
  }

  if (B.isComplex(v)) {
    const c = v as { re: number; im: number }
    if (!Number.isFinite(c.re) || !Number.isFinite(c.im)) throw new CalcError('This result is too large or undefined.')
    const text = formatComplex(c.re, c.im, digits)
    if (!text.includes('i')) return realResult(node, B.bignumber(c.re.toPrecision(15)) as BigNumber, angle, digits, base, true)
    const r = Math.hypot(c.re, c.im)
    const th = Math.atan2(c.im, c.re)
    notes.push(`This is a complex number. Its size is ${Number(r.toPrecision(10))} and its angle is ${angle === 'deg' ? `${Number(((th * 180) / Math.PI).toPrecision(10))}°` : `${Number(th.toPrecision(10))} rad`}.`)
    let ok = false
    try {
      const w = float().complex(compile(node, 'f64', angle)() as never)
      ok = Math.hypot(w.re - c.re, w.im - c.im) <= 1e-10 * Math.max(1, r)
    } catch { /* reported below */ }
    return {
      ...base, kind: 'complex', text, full: text.replace(/ /g, ''), resultLatex: numberLatex(text), number: null,
      verification: {
        status: ok ? 'verified' : 'partial',
        summary: ok ? 'Two separate evaluations gave the same complex number.' : 'Complex results use about 15 digits, and the second pass was not conclusive.',
        checks: [{ label: 'Second evaluation', value: ok ? 'Matches' : 'Inconclusive', ok }],
      },
    }
  }

  if (typeof v === 'number') v = B.bignumber(String(v))
  if (!B.isBigNumber(v)) throw new CalcError('This expression does not produce a number.')
  if (v.isNaN()) throw new CalcError('This result is undefined.')
  if (!v.isFinite()) throw new CalcError('This result is too large to represent.')
  return realResult(node, v, angle, digits, base, false)
}

function realResult(
  node: Node, value: BigNumber, angle: Angle, digits: number,
  base: Pick<EvalResult, 'input' | 'expression' | 'latex' | 'notes'>, lowPrecision: boolean,
): EvalResult {
  const B = big()
  let v = value
  const checks: Check[] = []

  let rat: Rat | null = null
  try { rat = evalRational(node) } catch { /* not a rational expression */ }

  // Same expression with half as many digits again: rounding noise moves, true digits do not.
  let agree = -1
  if (!lowPrecision) {
    try {
      const w = compile(node, 'k96', angle)()
      const wide = B.bignumber(String(w)) as BigNumber
      if (!v.isZero() && wide.abs().lt(v.abs().times('1e-20'))) {
        v = B.bignumber(0) as BigNumber
        agree = 64
      } else agree = agreement(v, wide)
    } catch { /* leaves agree at -1 */ }
    if (agree >= 0) checks.push({ label: 'Recomputed with 96 digits', value: agree >= 40 ? 'Agrees to 40+ digits' : `Agrees to ${agree} digits`, ok: agree >= digits })
  }

  let exact: EvalResult['exact']
  if (rat) {
    const dec = B.bignumber(ratToDecimal(rat, 60)) as BigNumber
    const ok = agreement(dec, v) >= Math.min(30, digits + 4) || (dec.isZero() && v.isZero())
    checks.push({ label: 'Exact fraction arithmetic', value: ok ? 'Matches' : 'Differs', ok })
    if (ok) v = dec
    exact = { text: ratToText(rat), latex: ratToLatex(rat) }
  } else if (!lowPrecision) {
    exact = identify(v) ?? undefined
  }

  let f: number | null = null
  try {
    const x = compile(node, 'f64', angle)()
    if (typeof x === 'number') f = x
  } catch { /* some values overflow ordinary floats */ }
  const text = formatBig(v, digits)
  if (f !== null && Number.isFinite(f)) {
    const same = Math.abs(f - Number(v)) <= 1e-9 * Math.max(Math.abs(Number(v)), 1e-300) || (v.isZero() && Math.abs(f) < 1e-12)
    checks.push({ label: 'Ordinary floating point', value: String(f), ok: same })
    if (!same) base.notes.push(`Ordinary floating-point arithmetic gives ${f} here, because rounding errors cancel badly.`)
    else if (String(f) !== text && rat && text.length <= 8 && String(f).length >= 17) base.notes.push(`Many calculators and programming languages give ${f} here.`)
  }
  if (exact && (exact.text === text || exact.text.length > 4000)) exact = undefined

  // The float path is the weakest one, so it informs the note but never decides the verdict.
  const strong = checks.filter((c) => c.label !== 'Ordinary floating point')
  const failed = strong.some((c) => !c.ok)
  const status = failed ? 'unverified' : strong.length ? 'verified' : 'partial'
  const summary = failed
    ? 'Independent methods disagree on this result. Treat it with caution.'
    : rat
      ? 'Exact fractions and high-precision decimals give the same answer.'
      : strong.length
        ? 'Recalculated at a higher precision, with the same answer.'
        : 'Computed to about 15 digits.'
  return {
    ...base, kind: 'real', text, full: v.toSignificantDigits(50).toString(), resultLatex: numberLatex(text),
    exact, number: Number(v), verification: { status, summary, checks },
  }
}

/** Splits "name = expression" when it is an assignment rather than an equation. */
export function assignment(input: string): { name: string; value: string } | null {
  const m = input.match(/^\s*([a-zA-Z]\w*)\s*=\s*([^=]+)$/)
  if (!m) return null
  let free: string[]
  try {
    free = freeSymbols(parse(m[2], { free: 'any' }))
  } catch {
    return null
  }
  if (isReserved(m[1])) {
    if (free.length) return null
    throw new CalcError(`"${m[1]}" is built in, so it cannot be given a new value.`)
  }
  return free.includes(m[1]) ? null : { name: m[1], value: m[2].trim() }
}

export { toLatex, toText, unwrap, symbolLatex, numberLatex }
export type { Node }
