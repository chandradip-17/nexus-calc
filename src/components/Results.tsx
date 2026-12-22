/** How answers look, wherever they appear: calculator, workbench, assistant, camera, demo. */
import { lazy, Suspense, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChartSpline, Copy, Eye } from 'lucide-react'
import type { EvalResult } from '../engine/core.ts'
import type { Explanation } from '../engine/explain.ts'
import type { FinanceResult } from '../engine/finance.ts'
import { pretty } from '../engine/print.ts'
import type { Solution } from '../engine/types.ts'
import type { Card as CardData } from '../assistant/types.ts'
import { copy, useGroup, useMoney } from '../lib/format.ts'
import { toast } from '../lib/store.ts'
import { Proof } from './Proof.tsx'
import { Steps } from './Steps.tsx'
import { Tex } from './Tex.tsx'
import { Button, btn, IconButton, Loading, Segmented } from './ui.tsx'

const MiniGraph = lazy(() => import('./MiniGraph.tsx'))
const FormulaLinks = lazy(() => import('./FormulaLinks.tsx'))
const FinanceChart = lazy(() => import('./charts.tsx').then((m) => ({ default: m.FinanceChart })))

export const graphLink = (fns: string[]) => `/graph?${fns.map((f) => `f=${encodeURIComponent(f)}`).join('&')}`
const copyText = async (t: string) => toast((await copy(t)) ? 'Copied' : 'Your browser blocked copying')

export function SolutionView({ s, tutor, hideProblem }: { s: Solution; tutor?: boolean; hideProblem?: boolean }) {
  const [m, setM] = useState(0)
  const method = s.methods[Math.min(m, s.methods.length - 1)]
  const total = method?.steps.length ?? 0
  const [shown, setShown] = useState(tutor ? 1 : Infinity)
  useEffect(() => { setM(0); setShown(tutor ? 1 : Infinity) }, [s, tutor])
  const hidden = tutor && shown < total
  return (
    <div className="grid gap-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {!hideProblem && <Tex block className="text-muted">{s.problemLatex}</Tex>}
          {hidden ? <p className="mt-2 text-muted">The answer stays hidden until you have seen every step.</p> : <><Tex block className="mt-1 text-[1.3rem]">{s.answerLatex}</Tex>{s.approx && <p className="mt-1 font-mono text-sm text-muted">{pretty(s.approx)}</p>}</>}
        </div>
        {!hidden && <IconButton icon={Copy} label="Copy answer" onClick={() => copyText(s.answerText)} />}
      </div>
      {!hidden && <Proof v={s.verification} />}
      {method && total > 0 && (
        <div>
          {s.methods.length > 1 && <Segmented className="mb-4" size="sm" label="Method" value={String(m)} onChange={(v) => { setM(Number(v)); if (tutor) setShown(1) }} options={s.methods.map((q, i) => [String(i), q.name] as const)} />}
          <Steps steps={method.steps.slice(0, shown)} />
          {hidden && <div className="mt-4 flex flex-wrap gap-2"><Button size="sm" variant="violet" icon={Eye} onClick={() => setShown(shown + 1)}>Show step {shown + 1} of {total}</Button><Button size="sm" variant="ghost" onClick={() => setShown(Infinity)}>Show everything</Button></div>}
        </div>
      )}
      {!hidden && s.notes.length > 0 && <ul className="grid gap-1 text-sm text-muted">{s.notes.map((n) => <li key={n}>{pretty(n)}</li>)}</ul>}
      {!hidden && s.plot && s.plot.length > 0 && <div><Link className={btn('soft', 'sm')} to={graphLink(s.plot)}><ChartSpline size={15} aria-hidden />Open in Graph Studio</Link></div>}
    </div>
  )
}

export function EvaluationView({ r, e, hideResult }: { r: EvalResult; e: Explanation; hideResult?: boolean }) {
  const g = useGroup()
  return (
    <div className="grid gap-5">
      {!hideResult && <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1"><Tex block className="text-muted">{r.latex}</Tex><p className="mt-1 font-mono text-2xl [overflow-wrap:anywhere]">= {g(r.text)}</p>{r.exact && r.exact.latex.length < 120 && <Tex block className="mt-1 text-muted">{`= ${r.exact.latex}`}</Tex>}</div>
        <IconButton icon={Copy} label="Copy answer" onClick={() => copyText(r.full.length < 20 ? r.full : r.text)} />
      </div>}
      {!hideResult && <Proof v={r.verification} />}
      <div><p className="mb-4 text-muted">{e.intro}</p><Steps steps={e.steps} />{e.steps.length > 0 && <p className="mt-4 text-muted">{e.outro}</p>}</div>
    </div>
  )
}

export function FinanceView({ r, compact }: { r: FinanceResult; compact?: boolean }) {
  const { fmt } = useMoney()
  const show = (v: number, k: string) => (k === 'money' ? fmt(v) : k === 'percent' ? `${Number(v.toFixed(2))}%` : k === 'years' ? years(v) : String(Number(v.toFixed(2))))
  return (
    <div className="@container grid gap-5">
      <div><p className="text-muted">{r.headline.label}</p><p className="mt-0.5 text-[2.1rem] leading-tight font-semibold tabular-nums [overflow-wrap:anywhere]">{show(r.headline.value, r.headline.kind)}</p><Proof v={r.verification} className="mt-1.5" /></div>
      <dl className="grid gap-x-8 @xl:grid-cols-2">{r.rows.map((x) => <div key={x.label} className="flex items-baseline justify-between gap-4 border-b border-line py-2.5"><dt className="text-muted">{x.label}</dt><dd className="text-right font-medium tabular-nums">{show(x.value, x.kind)}</dd></div>)}</dl>
      {r.chart && !compact && <Suspense fallback={<Loading />}><FinanceChart chart={r.chart} /></Suspense>}
    </div>
  )
}
export const years = (v: number) => { const y = Math.floor(v + 1e-9); const m = Math.round((v - y) * 12); return [y ? `${y} year${y > 1 ? 's' : ''}` : '', m ? `${m} month${m > 1 ? 's' : ''}` : ''].filter(Boolean).join(' ') || '0' }

export function ResultCard({ card, tutor }: { card: CardData; tutor?: boolean }) {
  switch (card.type) {
    case 'solution': return <SolutionView s={card.solution} tutor={tutor} />
    case 'evaluation': return <EvaluationView r={card.result} e={card.explanation} />
    case 'finance': return (
      <div className="grid gap-5"><FinanceView r={card.result} /><details className="group"><summary className="inline-flex min-h-9 items-center rounded font-medium text-blue-text hover:underline">Show the working</summary><div className="mt-4"><Steps steps={card.result.steps} /></div></details>
        <div><Link className={btn('soft', 'sm')} to={`/finance?tool=${card.toolId}&${new URLSearchParams(Object.entries(card.values).map(([k, v]) => [k, String(v)]))}`}>Adjust in {card.name}</Link></div></div>
    )
    case 'plot': return <Suspense fallback={<Loading />}><MiniGraph fns={card.fns} /></Suspense>
    case 'formula': return <Suspense fallback={<Loading />}><FormulaLinks ids={card.ids} /></Suspense>
  }
}
