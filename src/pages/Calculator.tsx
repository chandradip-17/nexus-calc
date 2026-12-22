import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { History, Lightbulb, Plus, Trash2, Variable } from 'lucide-react'
import { CalcError, evaluate, isReserved } from '../engine/core.ts'
import { explain } from '../engine/explain.ts'
import { CalcPad } from '../components/CalcPad.tsx'
import { EvaluationView } from '../components/Results.tsx'
import { Button, Empty, ErrorNote, Field, IconButton, Input, Loading, Segmented } from '../components/ui.tsx'
import { useGroup } from '../lib/format.ts'
import { useTitle } from '../lib/hooks.ts'
import { toast, useHistory, useMemory, useSettings } from '../lib/store.ts'
import { pretty } from '../engine/print.ts'

const Programmer = lazy(() => import('../components/Programmer.tsx'))
const Units = lazy(() => import('../components/Units.tsx'))
const MODES = [['standard', 'Standard'], ['scientific', 'Scientific'], ['programmer', 'Programmer'], ['units', 'Units']] as const
type Mode = (typeof MODES)[number][0]

export default function Calculator() {
  useTitle('Calculator')
  const [params, setParams] = useSearchParams()
  const given = params.get('mode')
  const [roomy] = useState(() => matchMedia('(min-width: 640px)').matches)
  const mode: Mode = MODES.some(([m]) => m === given) ? (given as Mode) : roomy ? 'scientific' : 'standard'
  const [tab, setTab] = useState<'working' | 'history' | 'memory'>('history')
  const [working, setWorking] = useState<string | null>(null)
  const [load, setLoad] = useState<{ expr: string; n: number } | null>(null)
  const use = (expr: string) => setLoad((l) => ({ expr, n: (l?.n ?? 0) + 1 }))
  useEffect(() => { const e = params.get('e'); if (e) { use(e); setParams((p) => { p.delete('e'); return p }, { replace: true }) } }, [params])
  return (
    <>
      <h1 className="sr-only">Calculator</h1>
      <Segmented className="mb-5 max-sm:w-full" label="Calculator mode" value={mode} onChange={(m) => setParams({ mode: m }, { replace: true })} options={MODES} />
      {mode === 'programmer' || mode === 'units' ? <Suspense fallback={<Loading />}>{mode === 'units' ? <Units /> : <Programmer />}</Suspense> : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(19rem,23rem)]">
          <CalcPad scientific={mode === 'scientific'} load={load} onExplain={(e) => { setWorking(e); setTab('working'); requestAnimationFrame(() => document.getElementById('side')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })) }} />
          <aside id="side" className="card min-w-0 p-4 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto">
            <Segmented size="sm" className="mb-4 w-full" label="Side panel" value={tab} onChange={setTab} options={[['working', 'Working'], ['history', 'History'], ['memory', 'Memory']]} />
            {tab === 'working' ? <Working expr={working} /> : tab === 'history' ? <Recent onUse={use} /> : <Memory onUse={use} />}
          </aside>
        </div>
      )}
    </>
  )
}

function Working({ expr }: { expr: string | null }) {
  const { angle, level, set } = useSettings()
  const vars = useMemory((s) => s.vars)
  if (!expr) return <Empty icon={Lightbulb} title="See how it was worked out">Finish a calculation, then press the light bulb beside the answer.</Empty>
  const out = (() => { try { return { r: evaluate(expr, { angle, vars }), e: explain(expr, { angle, vars, level }) } } catch (e) { return { error: e instanceof CalcError ? e.message : 'This cannot be explained step by step.' } } })()
  return (
    <div className="grid gap-4">
      <Segmented size="sm" label="Explanation level" value={level} onChange={(l) => set({ level: l })} options={[['standard', 'Standard'], ['simple', 'Like I’m 12']]} />
      {'r' in out ? <EvaluationView r={out.r!} e={out.e!} /> : <ErrorNote>{out.error}</ErrorNote>}
    </div>
  )
}
function Recent({ onUse }: { onUse: (e: string) => void }) {
  const entries = useHistory((s) => s.entries).filter((e) => e.kind === 'calculation')
  const g = useGroup()
  if (!entries.length) return <Empty icon={History} title="Nothing here yet">Your calculations will appear here. Tap one to use it again.</Empty>
  return (
    <>
      <ul className="-mx-2">{entries.slice(0, 12).map((e) => <li key={e.id}><button type="button" onClick={() => onUse(e.input)} className="block w-full rounded-lg px-2 py-2 text-right transition-colors hover:bg-raised"><span className="block truncate font-mono text-sm text-muted">{pretty(e.input)}</span><span className="block truncate font-mono text-lg">{g(e.result)}</span></button></li>)}</ul>
      <Link to="/history" className="mt-3 inline-flex min-h-9 items-center rounded font-medium text-blue-text hover:underline">See all history</Link>
    </>
  )
}
function Memory({ onUse }: { onUse: (e: string) => void }) {
  const { vars, saved, setVar, removeVar, save, unsave } = useMemory()
  const last = useHistory((s) => s.entries.find((e) => e.kind === 'calculation'))
  const g = useGroup()
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [label, setLabel] = useState('')
  const add = () => {
    if (!/^[a-zA-Z]\w{0,15}$/.test(name)) { setError('Use letters and numbers, starting with a letter.'); return }
    if (isReserved(name)) { setError(`"${name}" is built in. Pick another name.`); return }
    try { setVar(name, evaluate(value, { vars }).full); setName(''); setValue(''); setError('') } catch (e) { setError(e instanceof CalcError ? e.message : 'That value could not be read.') }
  }
  return (
    <div className="grid gap-6">
      <section>
        <h2 className="mb-1 font-semibold">Variables</h2>
        <p className="mb-3 text-sm text-muted">Use these names in any calculation. You can also type <code className="font-mono text-text">rate = 8%</code> in the display.</p>
        {Object.keys(vars).length > 0 && <ul className="mb-3">{Object.entries(vars).map(([n, v]) => <li key={n} className="flex items-center gap-2 border-b border-line py-1"><Variable size={15} className="text-violet-text" aria-hidden /><span className="font-mono">{n}</span><span className="ml-auto truncate font-mono text-muted">{g(v.length > 14 ? String(Number(Number(v).toPrecision(10))) : v)}</span><IconButton icon={Trash2} size={16} label={`Delete ${n}`} onClick={() => { removeVar(n); toast(`Deleted ${n}`, { label: 'Undo', run: () => setVar(n, v) }) }} /></li>)}</ul>}
        <form onSubmit={(e) => { e.preventDefault(); add() }} className="grid grid-cols-[1fr_1.3fr_auto] items-end gap-2"><Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value.trim())} placeholder="rate" /></Field><Field label="Value"><Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="0.08" /></Field><Button type="submit" aria-label="Save variable" disabled={!name || !value} icon={Plus} /></form>
        {error && <p role="alert" className="mt-2 text-sm text-red-text">{error}</p>}
      </section>
      <section>
        <h2 className="mb-1 font-semibold">Saved expressions</h2>
        <p className="mb-3 text-sm text-muted">Name a calculation you repeat, then run it with one tap.</p>
        {saved.length > 0 && <ul className="mb-3">{saved.map((s) => <li key={s.name} className="flex items-center gap-1 border-b border-line py-1"><button type="button" onClick={() => onUse(s.expr)} className="min-w-0 flex-1 rounded-md px-1 py-1 text-left hover:bg-raised"><span className="block truncate font-medium">{s.name}</span><span className="block truncate font-mono text-sm text-muted">{pretty(s.expr)}</span></button><IconButton icon={Trash2} size={16} label={`Delete ${s.name}`} onClick={() => { unsave(s.name); toast(`Deleted ${s.name}`, { label: 'Undo', run: () => save(s.name, s.expr) }) }} /></li>)}</ul>}
        {last ? <form onSubmit={(e) => { e.preventDefault(); if (label.trim()) { save(label.trim(), last.input); setLabel(''); toast('Saved') } }} className="flex items-end gap-2"><Field className="flex-1" label={`Name for ${pretty(last.input).slice(0, 24)}`}><Input value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} placeholder="Shop total with tax" /></Field><Button type="submit" disabled={!label.trim()}>Save</Button></form> : <p className="text-sm text-faint">Finish a calculation first.</p>}
      </section>
    </div>
  )
}
