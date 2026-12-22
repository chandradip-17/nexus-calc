import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy } from 'lucide-react'
import { CalcError } from '../engine/core.ts'
import { bits, evaluateProgram, flipBit, groupDigits, toBase, wrap } from '../engine/programmer.ts'
import type { Base, Width } from '../engine/programmer.ts'
import { copy } from '../lib/format.ts'
import { toast, useHistory } from '../lib/store.ts'
import { cx, IconButton, Segmented } from './ui.tsx'

const BASES: [Base, string, string][] = [[16, 'HEX', 'Hexadecimal'], [10, 'DEC', 'Decimal'], [8, 'OCT', 'Octal'], [2, 'BIN', 'Binary']]
const DIGITS = '0123456789ABCDEF'
export default function Programmer() {
  const field = useRef<HTMLInputElement>(null)
  // Focusing before the browser handles the key means the first character is not lost.
  useEffect(() => {
    const on = (e: KeyboardEvent) => { const t = e.target as HTMLElement; if (e.ctrlKey || e.metaKey || e.altKey || t.closest('input, textarea, select, dialog') || e.key === '?' || (t !== document.body && (e.key === 'Enter' || e.key === ' '))) return; if (e.key.length === 1 || ['Enter', 'Backspace', 'Escape'].includes(e.key)) field.current?.focus() }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [])
  const [base, setBase] = useState<Base>(10)
  const [width, setWidth] = useState<Width>(32)
  const [signed, setSigned] = useState(true)
  const [src, setSrc] = useState('')
  const add = useHistory((s) => s.add)
  const o = { base, width, signed }
  const r = useMemo(() => { if (!src.trim()) return { value: 0n, overflow: false }; try { return evaluateProgram(src, o) } catch (e) { return { error: e instanceof CalcError ? e.message : 'That could not be read.' } } }, [src, base, width, signed])
  const value = 'value' in r ? r.value! : null
  const press = (t: string) => setSrc((s) => s + t)
  const show = (v: bigint, b: Base) => (b === 10 ? '' : '') + toBase(v, b, width)
  const switchBase = (b: Base) => { if (value !== null && src.trim()) setSrc(b === 10 ? String(value) : toBase(value, b, width)); setBase(b) }
  const equals = () => { if (value === null || !src.trim()) return; const res = base === 10 ? String(value) : toBase(value, base, width); add({ kind: 'programmer', input: src.trim(), result: `${res}${base === 10 ? '' : ` (${BASES.find((q) => q[0] === base)![1].toLowerCase()})`}`, checked: false, to: '/calculator?mode=programmer' }); setSrc(res) }
  const row = value === null ? [] : bits(value, width)
  const op = 'bg-key-op text-blue-text hover:brightness-115 text-sm sm:text-base'
  return (
    <div className="grid items-start gap-5 xl:grid-cols-2">
      <div className="grid gap-3">
        <div className="card p-5">
          <input ref={field} value={src} onChange={(e) => setSrc(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); equals() } if (e.key === 'Escape') setSrc('') }} aria-label="Whole-number expression" aria-invalid={'error' in r} aria-describedby="prog-msg" placeholder={base === 16 ? 'FF AND 0F' : base === 2 ? '1010 XOR 0110' : '12 AND 10'} spellCheck={false} autoComplete="off" className="w-full bg-transparent font-mono text-2xl uppercase outline-none placeholder:text-faint placeholder:normal-case" />
          <p id="prog-msg" role="status" className={cx('mt-1 min-h-6 text-sm', 'error' in r ? 'text-red-text' : 'text-amber-text')}>{'error' in r ? r.error : r.overflow ? `The result does not fit in ${width} bits, so it wrapped around.` : ''}</p>
          <div role="radiogroup" aria-label="Number base" className="mt-2 grid gap-1">
            {BASES.map(([b, short, name]) => (
              <div key={b} className={cx('flex items-center gap-1 rounded-lg', b === base && 'bg-blue-soft')}>
                <button type="button" role="radio" aria-checked={b === base} aria-label={`${name}: ${value === null ? 'no value' : show(value, b)}`} onClick={() => switchBase(b)} className="flex min-h-11 min-w-0 flex-1 items-start gap-3 rounded-lg px-3 py-2.5 text-left"><span className={cx('w-10 shrink-0 text-sm leading-6 font-medium', b === base ? 'text-blue-text' : 'text-muted')}>{short}</span><span className="min-w-0 font-mono leading-6 [overflow-wrap:anywhere]">{value === null ? '' : groupDigits(show(value, b), b)}</span></button>
                <IconButton icon={Copy} size={16} label={`Copy ${name.toLowerCase()}`} disabled={value === null} onClick={async () => { if (value !== null) toast((await copy(show(value, b))) ? 'Copied' : 'Your browser blocked copying') }} />
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Segmented size="sm" label="Word size" value={String(width)} onChange={(w) => setWidth(Number(w) as Width)} options={[['8', '8-bit'], ['16', '16'], ['32', '32'], ['64', '64']]} />
          <Segmented size="sm" label="Sign" value={signed ? 's' : 'u'} onChange={(v) => setSigned(v === 's')} options={[['s', 'Signed'], ['u', 'Unsigned']]} />
        </div>
        <div className="grid grid-cols-6 gap-1.5 sm:gap-2" role="group" aria-label="Keys">
          {['AND', 'OR', 'XOR', 'NOT', '<<', '>>'].map((k) => <button key={k} type="button" aria-label={({ '<<': 'Shift left', '>>': 'Shift right' } as Record<string, string>)[k] ?? k} onClick={() => press(k === 'NOT' ? 'NOT ' : ` ${k} `)} className={cx('key min-h-12 rounded-xl border border-line font-medium', op)}>{k}</button>)}
          {[...DIGITS].map((d, i) => <button key={d} type="button" disabled={i >= base} onClick={() => press(d)} className="key min-h-12 rounded-xl border border-line bg-key font-mono text-lg hover:bg-key-hover disabled:opacity-30">{d}</button>)}
          {['(', ')', '+', '−', '×', '÷'].map((k) => <button key={k} type="button" onClick={() => press('()'.includes(k) ? k : ` ${{ '−': '-', '×': '*', '÷': '/' }[k] ?? k} `)} className={cx('key min-h-12 rounded-xl border border-line text-lg font-medium', op)}>{k}</button>)}
          <button type="button" onClick={() => setSrc('')} className="key min-h-12 rounded-xl border border-line bg-key-op font-medium text-violet-text hover:brightness-115">AC</button>
          <button type="button" aria-label="Equals" onClick={equals} className="key min-h-12 rounded-xl bg-blue text-xl font-semibold text-on-blue hover:bg-blue-hover">=</button>
        </div>
      </div>
      <div className="card p-5">
        <h2 className="text-[1.05rem] font-semibold">Bits</h2>
        <p className="mb-4 text-sm text-muted">Press a bit to flip it. {signed ? 'The leftmost bit carries the sign.' : 'Every bit counts towards the size.'}</p>
        <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4">
          {Array.from({ length: width / 4 }, (_, n) => <div key={n}><div className="flex gap-1">{row.slice(n * 4, n * 4 + 4).map((b, j) => { const i = width - 1 - (n * 4 + j); return <button key={i} type="button" aria-label={`Bit ${i} is ${b}`} onClick={() => { const v = flipBit(value!, i, o); setSrc(base === 10 ? String(v) : toBase(v, base, width)) }} className={cx('h-10 flex-1 rounded-md border font-mono transition-colors', b ? 'border-transparent bg-cyan-soft text-cyan-text' : 'border-line text-faint hover:border-line-strong')}>{b}</button> })}</div><p aria-hidden className="mt-1 text-right font-mono text-xs text-faint">{width - 4 - n * 4}</p></div>)}
        </div>
        {value !== null && <dl className="mt-5 grid gap-2 border-t border-line pt-4 text-[0.95rem]">{([['Bits set to 1', String(row.filter(Boolean).length)], ['Read as signed', String(wrap(value, { width, signed: true }))], ['Read as unsigned', String(wrap(value, { width, signed: false }))]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="font-mono [overflow-wrap:anywhere]">{v}</dd></div>)}</dl>}
      </div>
    </div>
  )
}
