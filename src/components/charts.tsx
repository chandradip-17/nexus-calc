import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Table2 } from 'lucide-react'
import type { FinanceResult } from '../engine/finance.ts'
import { nice } from '../engine/statistics.ts'
import { plain, useMoney } from '../lib/format.ts'
import { useSize } from '../lib/hooks.ts'
import { Button } from './ui.tsx'

const color = (i: number) => `var(--s${(i % 6) + 1})`
export function ticks(lo: number, hi: number, n = 5): number[] {
  if (!(hi > lo)) return [lo]
  const s = nice((hi - lo) / n)
  const out: number[] = []
  for (let v = Math.ceil(lo / s - 1e-9) * s; v <= hi + s * 1e-9; v += s) out.push(Math.abs(v) < s * 1e-9 ? 0 : v)
  return out
}
const H = 260
const M = { t: 12, r: 12, b: 42, l: 58 }

interface FrameProps { x: (v: number) => number; y: (v: number) => number; xt: { v: number; t: string }[]; yt: number[]; fy: (v: number) => string; w: number; xLabel?: string; children: ReactNode; label: string; onMove?: (px: number, py: number) => void; onLeave?: () => void }
function Frame({ x, y, xt, yt, fy, w, xLabel, children, label, onMove, onLeave }: FrameProps) {
  return (
    <svg width={w} height={H} role="img" aria-label={label} className="block touch-pan-y" onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); onMove?.(e.clientX - r.left, e.clientY - r.top) }} onPointerLeave={onLeave}>
      {yt.map((v) => <g key={v}><line x1={M.l} x2={w - M.r} y1={y(v)} y2={y(v)} stroke="var(--line)" /><text x={M.l - 8} y={y(v)} dy="0.32em" textAnchor="end" fontSize={12} fill="var(--muted)">{fy(v)}</text></g>)}
      {xt.map((t) => <text key={t.v} x={x(t.v)} y={H - M.b + 17} textAnchor="middle" fontSize={12} fill="var(--muted)">{t.t}</text>)}
      {xLabel && <text x={(M.l + w - M.r) / 2} y={H - 4} textAnchor="middle" fontSize={12} fill="var(--muted)">{xLabel}</text>}
      {children}
    </svg>
  )
}
function Tip({ x, w, children }: { x: number; w: number; children: ReactNode }) {
  return <div className="pointer-events-none absolute top-2 z-10 rounded-lg border border-line-strong bg-raised px-3 py-2 text-sm shadow-card" style={x > w / 2 ? { right: w - x + 14 } : { left: x + 14 }}>{children}</div>
}
const Row = ({ c, name, value }: { c?: string; name: string; value: string }) => <p className="flex items-center gap-2 whitespace-nowrap">{c && <span className="size-2.5 rounded-xs" style={{ background: c }} />}<span className="text-muted">{name}</span><span className="ml-auto pl-3 font-medium tabular-nums">{value}</span></p>
function WithTable({ legend, head, rows, children }: { legend?: string[]; head: string[]; rows: (string | number)[][]; children: ReactNode }) {
  const [table, setTable] = useState(false)
  return (
    <figure>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {legend && legend.length > 1 ? <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">{legend.map((l, i) => <li key={l} className="flex items-center gap-2"><span className="size-2.5 rounded-xs" style={{ background: color(i) }} />{l}</li>)}</ul> : <span />}
        <Button size="sm" variant="ghost" icon={Table2} aria-pressed={table} onClick={() => setTable(!table)}>{table ? 'Show chart' : 'Show table'}</Button>
      </div>
      {table ? <DataTable head={head} rows={rows} /> : children}
    </figure>
  )
}
export function DataTable({ head, rows, tall }: { head: string[]; rows: (string | number)[][]; tall?: boolean }) {
  return (
    <div className={tall ? 'max-h-[28rem] overflow-auto rounded-xl border border-line' : 'max-h-[16.5rem] overflow-auto rounded-xl border border-line'} tabIndex={0} role="region" aria-label="Data table">
      <table className="w-full text-sm tabular-nums"><thead className="sticky top-0 bg-raised"><tr>{head.map((h, i) => <th key={h} scope="col" className={`px-3 py-2 font-medium text-muted ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line">{r.map((c, j) => <td key={j} className={`px-3 py-1.5 whitespace-nowrap ${j ? 'text-right' : ''}`}>{c}</td>)}</tr>)}</tbody></table>
    </div>
  )
}

export function FinanceChart({ chart }: { chart: NonNullable<FinanceResult['chart']> }) {
  const { fmt, compact } = useMoney()
  const [ref, { w }] = useSize<HTMLDivElement>()
  const [i, setI] = useState<number | null>(null)
  const { x: labels, series, stacked, xLabel } = chart
  const n = labels.length
  const totals = labels.map((_, k) => (stacked ? series.reduce((s, q) => s + q.values[k], 0) : Math.max(...series.map((q) => q.values[k]))))
  const lo = Math.min(0, ...series.flatMap((s) => s.values))
  const yt = ticks(lo, Math.max(...totals, 1), 4)
  const top = Math.max(...totals, yt[yt.length - 1])
  const inner = Math.max(10, w - M.l - M.r)
  const band = inner / n
  const x = (k: number) => (stacked ? M.l + band * (k + 0.5) : M.l + (n > 1 ? (inner * k) / (n - 1) : inner / 2))
  const y = (v: number) => H - M.b - ((v - lo) / (top - lo || 1)) * (H - M.t - M.b)
  const every = Math.max(1, Math.ceil(n / Math.max(2, inner / 54)))
  const bw = Math.min(28, Math.max(2, band - Math.max(2, band * 0.25)))
  const label = `${xLabel}: ${series.map((s) => `${s.name} ends at ${fmt(s.values[n - 1], true)}`).join(', ')}`
  return (
    <WithTable legend={series.map((s) => s.name)} head={[xLabel, ...series.map((s) => s.name)]} rows={labels.map((l, k) => [l, ...series.map((s) => fmt(s.values[k], true))])}>
      <div ref={ref} className="relative" style={{ height: H }}>
        {w > 0 && <Frame w={w} x={x} y={y} yt={yt} fy={compact} xLabel={xLabel} label={label} xt={labels.map((t, v) => ({ v, t })).filter((q) => q.v % every === 0)} onLeave={() => setI(null)} onMove={(px) => setI(Math.max(0, Math.min(n - 1, stacked ? Math.floor((px - M.l) / band) : Math.round(((px - M.l) / inner) * (n - 1)))))}>
          {stacked ? labels.map((_, k) => { let base = 0; return <g key={k} opacity={i === null || i === k ? 1 : 0.45}>{series.map((s, j) => { const v = s.values[k]; const [a, b] = [y(base), y(base + v)]; base += v; const hh = Math.max(0, a - b - (j < series.length - 1 ? 1.5 : 0)); return hh > 0.3 && <rect key={j} x={x(k) - bw / 2} y={a - hh - (j ? 0 : 0)} width={bw} height={hh} rx={j === series.length - 1 ? Math.min(3, bw / 3, hh / 2) : 0} fill={color(j)} /> })}</g> })
            : series.map((s, j) => <g key={j}><polyline fill="none" stroke={color(j)} strokeWidth={2.25} strokeLinejoin="round" points={s.values.map((v, k) => `${x(k)},${y(v)}`).join(' ')} />{i !== null && <circle cx={x(i)} cy={y(s.values[i])} r={5} fill={color(j)} stroke="var(--surface)" strokeWidth={2} />}</g>)}
          {i !== null && !stacked && <line x1={x(i)} x2={x(i)} y1={M.t} y2={H - M.b} stroke="var(--line-strong)" strokeDasharray="4 4" />}
        </Frame>}
        {i !== null && w > 0 && <Tip x={x(i)} w={w}><p className="mb-1 font-medium">{xLabel} {labels[i]}</p>{series.map((s, j) => <Row key={j} c={color(j)} name={s.name} value={fmt(s.values[i], true)} />)}{stacked && series.length > 1 && <Row name="Total" value={fmt(totals[i], true)} />}</Tip>}
      </div>
    </WithTable>
  )
}

export function Histogram({ bins, mean, median }: { bins: { from: number; to: number; count: number }[]; mean: number; median: number }) {
  const [ref, { w }] = useSize<HTMLDivElement>()
  const [i, setI] = useState<number | null>(null)
  const [a, b] = [bins[0].from, bins[bins.length - 1].to]
  const most = Math.max(...bins.map((q) => q.count))
  const yt = ticks(0, most, Math.min(4, most)).filter((v) => Number.isInteger(v))
  const x = (v: number) => M.l + ((v - a) / (b - a || 1)) * (w - M.l - M.r)
  const y = (v: number) => H - M.b - (v / most) * (H - M.t - M.b - 14)
  const every = Math.max(1, Math.ceil(bins.length / Math.max(2, (w - M.l) / 64)))
  return (
    <WithTable head={['From', 'To', 'Count']} rows={bins.map((q) => [plain(q.from), plain(q.to), q.count])}>
      <div ref={ref} className="relative" style={{ height: H }}>
        {w > 0 && <Frame w={w} x={x} y={y} yt={yt} fy={String} xLabel="Value" label={`Histogram with ${bins.length} bins. Most values fall between ${plain(bins.find((q) => q.count === most)!.from)} and ${plain(bins.find((q) => q.count === most)!.to)}.`} xt={bins.map((q, k) => ({ v: q.from, t: plain(q.from, 4), k })).filter((q) => q.k % every === 0)} onLeave={() => setI(null)} onMove={(px) => { const v = a + ((px - M.l) / (w - M.l - M.r)) * (b - a); const k = bins.findIndex((q) => v >= q.from && v < q.to); setI(k < 0 ? null : k) }}>
          {bins.map((q, k) => q.count > 0 && <rect key={k} x={x(q.from) + 1} width={Math.max(1, x(q.to) - x(q.from) - 2)} y={y(q.count)} height={H - M.b - y(q.count)} rx={3} fill={color(0)} opacity={i === null || i === k ? 1 : 0.5} />)}
          {([['Mean', mean, '6 4'], ['Median', median, '2 3']] as const).map(([n, v, d], k) => <g key={n}><line x1={x(v)} x2={x(v)} y1={M.t} y2={H - M.b} stroke="var(--text)" strokeWidth={1.5} strokeDasharray={d} /><text x={x(v) + ((mean <= median) === (k === 0) ? -6 : 6)} y={M.t + 6} textAnchor={(mean <= median) === (k === 0) ? 'end' : 'start'} fontSize={12} fill="var(--text)">{n}</text></g>)}
        </Frame>}
        {i !== null && <Tip x={x((bins[i].from + bins[i].to) / 2)} w={w}><Row name={`${plain(bins[i].from)} to ${plain(bins[i].to)}`} value={String(bins[i].count)} /></Tip>}
      </div>
    </WithTable>
  )
}

export function Scatter({ pts, predict }: { pts: [number, number][]; predict: ((x: number) => number) | null }) {
  const [ref, { w }] = useSize<HTMLDivElement>()
  const [i, setI] = useState<number | null>(null)
  const xs = pts.map((p) => p[0])
  const pad = (Math.max(...xs) - Math.min(...xs)) * 0.05 || 1
  const [a, b] = [Math.min(...xs) - pad, Math.max(...xs) + pad]
  const line = useMemo(() => (predict ? Array.from({ length: 121 }, (_, k) => { const q = a + ((b - a) * k) / 120; return [q, predict(q)] as const }).filter((q) => Number.isFinite(q[1])) : []), [predict, a, b])
  const ys = [...pts.map((p) => p[1]), ...line.map((q) => q[1])]
  const m = (Math.max(...ys) - Math.min(...ys)) * 0.08 || 1
  const [lo, hi] = [Math.min(...ys) - m, Math.max(...ys) + m]
  const x = (v: number) => M.l + ((v - a) / (b - a)) * (w - M.l - M.r)
  const y = (v: number) => H - M.b - ((v - lo) / (hi - lo)) * (H - M.t - M.b)
  return (
    <WithTable legend={predict ? ['Your data', 'Fitted curve'] : undefined} head={['x', 'y', ...(predict ? ['Fitted y'] : [])]} rows={pts.map(([p, q]) => [plain(p), plain(q), ...(predict ? [plain(predict(p))] : [])])}>
      <div ref={ref} className="relative" style={{ height: H }}>
        {w > 0 && <Frame w={w} x={x} y={y} yt={ticks(lo, hi, 4)} fy={(v) => plain(v, 4)} xLabel="x" label={`Scatter plot of ${pts.length} points${predict ? ' with a fitted curve' : ''}`} xt={ticks(a, b, Math.max(2, Math.min(7, w / 90))).map((v) => ({ v, t: plain(v, 4) }))} onLeave={() => setI(null)} onMove={(px, py) => { let best = -1; let d = 28; pts.forEach((p, k) => { const q = Math.hypot(x(p[0]) - px, y(p[1]) - py); if (q < d) { d = q; best = k } }); setI(best < 0 ? null : best) }}>
          {line.length > 1 && <polyline fill="none" stroke={color(1)} strokeWidth={2.25} points={line.map(([p, q]) => `${x(p)},${y(q)}`).join(' ')} />}
          {pts.map((p, k) => <circle key={k} cx={x(p[0])} cy={y(p[1])} r={i === k ? 7 : 5} fill={color(0)} stroke="var(--surface)" strokeWidth={2} />)}
        </Frame>}
        {i !== null && <Tip x={x(pts[i][0])} w={w}><Row name="x" value={plain(pts[i][0])} /><Row name="y" value={plain(pts[i][1])} />{predict && <Row name="Fitted y" value={plain(predict(pts[i][0]))} />}</Tip>}
      </div>
    </WithTable>
  )
}

export function Distribution({ points, discrete, label }: { points: { x: number; y: number; inside: boolean }[]; discrete: boolean; label: string }) {
  const [ref, { w }] = useSize<HTMLDivElement>()
  const [i, setI] = useState<number | null>(null)
  const [a, b] = [points[0].x - (discrete ? 0.6 : 0), points[points.length - 1].x + (discrete ? 0.6 : 0)]
  const top = Math.max(...points.map((p) => p.y)) * 1.08
  const x = (v: number) => M.l + ((v - a) / (b - a || 1)) * (w - M.l - M.r)
  const y = (v: number) => H - M.b - (v / top) * (H - M.t - M.b)
  const bw = Math.max(2, Math.min(26, ((w - M.l - M.r) / (b - a)) * 0.78))
  const inside = points.filter((p) => p.inside)
  const path = (p: typeof points) => p.map((q) => `${x(q.x)},${y(q.y)}`).join(' ')
  return (
    <WithTable head={['x', discrete ? 'Probability' : 'Density', 'In range']} rows={points.filter((_, k) => discrete || k % 8 === 0).map((p) => [plain(p.x), plain(p.y, 5), p.inside ? 'Yes' : 'No'])}>
      <div ref={ref} className="relative" style={{ height: H }}>
        {w > 0 && <Frame w={w} x={x} y={y} yt={ticks(0, top, 4)} fy={(v) => plain(v, 3)} xLabel={discrete ? 'Outcome' : 'Value'} label={label} xt={ticks(a, b, Math.max(2, Math.min(8, w / 80))).filter((v) => !discrete || Number.isInteger(v)).map((v) => ({ v, t: plain(v, 4) }))} onLeave={() => setI(null)} onMove={(px) => { const v = a + ((px - M.l) / (w - M.l - M.r)) * (b - a); setI(points.reduce((m, p, k) => (Math.abs(p.x - v) < Math.abs(points[m].x - v) ? k : m), 0)) }}>
          {discrete ? points.map((p, k) => <rect key={k} x={x(p.x) - bw / 2} width={bw} y={y(p.y)} height={Math.max(0, H - M.b - y(p.y))} rx={Math.min(3, bw / 3)} fill={p.inside ? color(0) : 'var(--line-strong)'} />)
            : <>{inside.length > 1 && <polygon fill={color(0)} opacity={0.35} points={`${x(inside[0].x)},${y(0)} ${path(inside)} ${x(inside[inside.length - 1].x)},${y(0)}`} />}<polyline fill="none" stroke={color(0)} strokeWidth={2.25} points={path(points)} />{i !== null && <circle cx={x(points[i].x)} cy={y(points[i].y)} r={5} fill={color(0)} stroke="var(--surface)" strokeWidth={2} />}</>}
        </Frame>}
        {i !== null && <Tip x={x(points[i].x)} w={w}><Row name="x" value={plain(points[i].x, 5)} /><Row name={discrete ? 'Probability' : 'Density'} value={plain(points[i].y, 5)} /></Tip>}
      </div>
    </WithTable>
  )
}
