/** Fixed-width integer arithmetic on BigInt. */
import { CalcError } from './core.ts'

export type Base = 2 | 8 | 10 | 16
export type Width = 8 | 16 | 32 | 64
export interface ProgOptions { base: Base; width: Width; signed: boolean }

export const wrap = (v: bigint, o: Pick<ProgOptions, 'width' | 'signed'>) => (o.signed ? BigInt.asIntN(o.width, v) : BigInt.asUintN(o.width, v))
const DIGITS: Record<Base, RegExp> = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^\d+$/, 16: /^[0-9a-f]+$/i }
const PREFIX: Record<Base, string> = { 2: '0b', 8: '0o', 10: '', 16: '0x' }

export function toBase(v: bigint, base: Base, width: Width): string {
  if (base === 10) return v.toString()
  return BigInt.asUintN(width, v).toString(base).toUpperCase()
}
export function groupDigits(s: string, base: Base): string {
  const size = base === 10 || base === 8 ? 3 : 4
  const neg = s.startsWith('-')
  const body = neg ? s.slice(1) : s
  return (neg ? '-' : '') + body.replace(new RegExp(`\\B(?=(?:\\w{${size}})+$)`, 'g'), base === 10 ? ',' : ' ')
}

type Tok = { t: 'num'; v: bigint } | { t: 'op'; v: string }
function tokens(src: string, base: Base): Tok[] {
  const out: Tok[] = []
  let s = src.trim()
  while (s) {
    let m: RegExpMatchArray | null
    if ((m = s.match(/^\s+/))) { s = s.slice(m[0].length); continue }
    if ((m = s.match(/^(<<|>>>?|[()+\-*/%&|^~×÷−])/))) {
      const alias: Record<string, string> = { '&': 'AND', '|': 'OR', '^': 'XOR', '~': 'NOT', '×': '*', '÷': '/', '−': '-' }
      out.push({ t: 'op', v: alias[m[0]] ?? m[0] }); s = s.slice(m[0].length); continue
    }
    if ((m = s.match(/^(AND|OR|XOR|NOT|NAND|NOR)\b/i))) { out.push({ t: 'op', v: m[0].toUpperCase() }); s = s.slice(m[0].length); continue }
    if ((m = s.match(/^0x([0-9a-f]+)|^0b([01]+)(?![0-9a-f])|^0o([0-7]+)/i)) && !(base === 16 && /^0b/i.test(m[0]))) { out.push({ t: 'num', v: BigInt(m[0].toLowerCase()) }); s = s.slice(m[0].length); continue }
    if ((m = s.match(/^[0-9a-z_]+/i))) {
      const w = m[0].replace(/_/g, '')
      if (!DIGITS[base].test(w)) throw new CalcError(`"${m[0]}" is not a valid ${({ 2: 'binary', 8: 'octal', 10: 'decimal', 16: 'hexadecimal' } as const)[base]} number.`)
      out.push({ t: 'num', v: BigInt(PREFIX[base] + w) }); s = s.slice(m[0].length); continue
    }
    throw new CalcError(`"${s[0]}" is not supported in programmer mode.`)
  }
  return out
}

/** C-like precedence: NOT, × ÷ %, + -, shifts, AND, XOR, OR. */
const LEVELS = [['OR', 'NOR'], ['XOR'], ['AND', 'NAND'], ['<<', '>>', '>>>'], ['+', '-'], ['*', '/', '%']]

export function evaluateProgram(src: string, o: ProgOptions): { value: bigint; overflow: boolean } {
  if (src.length > 500) throw new CalcError('That expression is too long.')
  const ts = tokens(src, o.base)
  if (!ts.length) throw new CalcError('Enter a number or expression.')
  let i = 0
  let overflow = false
  const fit = (v: bigint) => { const w = wrap(v, o); if (w !== v) overflow = true; return w }
  const unary = (): bigint => {
    const t = ts[i++]
    if (!t) throw new CalcError('The expression looks unfinished.')
    if (t.t === 'num') {
      // Bit patterns such as FF in 8-bit signed are read as patterns, not flagged as overflow.
      if (t.v >= 1n << BigInt(o.width)) overflow = true
      return wrap(t.v, o)
    }
    if (t.v === '(') { const v = level(0); const c = ts[i++]; if (!c || c.t !== 'op' || c.v !== ')') throw new CalcError('A closing bracket is missing.'); return v }
    if (t.v === '-') return fit(-unary())
    if (t.v === '+') return unary()
    if (t.v === 'NOT') return wrap(~unary(), o)
    throw new CalcError('A number is missing next to an operator.')
  }
  const level = (k: number): bigint => {
    if (k === LEVELS.length) return unary()
    let a = level(k + 1)
    for (;;) {
      const t = ts[i]
      if (!t || t.t !== 'op' || !LEVELS[k].includes(t.v)) return a
      i++
      const b = level(k + 1)
      switch (t.v) {
        case '+': a = fit(a + b); break
        case '-': a = fit(a - b); break
        case '*': a = fit(a * b); break
        case '/': if (b === 0n) throw new CalcError('Division by zero is undefined.'); a = fit(a / b); break
        case '%': if (b === 0n) throw new CalcError('Division by zero is undefined.'); a = a % b; break
        case 'AND': a = wrap(a & b, o); break
        case 'OR': a = wrap(a | b, o); break
        case 'XOR': a = wrap(a ^ b, o); break
        case 'NAND': a = wrap(~(a & b), o); break
        case 'NOR': a = wrap(~(a | b), o); break
        default: {
          if (b < 0n || b >= BigInt(o.width)) throw new CalcError(`Shift by 0 to ${o.width - 1} places.`)
          a = t.v === '<<' ? wrap(a << b, o) : t.v === '>>' ? wrap(a >> b, o) : wrap(BigInt.asUintN(o.width, a) >> b, o)
        }
      }
    }
  }
  const value = level(0)
  if (i < ts.length) throw new CalcError(ts[i].v === ')' ? 'There is a closing bracket without a matching opening one.' : 'Two values need an operator between them.')
  return { value, overflow }
}
export const bits = (v: bigint, width: Width): number[] => [...BigInt.asUintN(width, v).toString(2).padStart(width, '0')].map(Number)
export const flipBit = (v: bigint, index: number, o: Pick<ProgOptions, 'width' | 'signed'>) => wrap(BigInt.asUintN(o.width, v) ^ (1n << BigInt(index)), o)
