import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bot, Copy, Lightbulb, Mic, ScanSearch, Star, TextCursorInput } from 'lucide-react'
import { assignment, CalcError, evaluate, freeSymbols, parse } from '../engine/core.ts'
import type { EvalResult } from '../engine/core.ts'
import { strip, toMath } from '../assistant/language.ts'
import { copy, useGroup } from '../lib/format.ts'
import { useMedia } from '../lib/hooks.ts'
import { speak, useVoice } from '../lib/voice.ts'
import { toast, useHistory, useMemory, useSettings } from '../lib/store.ts'
import { Keypad } from './Keypad.tsx'
import type { Press } from './Keypad.tsx'
import { Proof } from './Proof.tsx'
import { Tex } from './Tex.tsx'
import { cx, IconButton } from './ui.tsx'

const OPERATOR = /^[+\-−*×/÷^%!]|^\s*mod/
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length
export const closeBrackets = (s: string) => s + ')'.repeat(Math.max(0, count(s, /\(/g) - count(s, /\)/g)))

interface Props { scientific?: boolean; initial?: string; onExplain?: (expr: string) => void; onCommit?: (r: EvalResult) => void; compact?: boolean; load?: { expr: string; n: number } | null; remember?: boolean }
export function CalcPad({ scientific = false, initial = '', onExplain, onCommit, compact, load, remember = true }: Props) {
  const { angle, digits, speak: aloud, set } = useSettings()
  const { vars, m, setM, setVar } = useMemory()
  const history = useHistory()
  const g = useGroup()
  const go = useNavigate()
  const touch = useMedia('(pointer: coarse)')
  const [letters, setLetters] = useState(false)
  const [expr, setExpr] = useState(initial)
  const [done, setDone] = useState<EvalResult | null>(null)
  const [error, setError] = useState<{ text: string; solve?: string } | null>(null)
  const [ans, setAns] = useState<string | null>(null)
  const [entry, setEntry] = useState<string | null>(null)
  const [hint, setHint] = useState<{ id: string; name: string } | null>(null)
  const [back, setBack] = useState(-1)
  const input = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null)
  const scope = useMemo(() => (ans ? { ...vars, ans } : vars), [vars, ans])

  useEffect(() => { if (caret.current !== null) { input.current?.setSelectionRange(caret.current, caret.current); caret.current = null } }, [expr])
  const edit = (s: string, at = s.length) => { setExpr(s); setError(null); setDone(null); setHint(null); caret.current = at; input.current?.scrollTo({ left: at >= s.length ? 1e5 : undefined }) }

  /** What the finished answer looks like when a calculation carries on from it. */
  const carry = () => (done!.full.length <= 14 ? done!.full.replace('-', '−') : 'ans')
  const insert = (t: string) => {
    if (done) { if (OPERATOR.test(t)) { const c = carry(); edit((c.startsWith('−') && t.startsWith('^') ? `(${c})` : c) + t) } else edit(t === '()' ? '(' : t); return }
    const el = input.current
    const [a, b] = el && el.selectionStart !== null ? [el.selectionStart, el.selectionEnd ?? el.selectionStart] : [expr.length, expr.length]
    const [l, r] = [expr.slice(0, a), expr.slice(b)]
    if (t === '()') t = count(l, /\(/g) > count(l, /\)/g) && /[\d)πe!%a-z]$/i.test(l) ? ')' : '('
    if (t === 'EXP') { if (!/\d$/.test(l)) return; t = 'e' }
    if (/^[+×÷^]$/.test(t) && /[+−×÷^]$/.test(l)) { edit(l.slice(0, -1) + t + r, l.length); return }
    edit(l + t + r, a + t.length)
  }
  const commit = (source = expr) => {
    const s = closeBrackets(source.trim())
    if (!s) return
    setBack(-1); setHint(null)
    try {
      const set = assignment(s)
      const r = evaluate(set ? set.value : s, { angle, vars: scope, digits })
      if (set) { setVar(set.name, r.full); toast(`Saved ${set.name} = ${g(r.text)}`) }
      setExpr(s); setDone(r); setError(null); setAns(`(${r.full})`)
      caret.current = s.length
      if (remember) setEntry(history.add({ kind: 'calculation', input: ans ? s.replace(/\bans\b/g, ans) : s, result: r.text, latex: r.latex, checked: r.verification.status === 'verified', to: `/calculator?e=${encodeURIComponent(ans ? s.replace(/\bans\b/g, ans) : s)}` }))
      onCommit?.(r)
      if (aloud) speak(r.text)
      if (!compact) void import('../engine/formulas.ts').then(({ discover }) => { const f = discover(s, 1)[0]; setHint(f ? { id: f.id, name: f.name } : null) })
    } catch (e) {
      const unknown = (() => { try { return s.split('=').flatMap((p) => freeSymbols(parse(p, { free: 'any', vars: scope }))).filter((n) => n.length === 1) } catch { return [] } })()
      setDone(null)
      setError(unknown.length ? { text: `This contains ${[...new Set(unknown)].join(' and ')}, so it is ${s.includes('=') ? 'an equation' : 'an expression'} rather than a sum.`, solve: s } : { text: e instanceof CalcError ? e.message : 'That could not be worked out.' })
    }
  }
  const recall = (d: 1 | -1) => {
    const list = history.entries.filter((e) => e.kind === 'calculation')
    const n = Math.max(-1, Math.min(list.length - 1, back + d))
    setBack(n)
    edit(n < 0 ? '' : list[n].input)
  }
  const press = (p: Press) => {
    if ('insert' in p) insert(p.insert)
    else if ('do' in p) {
      if (p.do === 'clear') edit('')
      else if (p.do === 'equals') commit()
      else {
        if (done) { edit(expr); return }
        const el = input.current
        const [a, b] = [el?.selectionStart ?? expr.length, el?.selectionEnd ?? expr.length]
        if (a !== b) { edit(expr.slice(0, a) + expr.slice(b), a); return }
        // A function name goes in with one press, so it comes out with one press.
        const n = expr.slice(0, a).match(/(?:[a-z]{2,}\d?\(|\s*mod\s*|√\(|.)$/i)?.[0].length ?? 0
        edit(expr.slice(0, a - n) + expr.slice(a), a - n)
      }
    }
  }
  const latest = useRef({ press, insert, commit, recall })
  latest.current = { press, insert, commit, recall }

  useEffect(() => { if (load) { edit(load.expr); latest.current.commit(load.expr) } }, [load])
  useEffect(() => {
    if (compact) return
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || document.querySelector('dialog[open]')) return
      if (/^(BUTTON|A|SUMMARY)$/.test(t.tagName) && (e.key === 'Enter' || e.key === ' ')) return
      const L = latest.current
      if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); L.commit() }
      else if (e.key === 'Escape') L.press({ do: 'clear' })
      else if (e.key === 'Backspace') L.press({ do: 'back' })
      else if (e.key.length === 1 && e.key !== '?' && e.key !== ' ') { e.preventDefault(); L.insert(({ '*': '×', '/': '÷', '-': '−' } as Record<string, string>)[e.key] ?? e.key); input.current?.focus() }
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [compact])

  const live = useMemo(() => {
    if (done || !expr.trim() || !/[\dπa-z]/i.test(expr)) return null
    try { const s = closeBrackets(expr); const a = assignment(s); return evaluate(a ? a.value : s, { angle, vars: scope, digits }) } catch { return null }
  }, [expr, done, angle, scope, digits])
  // Re-read the finished answer if angle or precision changes under it.
  useEffect(() => { if (done) try { const a = assignment(expr); setDone(evaluate(a ? a.value : expr, { angle, vars: scope, digits })) } catch { setDone(null) } }, [angle, digits])
  const shown = done ?? live
  const text = shown ? g(shown.text) : ''
  const voice = useVoice((t) => {
    const s = toMath(strip(t))
    try { evaluate(closeBrackets(s), { angle, vars: scope }); edit(s); latest.current.commit(s) } catch { go(`/assistant?q=${encodeURIComponent(t)}`) }
  })
  const starred = history.entries.find((e) => e.id === entry)?.favourite
  const mem = (f: (v: string) => string) => { const v = shown?.kind === 'real' ? shown.full : null; if (!v) { toast('Work something out first'); return } try { const r = evaluate(f(v)); setM(r.full); toast(`Memory is now ${g(r.text)}`) } catch { toast('That is too large for memory') } }

  return (
    <div className="grid gap-3">
      <div className={cx('card relative grid', compact ? 'p-4 sm:p-5' : 'p-5 sm:p-6')}>
        <div className="flex items-center gap-2">
          <input ref={input} value={expr} aria-label="Calculation" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" inputMode={touch && !letters ? 'none' : 'text'} maxLength={1000} placeholder="0" aria-invalid={!!error} aria-describedby="calc-out"
            onChange={(e) => { let v = e.target.value; const at = e.target.selectionStart ?? v.length; if (done && v.length === expr.length + 1 && at === v.length) { const t = v.slice(-1); insert(({ '*': '×', '/': '÷', '-': '−' } as Record<string, string>)[t] ?? t); return } v = v.replace(/\*/g, '×').replace(/(?<=[\d)a-zπ!%]\s*)\/(?=\s*[\d(a-zπ√]|$)/gi, '÷').replace(/(?<!e)-/g, '−'); edit(v, at) }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } else if (e.key === 'Escape') { e.preventDefault(); edit('') } else if (e.key === 'ArrowUp') { e.preventDefault(); recall(1) } else if (e.key === 'ArrowDown') { e.preventDefault(); recall(-1) } else if ((e.ctrlKey || e.metaKey) && e.key === 'e') { e.preventDefault(); if (done) onExplain?.(expr) } }}
            className="min-w-0 flex-1 bg-transparent font-mono text-xl outline-none placeholder:text-faint sm:text-[1.6rem]" />
          {touch && !compact && <IconButton icon={TextCursorInput} label={letters ? 'Use the keypad' : 'Type letters'} active={letters} onClick={() => { setLetters(!letters); requestAnimationFrame(() => { input.current?.blur(); input.current?.focus() }) }} />}
          {!compact && <IconButton icon={Mic} label={voice.listening ? 'Stop listening' : 'Speak a calculation'} active={voice.listening} onClick={voice.start} className={cx(voice.listening && 'breathe')} />}
        </div>
        <div className="min-h-9 pt-1 text-muted">{voice.listening ? <p className="text-violet-text">{voice.interim || 'Listening. Try “twelve times fifteen”.'}</p> : shown && shown.latex.length < 300 && /[\\^_]/.test(shown.latex) && <Tex block className="text-[0.95rem]">{shown.latex}</Tex>}</div>
        <output id="calc-out" aria-live={done || error ? 'polite' : 'off'} className={cx('block min-h-16 text-right font-mono leading-tight font-medium [overflow-wrap:anywhere]', error ? 'font-sans' : text.length > 44 ? 'text-lg' : text.length > 24 ? 'text-2xl' : text.length > 14 || compact ? 'text-[2rem]' : 'text-[2rem] sm:text-5xl', !done && 'text-faint')}>
          {error ? <span className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 text-base font-medium text-red-text">{error.text}{error.solve && <Link to={`/workbench?q=${encodeURIComponent(error.solve)}`} className="rounded font-semibold text-blue-text underline underline-offset-4">{error.solve.includes('=') ? 'Solve it' : 'Work with it'}</Link>}</span>
            : <span key={done ? `d${text}` : 'live'} className={cx(done && 'rise inline-block')}>{done && <span className="sr-only">equals </span>}{text || (expr ? '' : '0')}</span>}
        </output>
        {voice.error && <p role="alert" className="mt-1 text-right text-sm text-red-text">{voice.error}</p>}
        <div className="mt-2 flex min-h-10 flex-wrap items-start justify-between gap-x-4 gap-y-1">
          {done ? <Proof key={done.expression} v={done.verification} className="min-w-0 max-w-full open:basis-full" /> : <span className="text-sm leading-8 text-faint">{expr ? 'Press Enter to check it' : 'Type or tap a calculation'}</span>}
          {done && !compact && <div className="flex">
            <IconButton icon={Lightbulb} label="Explain this" onClick={() => onExplain?.(expr)} />
            <IconButton icon={Bot} label="Ask the assistant" onClick={() => go(`/assistant?q=${encodeURIComponent(`Explain ${ans && /\bans\b/.test(expr) ? expr.replace(/\bans\b/g, ans) : expr}`)}`)} />
            <IconButton icon={Copy} label="Copy the answer" onClick={async () => toast((await copy(done.full.length < 24 ? done.full : done.text)) ? 'Copied' : 'Your browser blocked copying')} />
            <IconButton icon={Star} label={starred ? 'Remove from favourites' : 'Add to favourites'} active={!!starred} onClick={() => entry && history.toggle(entry)} />
          </div>}
        </div>
        {done?.exact && done.exact.latex.length < 160 && <div className="mt-1 flex items-baseline gap-2 text-sm text-muted">Exactly<Tex className="min-w-0 overflow-x-auto text-text">{done.exact.latex}</Tex></div>}
        {done && done.notes.map((n) => <p key={n} className="mt-1 text-sm text-muted">{n}</p>)}
        {hint && !compact && <Link to={`/learn/${hint.id}`} className="mt-2 inline-flex min-h-8 items-center gap-2 self-start rounded text-sm font-medium text-violet-text hover:underline"><ScanSearch size={15} aria-hidden />This looks like: {hint.name}</Link>}
      </div>
      {!compact && <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-0.5" role="group" aria-label="Memory">
          {([['MC', 'MC, clear memory', () => { setM(null); toast('Memory cleared') }, m === null], ['MR', 'MR, recall memory', () => m && insert(m.length > 14 ? `(${m})` : m.replace('-', '−')), m === null], ['M+', 'M+, add to memory', () => mem((v) => `(${m ?? 0})+(${v})`), false], ['M−', 'M−, subtract from memory', () => mem((v) => `(${m ?? 0})-(${v})`), false]] as const).map(([t, name, f, off]) => <button key={t} type="button" aria-label={name} disabled={off} onPointerDown={(e) => e.preventDefault()} onClick={f} className="min-h-10 min-w-11 rounded-lg px-2 text-sm font-medium text-muted transition-colors hover:bg-raised hover:text-text disabled:opacity-40">{t}</button>)}
        </div>
        <button type="button" onClick={() => set({ angle: angle === 'deg' ? 'rad' : 'deg' })} aria-label={`Angles are in ${angle === 'deg' ? 'degrees' : 'radians'}. Switch.`} className="min-h-10 rounded-lg border border-line px-3 text-sm font-medium text-muted transition-colors hover:border-line-strong hover:text-text">{angle === 'deg' ? 'Degrees' : 'Radians'}</button>
      </div>}
      <Keypad scientific={scientific} onPress={press} />
    </div>
  )
}
