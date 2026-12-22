import { useEffect, useState } from 'react'
import { ArrowLeftRight, RefreshCw } from 'lucide-react'
import { evaluate } from '../engine/core.ts'
import { CATEGORIES, convert, showNumber } from '../engine/units.ts'
import { CURRENCIES, copy, money, useGroup } from '../lib/format.ts'
import { toast, useHistory, useSettings, useWork } from '../lib/store.ts'
import { Button, cx, ErrorNote, Field, IconButton, Input, Loading, Select } from './ui.tsx'

/** Amount boxes accept sums such as 12*3 or 5/8. */
const amount = (s: string): number | null => { try { return evaluate(s).number } catch { return null } }
export default function Units() {
  const [cat, setCat] = useState('length')
  const tabs = [...CATEGORIES.map((c) => [c.id, c.name] as const), ['currency', 'Currency'] as const]
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[13rem_minmax(0,1fr)]">
      <div role="radiogroup" aria-label="What to convert" className="flex gap-1 overflow-x-auto pb-1 lg:grid lg:overflow-visible">{tabs.map(([id, name]) => <button key={id} type="button" role="radio" aria-checked={cat === id} onClick={() => setCat(id)} className={cx('min-h-10 shrink-0 rounded-[0.65rem] px-3.5 text-left font-medium transition-colors', cat === id ? 'bg-blue-soft text-text' : 'text-muted hover:bg-raised hover:text-text')}>{name}</button>)}</div>
      {cat === 'currency' ? <Currency /> : <Measure key={cat} id={cat} />}
    </div>
  )
}
function Measure({ id }: { id: string }) {
  const c = CATEGORIES.find((q) => q.id === id)!
  const [from, setFrom] = useState(c.units[id === 'length' ? 1 : 0].id)
  const [to, setTo] = useState((c.units.find((u) => (id === 'length' ? u.id === 'mi' : id === 'mass' ? u.id === 'lb' : false)) ?? c.units[1]).id)
  const [text, setText] = useState('1')
  const g = useGroup()
  const add = useHistory((s) => s.add)
  const unit = (q: string) => c.units.find((u) => u.id === q)!
  const x = amount(text)
  const run = (t: string): { v?: string; error?: string } => { if (x === null) return {}; try { return { v: showNumber(convert(x, unit(from), unit(t))) } } catch (e) { return { error: (e as Error).message } } }
  const main = run(to)
  return (
    <div className="card p-5 sm:p-6">
      <div className="grid items-end gap-3 md:grid-cols-[1fr_auto_1fr]">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-2"><Field label="Amount"><Input value={text} inputMode="decimal" onChange={(e) => setText(e.target.value)} aria-invalid={x === null && text !== ''} /></Field><Field label="From"><Select value={from} onChange={(e) => setFrom(e.target.value)}>{c.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field></div>
        <IconButton icon={ArrowLeftRight} label="Swap units" className="mb-0.5 max-md:mx-auto" onClick={() => { setFrom(to); setTo(from) }} />
        <Field label="To"><Select value={to} onChange={(e) => setTo(e.target.value)}>{c.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
      </div>
      <output className="mt-6 block">
        {main.error ? <ErrorNote>{main.error}</ErrorNote> : main.v ? <><span className="block text-muted">{g(showNumber(x!))} {unit(from).symbol} is</span><span className="mt-1 block font-mono text-3xl font-medium [overflow-wrap:anywhere] sm:text-4xl">{g(main.v)} <span className="text-xl text-muted">{unit(to).symbol}</span></span></> : <span className="text-muted">{text ? 'Enter a number or a sum such as 12*3.' : 'Enter an amount to convert.'}</span>}
      </output>
      {main.v && <div className="mt-4 flex gap-2"><Button size="sm" onClick={async () => toast((await copy(main.v!)) ? 'Copied' : 'Your browser blocked copying')}>Copy</Button><Button size="sm" onClick={() => { add({ kind: 'conversion', input: `${showNumber(x!)} ${unit(from).symbol}`, result: `${main.v} ${unit(to).symbol}`, checked: false, to: '/calculator?mode=units' }); toast('Saved to history') }}>Save to history</Button></div>}
      {main.v && <><h2 className="mt-7 mb-1 font-semibold">In every other unit</h2><dl className="grid gap-x-8 sm:grid-cols-2">{c.units.filter((u) => u.id !== from && u.id !== to).map((u) => <div key={u.id} className="flex items-baseline justify-between gap-4 border-b border-line py-2"><dt className="text-muted">{u.name}</dt><dd className="text-right font-mono [overflow-wrap:anywhere]">{g(run(u.id).v ?? '')} <span className="text-muted">{u.symbol}</span></dd></div>)}</dl></>}
    </div>
  )
}
function Currency() {
  const { rates, setRates } = useWork()
  const home = useSettings((s) => s.currency)
  const [from, setFrom] = useState('USD')
  const [to, setTo] = useState(home === 'USD' ? 'EUR' : home)
  const [text, setText] = useState('100')
  const [state, setState] = useState<'loading' | 'ok' | 'stale'>('loading')
  const load = async () => {
    setState('loading')
    try { const r = await fetch('/api/rates', { signal: AbortSignal.timeout(12_000) }); if (!r.ok) throw new Error(); const j = (await r.json()) as { date: string; rates: Record<string, number> }; if (!j.rates?.USD) throw new Error(); setRates({ date: j.date, rates: { ...j.rates, EUR: 1 } }); setState('ok') } catch { setState('stale') }
  }
  useEffect(() => { void load() }, [])
  if (!rates) return state === 'loading' ? <Loading label="Getting today’s rates" /> : <div className="card grid justify-items-start gap-4 p-6"><ErrorNote>Exchange rates could not be loaded. They need a connection the first time.</ErrorNote><Button icon={RefreshCw} onClick={load}>Try again</Button></div>
  const list = [...new Set([...CURRENCIES.filter((c) => rates.rates[c]), ...Object.keys(rates.rates).sort()])]
  const names = new Intl.DisplayNames('en', { type: 'currency' })
  const x = amount(text)
  const r = rates.rates[to] / rates.rates[from]
  const day = new Date(`${rates.date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
  const pick = (v: string, on: (s: string) => void) => <Select value={v} onChange={(e) => on(e.target.value)}>{list.map((c) => <option key={c} value={c}>{c} {names.of(c)}</option>)}</Select>
  return (
    <div className="card p-5 sm:p-6">
      <div className="grid items-end gap-3 md:grid-cols-[1fr_auto_1fr]">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-2"><Field label="Amount"><Input value={text} inputMode="decimal" onChange={(e) => setText(e.target.value)} aria-invalid={x === null && text !== ''} /></Field><Field label="From">{pick(from, setFrom)}</Field></div>
        <IconButton icon={ArrowLeftRight} label="Swap currencies" className="mb-0.5 max-md:mx-auto" onClick={() => { setFrom(to); setTo(from) }} />
        <Field label="To">{pick(to, setTo)}</Field>
      </div>
      <output className="mt-6 block">{x === null ? <span className="text-muted">Enter a number.</span> : <><span className="block text-muted">{money(x, from)} is</span><span className="mt-1 block text-3xl font-semibold tabular-nums [overflow-wrap:anywhere] sm:text-4xl">{money(x * r, to)}</span></>}</output>
      <p className="mt-4 text-muted">1 {from} = {Number(r.toPrecision(6))} {to}</p>
      <p className={cx('mt-1 text-sm', state === 'stale' ? 'text-amber-text' : 'text-faint')}>{state === 'stale' ? `Could not refresh. These are the rates from ${day}.` : `European Central Bank reference rates from ${day}. Banks and card companies charge their own rates.`}</p>
      {state === 'stale' && <Button size="sm" className="mt-3" icon={RefreshCw} onClick={load}>Try again</Button>}
    </div>
  )
}
