import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Bot, Play, Search } from 'lucide-react'
import { CalcError, symbolLatex } from '../engine/core.ts'
import { FORMULAS, formula, solveFormula } from '../engine/formulas.ts'
import type { Formula, Topic } from '../engine/formulas.ts'
import type { Solution } from '../engine/types.ts'
import { SolutionView } from '../components/Results.tsx'
import { Tex } from '../components/Tex.tsx'
import { btn, Button, Card, Empty, ErrorNote, Field, Input, PageHeader, Segmented, Select } from '../components/ui.tsx'
import { useTitle } from '../lib/hooks.ts'

const TOPICS: Topic[] = ['Algebra', 'Geometry', 'Trigonometry', 'Calculus', 'Statistics', 'Money', 'Physics']
export default function Learn() {
  const { id } = useParams()
  const f = id ? formula(id) : null
  useTitle(f?.name ?? 'Learn')
  if (id && !f) return <Empty icon={Search} title="That formula is not in the library" action={<Link className={btn('primary')} to="/learn">See every formula</Link>} />
  return f ? <Detail key={f.id} f={f} /> : <Library />
}
function Library() {
  const [topic, setTopic] = useState<'All' | Topic>('All')
  const [q, setQ] = useState('')
  const list = useMemo(() => { const w = q.toLowerCase().split(/\s+/).filter(Boolean); return FORMULAS.filter((f) => (topic === 'All' || f.topic === topic) && w.every((x) => `${f.name} ${f.plain} ${f.tags.join(' ')}`.toLowerCase().includes(x))) }, [topic, q])
  return (
    <>
      <PageHeader title="Learn" actions={<Link className={btn('soft')} to="/challenges">Practise with challenges</Link>}>{FORMULAS.length} formulas in plain English. Fill in what you know and solve for the rest.</PageHeader>
      <div className="mb-6 flex flex-wrap items-center gap-3"><div className="relative w-full sm:w-72"><Search size={17} className="absolute top-1/2 left-3 -translate-y-1/2 text-faint" aria-hidden /><Input type="search" aria-label="Search formulas" placeholder="Search formulas" value={q} onChange={(e) => setQ(e.target.value)} className="pl-10" /></div><Segmented size="sm" label="Topic" value={topic} onChange={setTopic} options={(['All', ...TOPICS] as const).map((t) => [t, t] as const)} /></div>
      {list.length ? <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map((f) => <li key={f.id}><Link to={`/learn/${f.id}`} className="card flex h-full flex-col gap-3 p-5 transition-colors hover:border-line-strong"><span className="text-[1.05rem] font-semibold">{f.name}</span><Tex className="overflow-x-auto overflow-y-hidden py-1">{f.latex}</Tex><span className="mt-auto text-[0.95rem] text-muted">{f.plain}</span></Link></li>)}</ul>
        : <Empty icon={Search} title="No formula matches" action={<Button onClick={() => { setQ(''); setTopic('All') }}>Clear the search</Button>}>Try a broader word, such as “circle” or “loan”.</Empty>}
    </>
  )
}
function Detail({ f }: { f: Formula }) {
  const related = FORMULAS.filter((q) => q.topic === f.topic && q.id !== f.id).slice(0, 4)
  return (
    <>
      <Link to="/learn" className="mb-4 inline-flex min-h-9 items-center gap-2 rounded font-medium text-muted hover:text-text"><ArrowLeft size={17} aria-hidden />All formulas</Link>
      <PageHeader title={f.name} actions={<Link className={btn('violet')} to={`/assistant?q=${encodeURIComponent(`Explain ${f.name}`)}`}><Bot size={17} aria-hidden />Ask about this</Link>}>{f.plain}</PageHeader>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card><Tex block className="py-4 text-[1.45rem]">{f.latex}</Tex><h2 className="mt-3 font-semibold">Why it works</h2><p className="mt-1 text-muted">{f.why}</p><h2 className="mt-5 font-semibold">Where it helps</h2><p className="mt-1 text-muted">{f.use}</p></Card>
        {f.equation && f.vars ? <Solver f={f} /> : <Card title="More to explore"><Related list={related} /></Card>}
      </div>
      {f.equation && related.length > 0 && <Card title={`More in ${f.topic.toLowerCase()}`} className="mt-5"><Related list={related} /></Card>}
    </>
  )
}
const Related = ({ list }: { list: Formula[] }) => <ul className="grid gap-x-8 sm:grid-cols-2">{list.map((r) => <li key={r.id}><Link to={`/learn/${r.id}`} className="flex min-h-12 items-center justify-between gap-4 border-b border-line hover:text-blue-text"><span className="font-medium">{r.name}</span><Tex className="hidden text-muted sm:block">{r.latex.length < 40 ? r.latex : ''}</Tex></Link></li>)}</ul>
function Solver({ f }: { f: Formula }) {
  const vars = f.vars!
  const [target, setTarget] = useState(f.solveFor ?? vars[0].s)
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(vars.map((v) => [v.s, String(v.sample)])))
  const [out, setOut] = useState<{ value: string; s: Solution } | { error: string } | null>(null)
  const go = () => {
    const given = Object.fromEntries(vars.filter((v) => v.s !== target).map((v) => [v.s, values[v.s]]))
    const empty = vars.find((v) => v.s !== target && !values[v.s].trim())
    if (empty) { setOut({ error: `Fill in ${empty.name.toLowerCase()} first.` }); return }
    try { const r = solveFormula(f, target, given); setOut({ value: r.value, s: r.solution }) } catch (e) { setOut({ error: e instanceof CalcError ? e.message : 'Those values do not work together.' }) }
  }
  const t = vars.find((v) => v.s === target)!
  return (
    <Card title="Solve for any letter">
      <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); go() }}>
        <Field label="Find"><Select value={target} onChange={(e) => { setTarget(e.target.value); setOut(null) }}>{vars.map((v) => <option key={v.s} value={v.s}>{v.name}</option>)}</Select></Field>
        <div className="grid gap-3 sm:grid-cols-2">{vars.filter((v) => v.s !== target).map((v) => <label key={v.s} className="block"><span className="mb-1.5 block text-sm font-medium text-muted"><Tex>{symbolLatex(v.s)}</Tex>, {v.name.charAt(0).toLowerCase() + v.name.slice(1)}</span><Input value={values[v.s]} inputMode="decimal" className="font-mono" onChange={(e) => { setValues({ ...values, [v.s]: e.target.value }); setOut(null) }} /></label>)}</div>
        <Button type="submit" variant="primary" icon={Play}>Find {t.name.toLowerCase()}</Button>
      </form>
      {out && <div className="rise mt-5 border-t border-line pt-5">{'error' in out ? <ErrorNote>{out.error}</ErrorNote> : <><p className="text-muted">{t.name}</p><p className="mb-4 font-mono text-3xl font-medium [overflow-wrap:anywhere]">{out.value}</p><SolutionView s={out.s} hideProblem /></>}</div>}
    </Card>
  )
}
