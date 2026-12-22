import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChartSpline, Maximize } from 'lucide-react'
import { analyse, parsePlot } from '../engine/graph.ts'
import { fit, HOME } from '../lib/plot.ts'
import type { View } from '../lib/plot.ts'
import { GraphCanvas, featureName } from './GraphCanvas.tsx'
import { btn, ErrorNote, IconButton } from './ui.tsx'
import { pretty } from '../engine/print.ts'

export default function MiniGraph({ fns, height = 280, link = true }: { fns: string[]; height?: number; link?: boolean }) {
  const key = fns.join('|')
  const parsed = useMemo(() => { try { const p = fns.map((s) => parsePlot(s)); return { p, features: analyse(p, -20, 20) } } catch (e) { return { error: (e as Error).message } } }, [key])
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState<View | null>(null)
  const curves = useMemo(() => ('p' in parsed && parsed.p ? parsed.p.map((p, slot) => ({ f: p.f, label: pretty(p.source.replace(/^(?:y|[a-z]\(x\))\s*=\s*/i, '')), slot })) : []), [parsed])
  if (parsed.error) return <ErrorNote>{parsed.error}</ErrorNote>
  const home = size.w ? fit(curves.map((c) => c.f), parsed.features!, size.w, size.h) : HOME
  const v = view ?? home
  const shown = parsed.features!.filter((f, i, all) => f.kind !== 'intercept' && all.findIndex((q) => q.kind === f.kind && q.xText === f.xText && q.yText === f.yText) === i).slice(0, 5)
  return (
    <div>
      <div className="relative rounded-xl border border-line" style={{ height }}>
        <GraphCanvas className="h-full" fns={curves} view={v} onView={setView} onSize={(w, h) => setSize({ w, h })} features={parsed.features} onHome={() => setView(null)} />
        {view && <IconButton icon={Maximize} label="Reset view" onClick={() => setView(null)} className="absolute right-2 bottom-2 bg-surface" />}
      </div>
      {shown.length > 0 && <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">{shown.map((f, i) => <li key={i}>{featureName(f)} at <span className="font-mono text-text">({f.xText}, {f.yText})</span></li>)}</ul>}
      {link && <Link className={btn('soft', 'sm', 'mt-3')} to={`/graph?${fns.map((f) => `f=${encodeURIComponent(f)}`).join('&')}`}><ChartSpline size={15} aria-hidden />Open in Graph Studio</Link>}
    </div>
  )
}
