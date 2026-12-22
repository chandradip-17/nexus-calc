import { Delete } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from './ui.tsx'

export type Press = { insert: string } | { wrap: string } | { do: 'clear' | 'back' | 'equals' }
interface KeyDef { show: ReactNode; name: string; press: Press; tone?: 'op' | 'fn' | 'eq' | 'warn' }
const k = (show: ReactNode, name: string, insert: string, tone?: KeyDef['tone']): KeyDef => ({ show, name, press: { insert }, tone })
const digit = (d: string) => k(d, d, d)
const act = (show: ReactNode, name: string, a: 'clear' | 'back' | 'equals', tone?: KeyDef['tone']): KeyDef => ({ show, name, press: { do: a }, tone })

const MAIN: KeyDef[] = [
  act('AC', 'AC, clear', 'clear', 'warn'), k('( )', 'Bracket', '()', 'op'), k('%', 'Percent', '%', 'op'), k('÷', 'Divide', '÷', 'op'),
  digit('7'), digit('8'), digit('9'), k('×', 'Multiply', '×', 'op'),
  digit('4'), digit('5'), digit('6'), k('−', 'Subtract', '−', 'op'),
  digit('1'), digit('2'), digit('3'), k('+', 'Add', '+', 'op'),
  digit('0'), k('.', 'Decimal point', '.'), act(<Delete size={21} aria-hidden />, 'Delete', 'back'), act('=', 'Equals', 'equals', 'eq'),
]
const sup = (a: string, b: string) => <span>{a}<sup className="text-[0.68em]">{b}</sup></span>
const FN: KeyDef[] = [
  k('sin', 'Sine', 'sin(', 'fn'), k('cos', 'Cosine', 'cos(', 'fn'), k('tan', 'Tangent', 'tan(', 'fn'), k('π', 'Pi', 'π', 'fn'),
  k(sup('sin', '−1'), 'Inverse sine', 'asin(', 'fn'), k(sup('cos', '−1'), 'Inverse cosine', 'acos(', 'fn'), k(sup('tan', '−1'), 'Inverse tangent', 'atan(', 'fn'), k('e', 'Euler’s number', 'e', 'fn'),
  k('ln', 'Natural logarithm', 'ln(', 'fn'), k('log', 'Logarithm base 10', 'log(', 'fn'), k(sup('x', 'y'), 'Power', '^', 'fn'), k('√', 'Square root', '√(', 'fn'),
  k(sup('x', '2'), 'Squared', '^2', 'fn'), k(sup('10', 'x'), 'Ten to the power', '10^', 'fn'), k('n!', 'Factorial', '!', 'fn'), k('EXP', 'Times ten to the power', 'e', 'fn'),
  k('nCr', 'Combinations', 'nCr(', 'fn'), k('nPr', 'Permutations', 'nPr(', 'fn'), k('i', 'Imaginary unit', 'i', 'fn'), k(',', 'Comma', ', ', 'fn'),
]
const MORE: KeyDef[] = [k('sinh', 'Hyperbolic sine', 'sinh(', 'fn'), k('cosh', 'Hyperbolic cosine', 'cosh(', 'fn'), k('tanh', 'Hyperbolic tangent', 'tanh(', 'fn'), k('φ', 'Golden ratio', 'phi', 'fn'), k('∛', 'Cube root', 'cbrt(', 'fn'), k('|x|', 'Absolute value', 'abs(', 'fn'), k('mod', 'Remainder', ' mod ', 'fn'), k(<span>log<sub className="text-[0.68em]">b</sub></span>, 'Logarithm with a base', 'log(8, 2)', 'fn')]
// EXP inserts a scientific-notation "e"; it only follows a digit, which the calculator checks.
FN[15].press = { insert: 'EXP' }

/** Spoken name: what is printed on the key first, so voice control can press what it sees, then what it means. */
const face = (n: ReactNode): string => (typeof n === 'string' ? n : Array.isArray(n) ? n.map(face).join('') : n && typeof n === 'object' && 'props' in n ? face((n.props as { children?: ReactNode }).children) : '')
const spoken = (d: KeyDef) => { const f = face(d.show); return /[a-z]/i.test(f) && !d.name.startsWith(f) ? `${f}, ${d.name.charAt(0).toLowerCase()}${d.name.slice(1)}` : d.name }

const TONE = { op: 'bg-key-op text-blue-text hover:brightness-115 text-xl', fn: 'bg-key-fn text-muted hover:text-text hover:bg-key-hover text-[0.95rem]', eq: 'bg-blue text-on-blue hover:bg-blue-hover text-2xl font-semibold', warn: 'bg-key-op text-violet-text hover:brightness-115 text-lg', num: 'bg-key hover:bg-key-hover text-xl' }
export function Keypad({ scientific, onPress }: { scientific: boolean; onPress: (p: Press) => void }) {
  // Pointer presses keep focus where it was, so a physical keyboard keeps working.
  const render = (d: KeyDef) => <button key={d.name} type="button" aria-label={spoken(d)} onPointerDown={(e) => e.preventDefault()} onClick={() => onPress(d.press)} className={cx('key grid min-h-12 place-items-center rounded-xl border border-line font-medium select-none', !scientific && 'sm:min-h-14', TONE[d.tone ?? 'num'])}>{d.show}</button>
  return (
    <div className={cx('grid gap-3', scientific && 'md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]')}>
      {scientific && <div role="group" aria-label="Functions" className="grid grid-cols-4 gap-1.5 sm:gap-2">{FN.map(render)}</div>}
      <div role="group" aria-label="Numbers" className="grid grid-cols-4 gap-1.5 sm:gap-2">{MAIN.map(render)}</div>
      {scientific && <div role="group" aria-label="More functions" className="grid grid-cols-4 gap-1.5 sm:gap-2 md:col-span-2 md:grid-cols-8">{MORE.map(render)}</div>}
    </div>
  )
}
