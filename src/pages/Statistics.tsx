import { useMemo, useState } from 'react'
import { ChartColumn } from 'lucide-react'
import { CalcError } from '../engine/core.ts'
import { describe, histogram, parseData, parsePairs, probability, regression } from '../engine/statistics.ts'
import type { Dist, Model } from '../engine/statistics.ts'
import { Distribution, Histogram, Scatter } from '../components/charts.tsx'
import { Proof } from '../components/Proof.tsx'
import { Tex } from '../components/Tex.tsx'
import { Button, Card, Empty, ErrorNote, Field, Input, PageHeader, Segmented } from '../components/ui.tsx'
import { plain } from '../lib/format.ts'
import { useTitle } from '../lib/hooks.ts'
import { toast, useHistory } from '../lib/store.ts'

const attempt = <T,>(f: () => T): { v: T; error?: undefined } | { v?: undefined; error: string } => { try { return { v: f() } } catch (e) { return { error: e instanceof CalcError ? e.message : 'That data could not be read.' } } }
const n10 = (x: number | null) => (x === null ? 'Needs 2 values' : plain(x, 10))
export default function Statistics() {
  useTitle('Statistics')
  const [tab, setTab] = useState<'data' | 'fit' | 'prob'>('data')
  return (
    <>
      <PageHeader title="Statistics">Paste numbers from anywhere. Commas, spaces, tabs and new lines all work.</PageHeader>
      <Segmented className="mb-5 max-sm:w-full" label="Tool" value={tab} onChange={setTab} options={[['data', 'Describe data'], ['fit', 'Regression'], ['prob', 'Probability']]} />
      {tab === 'data' ? <Describe /> : tab === 'fit' ? <Fit /> : <Probability />}
    </>
  )
}
const Rows = ({ rows }: { rows: [string, string][] }) => <dl className="grid gap-x-8 sm:grid-cols-2">{rows.map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-4 border-b border-line py-2"><dt className="text-muted">{k}</dt><dd className="text-right font-mono [overflow-wrap:anywhere]">{v}</dd></div>)}</dl>

function Describe() {
  const [text, setText] = useState('')
  const add = useHistory((s) => s.add)
  const out = useMemo(() => (text.trim() ? attempt(() => { const d = parseData(text); return { d, s: describe(d), bins: histogram(d) } }) : null), [text])
  const v = out?.v
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]">
      <Card title="Your data">
        <textarea aria-label="Numbers" value={text} onChange={(e) => setText(e.target.value)} rows={8} placeholder="12, 15, 11, 19, 15" className="field resize-y font-mono" spellCheck={false} />
        <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" onClick={() => setText('62, 71, 68, 75, 80, 55, 91, 68, 73, 77, 84, 66, 70, 68, 79, 98')}>Use example data</Button>{text && <Button size="sm" variant="ghost" onClick={() => setText('')}>Clear</Button>}</div>
        {v && <Button className="mt-5 w-full" onClick={() => { add({ kind: 'statistics', input: v.d.slice(0, 20).join(', ') + (v.d.length > 20 ? ', …' : ''), result: `mean ${plain(v.s.mean, 8)}, median ${plain(v.s.median, 8)}, s ${v.s.sdSample === null ? '-' : plain(v.s.sdSample, 6)}`, checked: v.s.verification.status === 'verified', to: '/statistics' }); toast('Saved to history') }}>Save to history</Button>}
      </Card>
      <div className="grid min-w-0 gap-5">
        {!out ? <Card><Empty icon={ChartColumn} title="No data yet">Type or paste some numbers to see their average, spread and shape.</Empty></Card> : out.error ? <ErrorNote>{out.error}</ErrorNote> : v && <>
          <Card><dl className="grid grid-cols-3 gap-4">{([['Mean', v.s.mean], ['Median', v.s.median], ['Std deviation', v.s.sdSample]] as const).map(([k, x]) => <div key={k}><dt className="text-sm text-muted">{k}</dt><dd className="mt-0.5 text-xl font-semibold tabular-nums [overflow-wrap:anywhere] sm:text-3xl">{x === null ? 'None' : plain(x, 6)}</dd></div>)}</dl><Proof v={v.s.verification} className="mt-3" /></Card>
          {v.d.length > 1 && v.s.range > 0 && <Card title="Shape"><Histogram bins={v.bins} mean={v.s.mean} median={v.s.median} /></Card>}
          <Card title="Details"><Rows rows={[['Count', String(v.s.n)], ['Sum', n10(v.s.sum)], ['Mode', v.s.modes.length ? v.s.modes.slice(0, 6).map((m) => plain(m, 8)).join(', ') : 'None'], ['Range', n10(v.s.range)], ['Minimum', n10(v.s.min)], ['Maximum', n10(v.s.max)], ['First quartile', n10(v.s.q1)], ['Third quartile', n10(v.s.q3)], ['Variance (sample)', n10(v.s.varSample)], ['Variance (population)', n10(v.s.varPop)], ['Std deviation (sample)', n10(v.s.sdSample)], ['Std deviation (population)', n10(v.s.sdPop)]]} /><p className="mt-4 text-sm text-muted">{v.s.outliers.length ? `Possible outliers: ${v.s.outliers.map((o) => plain(o, 8)).join(', ')}. They sit more than 1.5 interquartile ranges outside the middle half.` : 'No outliers by the 1.5 interquartile range rule.'} Use the sample figures when your numbers are a sample from something larger.</p></Card>
        </>}
      </div>
    </div>
  )
}
function Fit() {
  const [text, setText] = useState('')
  const [model, setModel] = useState<Model>('linear')
  const [at, setAt] = useState('')
  const out = useMemo(() => (text.trim() ? attempt(() => { const p = parsePairs(text); return { p, f: regression(p, model) } }) : null), [text, model])
  const v = out?.v
  const x = at.trim() ? Number(at) : NaN
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]">
      <Card title="Pairs of x and y">
        <div className="grid gap-4">
          <textarea aria-label="Pairs, one per line" value={text} onChange={(e) => setText(e.target.value)} rows={8} placeholder={'1, 2.1\n2, 3.9\n3, 6.2'} className="field resize-y font-mono" spellCheck={false} />
          <Button size="sm" className="justify-self-start" onClick={() => setText('1, 2.1\n2, 3.9\n3, 6.2\n4, 7.8\n5, 10.1\n6, 12.2\n7, 13.8\n8, 16.1')}>Use example data</Button>
          <Segmented size="sm" label="Model" value={model} onChange={setModel} options={[['linear', 'Line'], ['quadratic', 'Curve'], ['exponential', 'Exponential']]} />
          {v && <Field label="Predict y at x ="><Input type="number" step="any" value={at} onChange={(e) => setAt(e.target.value)} /></Field>}
          {v && Number.isFinite(x) && <p>y ≈ <span className="font-mono font-medium">{plain(v.f.predict(x), 8)}</span>{(x < Math.min(...v.p.map((q) => q[0])) || x > Math.max(...v.p.map((q) => q[0]))) && <span className="mt-1 block text-sm text-amber-text">This is outside your data, so treat it as a guess.</span>}</p>}
        </div>
      </Card>
      {!out ? <Card><Empty icon={ChartColumn} title="No pairs yet">Put one x, y pair on each line to fit a line or curve.</Empty></Card> : out.error ? <ErrorNote>{out.error}</ErrorNote> : v && <div className="grid min-w-0 gap-5">
        <Card><p className="text-muted">Best fit</p><Tex block className="mt-1 text-[1.2rem]">{v.f.latex}</Tex><p className="mt-2 text-muted">R² = <span className="font-mono text-text">{plain(v.f.r2, 6)}</span>{v.f.r !== null && <>, r = <span className="font-mono text-text">{plain(v.f.r, 6)}</span></>}. The model explains {Math.max(0, Math.round(v.f.r2 * 1000) / 10)}% of the variation in y.</p><Proof v={v.f.verification} className="mt-2" /></Card>
        <Card title="Data and fit"><Scatter pts={v.p} predict={v.f.predict} /></Card>
      </div>}
    </div>
  )
}
function Probability() {
  const [dist, setDist] = useState<Dist>('normal')
  const [p, setP] = useState<Record<Dist, { a: string; b: string; lo: string; hi: string }>>({ normal: { a: '0', b: '1', lo: '-1', hi: '1' }, binomial: { a: '10', b: '0.5', lo: '4', hi: '6' }, poisson: { a: '3', b: '0', lo: '0', hi: '2' } })
  const q = p[dist]
  const upd = (k: keyof typeof q) => (e: React.ChangeEvent<HTMLInputElement>) => setP({ ...p, [dist]: { ...q, [k]: e.target.value } })
  const num = (s: string, empty: number) => (s.trim() === '' ? empty : Number(s))
  const out = useMemo(() => attempt(() => { const [lo, hi] = [num(q.lo, -Infinity), num(q.hi, Infinity)]; if ([Number(q.a), Number(q.b), lo, hi].some(Number.isNaN)) throw new CalcError('Every box needs a number.'); return probability(dist, { a: Number(q.a), b: Number(q.b) }, lo, hi) }), [dist, q])
  const label: Record<Dist, [string, string?]> = { normal: ['Mean', 'Standard deviation'], binomial: ['Number of trials', 'Chance of success (0 to 1)'], poisson: ['Average count'] }
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]">
      <Card title="Distribution">
        <div className="grid gap-4">
          <Segmented size="sm" label="Distribution" value={dist} onChange={setDist} options={[['normal', 'Normal'], ['binomial', 'Binomial'], ['poisson', 'Poisson']]} />
          <p className="text-sm text-muted">{{ normal: 'For measurements that cluster around an average, such as heights.', binomial: 'For counting successes in a fixed number of tries, such as coin flips.', poisson: 'For counting events in a fixed time, such as calls per hour.' }[dist]}</p>
          <Field label={label[dist][0]}><Input type="number" step="any" value={q.a} onChange={upd('a')} /></Field>
          {label[dist][1] && <Field label={label[dist][1]}><Input type="number" step="any" value={q.b} onChange={upd('b')} /></Field>}
          <div className="grid grid-cols-2 gap-3"><Field label="From"><Input type="number" step="any" value={q.lo} onChange={upd('lo')} placeholder="No limit" /></Field><Field label="To"><Input type="number" step="any" value={q.hi} onChange={upd('hi')} placeholder="No limit" /></Field></div>
        </div>
      </Card>
      {out.error ? <ErrorNote>{out.error}</ErrorNote> : out.v && <Card className="min-w-0">
        <p className="text-muted">Chance of landing {q.lo.trim() && q.hi.trim() ? `from ${q.lo} to ${q.hi}` : q.lo.trim() ? `at ${q.lo} or more` : q.hi.trim() ? `at ${q.hi} or less` : 'anywhere'}</p>
        <p className="mt-0.5 text-4xl font-semibold tabular-nums">{plain(out.v.p * 100, 6)}%</p><Proof v={out.v.verification} className="mt-1.5 mb-5" />
        <Distribution points={out.v.points} discrete={out.v.discrete} label={`${dist} distribution. The chosen range holds ${plain(out.v.p * 100, 4)} percent.`} />
        <div className="mt-4"><Rows rows={[['Mean', plain(out.v.mean, 8)], ['Standard deviation', plain(out.v.sd, 8)]]} /></div>
      </Card>}
    </div>
  )
}
