import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChartSpline, Download, Eye, EyeOff, Maximize, Minus, Plus, Trash2 } from 'lucide-react'
import { analyse, parsePlot } from '../engine/graph.ts'
import type { Feature, PlotFn } from '../engine/graph.ts'
import { pretty } from '../engine/print.ts'
import { exportPng, fit, HOME, readLook, zoomAt } from '../lib/plot.ts'
import type { View } from '../lib/plot.ts'
import { download } from '../lib/format.ts'
import { useTitle } from '../lib/hooks.ts'
import { toast, useWork } from '../lib/store.ts'
import { featureName, GraphCanvas } from '../components/GraphCanvas.tsx'
import { Tex } from '../components/Tex.tsx'
import { Button, Card, cx, Empty, IconButton, Input, Segmented } from '../components/ui.tsx'

interface Row { id: number; text: string; on: boolean; slot: number }
let next = 1
const rowsFrom = (f: string[]): Row[] => f.slice(0, 6).map((text, slot) => ({ id: next++, text, on: true, slot }))
const clean = (s: string) => pretty(s.replace(/^\s*(?:y|[a-zA-Z]\s*\(\s*x\s*\))\s*=\s*/, ''))
const EXAMPLES: [string, string[]][] = [['Parabola', ['x^2 - 4x + 3']], ['Line meets curve', ['x^2', 'x + 2']], ['Adjustable wave', ['a*sin(b*x + c)']], ['Bell curve', ['e^(-x^2/2)']], ['Asymptotes', ['1/(x^2 - 1)']]]

export default function Graph() {
  useTitle('Graph Studio')
  const saved = useWork()
  const [params, setParams] = useSearchParams()
  const [rows, setRows] = useState<Row[]>(() => rowsFrom(params.getAll('f').length ? params.getAll('f') : saved.fns.length ? saved.fns : ['x^2 - 4x + 3']))
  const [values, setValues] = useState<Record<string, number>>({})
  const [ranges, setRanges] = useState<Record<string, number>>({})
  const [view, setView] = useState<View | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [active, setActive] = useState<Feature | null>(null)
  const [features, setFeatures] = useState<Feature[]>([])
  const [show, setShow] = useState<'points' | 'table'>('points')
  const inputs = useRef(new Map<number, HTMLInputElement>())

  useEffect(() => { const f = params.getAll('f'); if (f.length) { setRows(rowsFrom(f)); setView(null); setParams({}, { replace: true }) } }, [params])
  useEffect(() => { saved.setFns(rows.map((r) => r.text).filter((t) => t.trim())) }, [rows])

  const parsed = useMemo(() => rows.map((r): { fn: PlotFn | null; error?: string } => { if (!r.text.trim()) return { fn: null }; try { return { fn: parsePlot(r.text, values) } } catch (e) { return { fn: null, error: (e as Error).message } } }), [rows, values])
  const visible = useMemo(() => rows.map((r, i) => ({ r, fn: parsed[i].fn })).filter((q): q is { r: Row; fn: PlotFn } => !!q.fn && q.r.on), [rows, parsed])
  const curves = useMemo(() => visible.map(({ r, fn }) => ({ f: fn.f, label: clean(r.text), slot: r.slot })), [visible])
  const letters = [...new Set(parsed.flatMap((p) => p.fn?.params ?? []))].sort()

  const home = useMemo(() => { if (!size.w || !visible.length) return { ...HOME, sx: 16 / (size.w || 600), sy: 16 / (size.w || 600) }; const f = (() => { try { return analyse(visible.map((v) => v.fn), -20, 20) } catch { return [] } })(); return fit(visible.map((v) => v.fn.f), f, size.w, size.h) }, [size.w > 0, visible.map((v) => v.r.text).join('|')])
  const v = view ?? home
  const change = useCallback((n: View) => setView(n), [])
  const [from, to] = [v.x - (size.w / 2) * v.sx, v.x + (size.w / 2) * v.sx]
  useEffect(() => {
    if (!size.w) return
    const t = setTimeout(() => { try { setFeatures(analyse(visible.map((q) => q.fn), from, to)) } catch { setFeatures([]) } setActive(null) }, 160)
    return () => clearTimeout(t)
  }, [visible, from, to, size.w])

  const update = (id: number, p: Partial<Row>) => setRows((r) => r.map((q) => (q.id === id ? { ...q, ...p } : q)))
  const add = () => { const used = new Set(rows.map((r) => r.slot)); const slot = [0, 1, 2, 3, 4, 5].find((s) => !used.has(s))!; const id = next++; setRows([...rows, { id, text: '', on: true, slot }]); requestAnimationFrame(() => inputs.current.get(id)?.focus()) }
  const zoom = (k: number) => setView(zoomAt(v, size.w, size.h, size.w / 2, size.h / 2, k))
  const save = async () => { const look = readLook(document.documentElement); const b = await exportPng(v, curves.map((c) => ({ ...c, color: look.series[c.slot] })), look, size.w, size.h, features); if (b) { download('nexus-graph.png', b); toast('Graph saved as a picture') } }
  const points = features.map((f) => ({ f, names: f.fns.map((i) => visible[i]?.r.slot ?? 0) }))
  const xs = useMemo(() => Array.from({ length: 11 }, (_, i) => { const s = (to - from) / 10; const p = 10 ** Math.floor(Math.log10(s || 1)); return Math.round((from + i * s) / (p / 10)) * (p / 10) }), [from, to])
  return (
    <>
      <h1 className="sr-only">Graph Studio</h1>
      <div className="grid items-start gap-5 lg:grid-cols-[23rem_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-5 max-lg:order-2">
          <Card title="Functions" actions={rows.length < 6 && <Button size="sm" icon={Plus} onClick={add}>Add</Button>}>
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">{rows.map((r, i) => (
              <li key={r.id}>
                <div className="flex items-center gap-1.5">
                  <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ background: `var(--s${r.slot + 1})`, opacity: r.on ? 1 : 0.35 }} />
                  <label className="flex min-w-0 flex-1 items-center gap-2 rounded-[0.65rem] border border-line bg-sunken pl-3 focus-within:border-line-strong"><span className="font-mono text-muted">y =</span><input ref={(el) => { if (el) inputs.current.set(r.id, el); else inputs.current.delete(r.id) }} aria-label={`Function ${i + 1}`} aria-invalid={!!parsed[i].error} aria-describedby={`fe-${r.id}`} value={r.text.replace(/^\s*y\s*=\s*/, '')} onChange={(e) => update(r.id, { text: e.target.value })} spellCheck={false} autoComplete="off" autoCapitalize="off" placeholder="x^2 + 1" className="min-h-11 min-w-0 flex-1 rounded-r-[0.65rem] bg-transparent pr-2 font-mono outline-none placeholder:text-faint" /></label>
                  <IconButton icon={r.on ? Eye : EyeOff} size={17} label={r.on ? 'Hide' : 'Show'} className="size-9" onClick={() => update(r.id, { on: !r.on })} />
                  <IconButton icon={Trash2} size={17} label="Delete function" className="size-9" onClick={() => { const old = rows; setRows(rows.filter((q) => q.id !== r.id)); if (r.text.trim()) toast('Function deleted', { label: 'Undo', run: () => setRows(old) }) }} />
                </div>
                <p id={`fe-${r.id}`} className="pl-3 text-sm text-red-text">{parsed[i].error}</p>
              </li>
            ))}</ul>
            {!rows.length && <p className="text-muted">Add a function to start.</p>}
            <div className="mt-4 border-t border-line pt-3"><p className="mb-2 text-sm text-muted">Examples</p><div className="flex flex-wrap gap-1.5">{EXAMPLES.map(([n, f]) => <Button key={n} size="sm" onClick={() => { setRows(rowsFrom(f)); setView(null) }}>{n}</Button>)}</div></div>
          </Card>
          {letters.length > 0 && <Card title="Adjust">
            <div className="grid gap-4">{letters.map((l) => { const val = values[l] ?? 1; const R = ranges[l] ?? 5; return (
              <div key={l} className="grid grid-cols-[1.5rem_minmax(0,1fr)_5rem] items-center gap-3"><label htmlFor={`p-${l}`} className="font-mono text-lg">{l}</label><input id={`p-${l}`} type="range" className="range" min={-R} max={R} step={R / 100} value={val} style={{ '--fill': `${((val + R) / (2 * R)) * 100}%` } as React.CSSProperties} onChange={(e) => setValues({ ...values, [l]: Number(e.target.value) })} /><Input aria-label={`Value of ${l}`} type="number" step="any" value={val} className="px-2 text-right font-mono" onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) { setValues({ ...values, [l]: n }); if (Math.abs(n) > R) setRanges({ ...ranges, [l]: Math.abs(n) * 2 }) } }} /></div>
            ) })}</div>
          </Card>}
        </div>
        <div className="grid min-w-0 gap-5">
          <section className="card relative h-[min(34rem,62dvh)] min-h-80 max-lg:h-[52dvh]" aria-label="Graph">
            <GraphCanvas className="h-full" fns={curves} view={v} onView={change} onSize={(w, h) => setSize({ w, h })} features={features} active={active} wheel onHome={() => setView(null)} />
            <div className="absolute top-3 right-3 grid gap-1 rounded-xl border border-line bg-[var(--glass)] p-1 backdrop-blur-md"><IconButton icon={Plus} label="Zoom in" onClick={() => zoom(0.7)} /><IconButton icon={Minus} label="Zoom out" onClick={() => zoom(1.43)} /><IconButton icon={Maximize} label="Fit the curves" onClick={() => setView(null)} /><IconButton icon={Download} label="Save as a picture" disabled={!curves.length} onClick={() => void save()} /></div>
          </section>
          <Card title="What the graph shows" actions={<Segmented size="sm" label="Show" value={show} onChange={setShow} options={[['points', 'Key points'], ['table', 'Values']]} />}>
            {!visible.length ? <Empty icon={ChartSpline} title="Nothing plotted yet">Type a function of x, such as x^2 - 4x + 3.</Empty>
              : show === 'table' ? <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Table of values"><table className="w-full text-right font-mono text-sm"><thead><tr><th scope="col" className="py-2 pr-3 text-left font-medium text-muted">x</th>{visible.map(({ r }) => <th key={r.id} scope="col" className="px-3 py-2 font-medium text-muted"><span className="mr-2 inline-block h-0.5 w-3 align-middle" style={{ background: `var(--s${r.slot + 1})` }} />{clean(r.text)}</th>)}</tr></thead><tbody>{xs.map((x, i) => <tr key={i} className="border-t border-line"><th scope="row" className="py-1.5 pr-3 text-left font-normal">{Number(x.toPrecision(8))}</th>{visible.map(({ r, fn }) => { const y = fn.f(x); return <td key={r.id} className="px-3 py-1.5">{Number.isFinite(y) ? Number(y.toPrecision(6)) : 'undefined'}</td> })}</tr>)}</tbody></table></div>
              : points.length ? <ul className="grid gap-x-6 sm:grid-cols-2">{points.map(({ f, names }, i) => <li key={i}><button type="button" onPointerEnter={() => setActive(f)} onPointerLeave={() => setActive(null)} onFocus={() => setActive(f)} onBlur={() => setActive(null)} onClick={() => setView({ ...v, x: f.x, y: f.y })} className="flex min-h-11 w-full items-center gap-3 rounded-lg border-b border-line px-1 text-left hover:bg-raised"><span className="flex gap-0.5">{names.map((s) => <span key={s} className="h-4 w-1 rounded-full" style={{ background: `var(--s${s + 1})` }} />)}</span><span className="text-muted">{featureName(f)}</span><span className="ml-auto font-mono">({pretty(f.xText)}, {pretty(f.yText)})</span></button></li>)}</ul>
              : <p className="text-muted">No roots, turning points or crossings in the visible range. Zoom out to look further.</p>}
            {show === 'points' && visible.length > 0 && <div className="mt-4 grid gap-1 border-t border-line pt-4">{visible.map(({ r, fn }) => <div key={r.id} className="flex items-center gap-3"><span className={cx('h-0.5 w-4 shrink-0')} style={{ background: `var(--s${r.slot + 1})` }} /><Tex block>{`y = ${fn.latex}`}</Tex></div>)}</div>}
          </Card>
        </div>
      </div>
    </>
  )
}
