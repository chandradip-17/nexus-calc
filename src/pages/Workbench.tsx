import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Minus, Play, Plus, Sigma } from 'lucide-react'
import { CalcError } from '../engine/core.ts'
import { expandPolynomial, factorPolynomial, solveSystem } from '../engine/solve.ts'
import { differentiate, integrate, limit, sequence, sumSeries, taylor } from '../engine/calculus.ts'
import { matrixOperation, readMatrix } from '../engine/linalg.ts'
import type { MatrixOp } from '../engine/linalg.ts'
import type { Solution } from '../engine/types.ts'
import { SolutionView } from '../components/Results.tsx'
import { Button, Card, Empty, ErrorNote, Field, IconButton, Input, PageHeader, Segmented, Select } from '../components/ui.tsx'
import { useTitle } from '../lib/hooks.ts'
import { useHistory } from '../lib/store.ts'

const TABS = [['algebra', 'Algebra'], ['calculus', 'Calculus'], ['matrix', 'Matrices'], ['series', 'Sequences']] as const
type Tab = (typeof TABS)[number][0]
type Out = { s: Solution } | { error: string } | null

export default function Workbench() {
  useTitle('Workbench')
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState<Tab>((TABS.find(([t]) => t === params.get('tab'))?.[0]) ?? 'algebra')
  const [out, setOut] = useState<Out>(null)
  const [q, setQ] = useState(params.get('q') ?? '')
  const add = useHistory((s) => s.add)
  const run = (f: () => Solution, input: string, to = '/workbench') => {
    try { const s = f(); setOut({ s }); add({ kind: 'solution', input, result: s.answerText, latex: s.problemLatex, checked: s.verification.status === 'verified', to }) } catch (e) { setOut({ error: e instanceof CalcError ? e.message : 'That could not be worked out. Check how it is written.' }) }
  }
  useEffect(() => { const p = params.get('q'); if (p) { setQ(p); setTab('algebra'); setParams({}, { replace: true }) } }, [params])
  return (
    <>
      <PageHeader title="Workbench">Solve, differentiate, integrate and reduce, with every step shown and every answer tested.</PageHeader>
      <Segmented className="mb-5 max-sm:w-full" label="Topic" value={tab} onChange={(t) => { setTab(t); setOut(null) }} options={TABS} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)]">
        <Card>{tab === 'algebra' ? <Algebra initial={q} run={run} /> : tab === 'calculus' ? <Calculus run={run} /> : tab === 'matrix' ? <Matrices run={run} /> : <Series run={run} />}</Card>
        <Card title={out && 's' in out ? out.s.title : undefined} className="min-h-72">{!out ? <Empty icon={Sigma} title="The worked solution appears here">Enter a problem, or pick an example.</Empty> : 'error' in out ? <ErrorNote>{out.error}</ErrorNote> : <SolutionView s={out.s} />}</Card>
      </div>
    </>
  )
}
type Run = (f: () => Solution, input: string, to?: string) => void
const Go = ({ children = 'Solve' }: { children?: ReactNode }) => <Button type="submit" variant="primary" icon={Play} className="w-full">{children}</Button>
const Examples = ({ items, onPick }: { items: string[]; onPick: (s: string) => void }) => <div><p className="mb-2 text-sm text-muted">Examples</p><div className="flex flex-wrap gap-1.5">{items.map((e) => <button key={e} type="button" onClick={() => onPick(e)} className="min-h-9 rounded-lg border border-line px-3 font-mono text-sm text-muted transition-colors hover:border-line-strong hover:text-text">{e.replace(/\n/g, ', ')}</button>)}</div></div>

function Algebra({ initial, run }: { initial: string; run: Run }) {
  const [op, setOp] = useState<'solve' | 'factor' | 'expand'>('solve')
  const [text, setText] = useState(initial)
  const go = (t: string, o = op) => { if (t.trim()) run(() => (o === 'solve' ? solveSystem(t) : o === 'factor' ? factorPolynomial(t) : expandPolynomial(t)), o === 'solve' ? t.replace(/\n+/g, '; ') : `${o} ${t}`, `/workbench?q=${encodeURIComponent(t)}`) }
  useEffect(() => { if (initial) { setText(initial); const o = initial.includes('=') ? 'solve' : 'expand'; setOp(o); go(initial, o) } }, [initial])
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); go(text) }}>
      <Segmented size="sm" label="Operation" value={op} onChange={setOp} options={[['solve', 'Solve'], ['factor', 'Factor'], ['expand', 'Expand']]} />
      {op === 'solve' ? <Field label="Equation, or several on separate lines"><textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !text.includes('\n')) { e.preventDefault(); go(text) } }} rows={3} spellCheck={false} placeholder="2x + 5 = 15" className="field resize-y font-mono" /></Field>
        : <Field label="Polynomial"><Input value={text} onChange={(e) => setText(e.target.value)} placeholder={op === 'factor' ? 'x^2 - 5x + 6' : '(x + 2)^3'} className="font-mono" /></Field>}
      <p className="-mt-2 text-sm text-faint">{op === 'solve' ? 'Shift + Enter adds a line.' : 'One variable, whole-number powers.'}</p>
      <Go>{op === 'solve' ? 'Solve' : op === 'factor' ? 'Factor' : 'Expand'}</Go>
      <Examples onPick={(t) => { setText(t); go(t) }} items={op === 'solve' ? ['2x + 5 = 15', 'x^2 - 5x + 6 = 0', 'x + y = 5\nx - y = 1', 'sin(x) = 1/2', '2^x = 20', 'x^3 = 8'] : op === 'factor' ? ['x^2 - 5x + 6', 'x^3 - 8', '2x^2 + 7x + 3'] : ['(x + 2)^3', '(2x - 1)(x + 4)']} />
    </form>
  )
}
function Calculus({ run }: { run: Run }) {
  const [op, setOp] = useState<'d' | 'i' | 'l' | 't'>('d')
  const [f, setF] = useState('')
  const [order, setOrder] = useState('1')
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [to, setTo] = useState('0')
  const [side, setSide] = useState<'both' | 'left' | 'right'>('both')
  const [about, setAbout] = useState('0')
  const [deg, setDeg] = useState('5')
  const go = (t: string) => {
    if (!t.trim()) return
    if (op === 'd') run(() => differentiate(t, { order: Number(order) }), `derivative of ${t}`)
    else if (op === 'i') { if (!!a.trim() !== !!b.trim()) { run(() => { throw new CalcError('Fill in both limits, or leave both empty for an indefinite integral.') }, t); return } run(() => integrate(t, a.trim() ? { from: a, to: b } : {}), `integral of ${t}${a.trim() ? ` from ${a} to ${b}` : ''}`) }
    else if (op === 'l') run(() => limit(t, to || '0', { side }), `limit of ${t} as x approaches ${to}`)
    else run(() => taylor(t, about || '0', Number(deg)), `Taylor series of ${t}`)
  }
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); go(f) }}>
      <Segmented size="sm" label="Operation" value={op} onChange={setOp} options={[['d', 'Derivative'], ['i', 'Integral'], ['l', 'Limit'], ['t', 'Taylor']]} />
      <Field label="Function of x"><Input value={f} onChange={(e) => setF(e.target.value)} placeholder={op === 'l' ? 'sin(x)/x' : 'x^2 + 3x'} className="font-mono" /></Field>
      {op === 'd' && <Field label="Order"><Select value={order} onChange={(e) => setOrder(e.target.value)}><option value="1">First</option><option value="2">Second</option><option value="3">Third</option><option value="4">Fourth</option></Select></Field>}
      {op === 'i' && <div className="grid grid-cols-2 gap-3"><Field label="From (optional)"><Input value={a} onChange={(e) => setA(e.target.value)} placeholder="0" className="font-mono" /></Field><Field label="To (optional)"><Input value={b} onChange={(e) => setB(e.target.value)} placeholder="inf" className="font-mono" /></Field></div>}
      {op === 'l' && <div className="grid grid-cols-2 gap-3"><Field label="x approaches"><Input value={to} onChange={(e) => setTo(e.target.value)} className="font-mono" placeholder="0 or inf" /></Field><Field label="From"><Select value={side} onChange={(e) => setSide(e.target.value as 'both')}><option value="both">Both sides</option><option value="left">The left</option><option value="right">The right</option></Select></Field></div>}
      {op === 't' && <div className="grid grid-cols-2 gap-3"><Field label="Around x ="><Input value={about} onChange={(e) => setAbout(e.target.value)} className="font-mono" /></Field><Field label="Highest power"><Select value={deg} onChange={(e) => setDeg(e.target.value)}>{[2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n}>{n}</option>)}</Select></Field></div>}
      <p className="-mt-1 text-sm text-faint">Angles are in radians here, as calculus needs.</p>
      <Go>Work it out</Go>
      <Examples onPick={(t) => { setF(t); go(t) }} items={{ d: ['x^2 + 3x', 'x*sin(x)', 'e^(2x)', 'ln(x)/x'], i: ['x^2', 'x*e^x', '1/(1+x^2)', 'sin(x)^2'], l: ['sin(x)/x', '(1-cos(x))/x^2', '(e^x-1)/x'], t: ['e^x', 'sin(x)', 'ln(1+x)'] }[op]} />
    </form>
  )
}

const OPS: [MatrixOp, string, boolean][] = [['det', 'Determinant', false], ['inv', 'Inverse', false], ['mul', 'A × B', true], ['add', 'A + B', true], ['sub', 'A − B', true], ['transpose', 'Transpose', false], ['rref', 'Row reduce', false], ['rank', 'Rank', false], ['eigen', 'Eigenvalues', false]]
const grid = (r: number, c: number, old: string[][] = []) => Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => old[i]?.[j] ?? ''))
function Matrices({ run }: { run: Run }) {
  const [a, setA] = useState([['1', '2'], ['3', '4']])
  const [b, setB] = useState([['2', '0'], ['1', '2']])
  const [op, setOp] = useState<MatrixOp>('det')
  const two = OPS.find((o) => o[0] === op)![2]
  const go = () => run(() => matrixOperation(op, readMatrix(a, 'Matrix A'), two ? readMatrix(b, 'Matrix B') : undefined), `${OPS.find((o) => o[0] === op)![1]} of [${a.map((r) => `[${r.join(', ')}]`).join(', ')}]${two ? ` and [${b.map((r) => `[${r.join(', ')}]`).join(', ')}]` : ''}`, '/workbench?tab=matrix')
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); go() }}>
      <Field label="Operation"><Select value={op} onChange={(e) => setOp(e.target.value as MatrixOp)}>{OPS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</Select></Field>
      <MatrixInput name="A" m={a} set={setA} />{two && <MatrixInput name="B" m={b} set={setB} />}
      <p className="-mt-2 text-sm text-faint">Fractions such as 2/3 are kept exact.</p>
      <Go>Calculate</Go>
    </form>
  )
}
function MatrixInput({ name, m, set }: { name: string; m: string[][]; set: (m: string[][]) => void }) {
  const [r, c] = [m.length, m[0].length]
  const size = (label: string, v: number, on: (n: number) => void) => <span className="flex items-center gap-1 text-sm text-muted">{label}<IconButton icon={Minus} size={15} label={`Fewer ${label.toLowerCase()} in ${name}`} disabled={v <= 1} onClick={() => on(v - 1)} className="size-8" /><span className="w-3 text-center font-mono text-text">{v}</span><IconButton icon={Plus} size={15} label={`More ${label.toLowerCase()} in ${name}`} disabled={v >= 5} onClick={() => on(v + 1)} className="size-8" /></span>
  return (
    <fieldset>
      <legend className="mb-2 font-medium">Matrix {name}</legend>
      <div className="mb-2 flex gap-5">{size('Rows', r, (n) => set(grid(n, c, m)))}{size('Columns', c, (n) => set(grid(r, n, m)))}</div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${c}, minmax(0, 1fr))` }}>{m.map((row, i) => row.map((v, j) => <input key={`${i}-${j}`} aria-label={`${name}, row ${i + 1}, column ${j + 1}`} value={v} onChange={(e) => set(m.map((q, k) => (k === i ? q.map((w, l) => (l === j ? e.target.value : w)) : q)))} className="field px-1 text-center font-mono" autoComplete="off" />))}</div>
    </fieldset>
  )
}
function Series({ run }: { run: Run }) {
  const [op, setOp] = useState<'seq' | 'sum'>('seq')
  const [list, setList] = useState('')
  const [term, setTerm] = useState('')
  const [from, setFrom] = useState('1')
  const [to, setTo] = useState('inf')
  const go = (t: string) => { if (t.trim()) run(() => (op === 'seq' ? sequence(t) : sumSeries(t, from, to)), op === 'seq' ? `next in ${t}` : `sum of ${t} from ${from} to ${to}`, '/workbench?tab=series') }
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); go(op === 'seq' ? list : term) }}>
      <Segmented size="sm" label="Operation" value={op} onChange={setOp} options={[['seq', 'Find the pattern'], ['sum', 'Add a series']]} />
      {op === 'seq' ? <Field label="Numbers, separated by commas"><Input value={list} onChange={(e) => setList(e.target.value)} placeholder="2, 4, 8, 16" className="font-mono" /></Field>
        : <><Field label="Term, in k"><Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="1/k^2" className="font-mono" /></Field><div className="grid grid-cols-2 gap-3"><Field label="From k ="><Input value={from} onChange={(e) => setFrom(e.target.value)} className="font-mono" /></Field><Field label="To k ="><Input value={to} onChange={(e) => setTo(e.target.value)} className="font-mono" /></Field></div></>}
      <Go>{op === 'seq' ? 'Find it' : 'Add it up'}</Go>
      <Examples onPick={(t) => { if (op === 'seq') setList(t); else setTerm(t); go(t) }} items={op === 'seq' ? ['2, 4, 8, 16', '1, 1, 2, 3, 5, 8', '1, 4, 9, 16', '5, 8, 11, 14'] : ['1/k^2', '1/2^k', 'k^2', '1/k']} />
    </form>
  )
}
