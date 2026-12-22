/** The graph renderer: an infinite canvas plane, drawn at device resolution. */
import type { Feature } from '../engine/graph.ts'

export interface View { x: number; y: number; /** Units per CSS pixel. */ sx: number; sy: number }
export interface Curve { f: (x: number) => number; color: string; label: string }
export interface Hover { px: number; py: number }
export const toX = (v: View, w: number, px: number) => v.x + (px - w / 2) * v.sx
export const toY = (v: View, h: number, py: number) => v.y - (py - h / 2) * v.sy
export const pxOf = (v: View, w: number, x: number) => w / 2 + (x - v.x) / v.sx
export const pyOf = (v: View, h: number, y: number) => h / 2 - (y - v.y) / v.sy
export const HOME: View = { x: 0, y: 0, sx: 0.03, sy: 0.03 }

export function clampView(v: View): View {
  const lim = (s: number) => Math.min(1e7, Math.max(1e-9, s))
  const c = (n: number) => Math.min(1e9, Math.max(-1e9, n))
  return { x: c(v.x), y: c(v.y), sx: lim(v.sx), sy: lim(v.sy) }
}
export function zoomAt(v: View, w: number, h: number, px: number, py: number, k: number): View {
  const [x, y] = [toX(v, w, px), toY(v, h, py)]
  const n = clampView({ ...v, sx: v.sx * k, sy: v.sy * k })
  return clampView({ ...n, x: x - (px - w / 2) * n.sx, y: y + (py - h / 2) * n.sy })
}

/** Frames the interesting parts: roots, turning points and crossings if there are any near the origin. */
export function fit(fns: ((x: number) => number)[], features: Feature[], w: number, h: number): View {
  const key = features.filter((f) => f.kind !== 'intercept').sort((a, b) => Math.abs(a.x) - Math.abs(b.x)).slice(0, 7)
  let [a, b] = key.length ? [Math.min(0, ...key.map((f) => f.x)), Math.max(0, ...key.map((f) => f.x))] : [-6, 6]
  const pad = Math.max((b - a) * 0.45, 1.5)
  a -= pad; b += pad
  const ys = fns.flatMap((f) => Array.from({ length: 240 }, (_, i) => f(a + ((b - a) * i) / 239)).filter(Number.isFinite)).sort((p, q) => p - q)
  if (!ys.length) return { ...HOME, sx: 14 / w, sy: 14 / w }
  const q = (p: number) => ys[Math.min(ys.length - 1, Math.floor(p * ys.length))]
  let [lo, hi] = [Math.min(q(0.06), 0, ...key.map((f) => f.y)), Math.max(q(0.82), 0, ...key.map((f) => f.y))]
  if (hi - lo < 1e-9) { lo -= 1; hi += 1 }
  const m = (hi - lo) * 0.16
  const v = { x: (a + b) / 2, y: (lo + hi) / 2, sx: (b - a) / w, sy: (hi - lo + 2 * m) / h }
  // Keep circles round when the proportions are close anyway.
  if (v.sx / v.sy < 2.5 && v.sy / v.sx < 2.5) v.sx = v.sy = Math.max(v.sx, v.sy)
  return clampView(v)
}

const step = (units: number) => { const p = 10 ** Math.floor(Math.log10(units)); const f = units / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p }
export const tick = (x: number, s: number): string => {
  if (Math.abs(x) < s * 1e-6) return '0'
  const a = Math.abs(x)
  if (a >= 1e6 || a < 1e-4) return x.toExponential(2).replace(/\.?0+e/, 'e').replace('e+', 'e').replace('-', '−')
  return x.toFixed(Math.max(0, Math.min(8, -Math.floor(Math.log10(s) + 1e-9)))).replace('-', '−')
}

/** Splits a curve into drawable runs, breaking at jumps and gaps instead of drawing false verticals. */
export function runs(f: (x: number) => number, v: View, w: number, h: number): [number, number][][] {
  const out: [number, number][][] = []
  let cur: [number, number][] = []
  const flush = () => { if (cur.length > 1) out.push(cur); cur = [] }
  const lim = (py: number) => Math.min(4 * h, Math.max(-3 * h, py))
  let [x0, y0] = [NaN, NaN]
  for (let px = -1; px <= w + 1; px++) {
    const x = toX(v, w, px)
    const y = f(x)
    if (!Number.isFinite(y)) {
      if (Number.isFinite(y0)) { let [g, b] = [x0, x]; for (let i = 0; i < 24; i++) { const m = (g + b) / 2; if (Number.isFinite(f(m))) g = m; else b = m } cur.push([pxOf(v, w, g), lim(pyOf(v, h, f(g)))]) }
      flush()
    } else {
      if (!Number.isFinite(y0) && Number.isFinite(x0)) { let [b, g] = [x0, x]; for (let i = 0; i < 24; i++) { const m = (g + b) / 2; if (Number.isFinite(f(m))) g = m; else b = m } cur.push([pxOf(v, w, g), lim(pyOf(v, h, f(g)))]) }
      else if (Math.abs(y - y0) / v.sy > h * 0.35 && jumps(f, x0, y0, x, y)) flush()
      cur.push([px, lim(pyOf(v, h, y))])
    }
    x0 = x; y0 = y
  }
  flush()
  return out
}
function jumps(f: (x: number) => number, a: number, fa: number, b: number, fb: number): boolean {
  const first = Math.abs(fb - fa)
  for (let i = 0; i < 14; i++) {
    const m = (a + b) / 2
    const fm = f(m)
    if (!Number.isFinite(fm)) return true
    if (Math.abs(fm - fa) > Math.abs(fb - fm)) { b = m; fb = fm } else { a = m; fa = fm }
  }
  return Math.abs(fb - fa) > first * 0.5
}

export interface Look { bg: string; grid: string; axis: string; text: string; ink: string }
export const readLook = (el: Element): Look & { series: string[] } => { const s = getComputedStyle(el); const g = (n: string) => s.getPropertyValue(n).trim(); return { bg: g('--surface'), grid: g('--line'), axis: g('--line-strong'), text: g('--muted'), ink: g('--text'), series: [1, 2, 3, 4, 5, 6].map((i) => g(`--s${i}`)) } }

export function draw(c: CanvasRenderingContext2D, w: number, h: number, v: View, curves: Curve[], look: Look, opts: { features?: Feature[]; hover?: { x: number; i: number } | null; active?: Feature | null } = {}) {
  c.fillStyle = look.bg
  c.fillRect(0, 0, w, h)
  c.font = '12px "JetBrains Mono Variable", ui-monospace, monospace'
  const [gx, gy] = [step(v.sx * 90), step(v.sy * 64)]
  const [ax, ay] = [pxOf(v, w, 0), pyOf(v, h, 0)]
  const line = (x1: number, y1: number, x2: number, y2: number) => { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke() }
  const crisp = (n: number) => Math.round(n) + 0.5
  c.lineWidth = 1
  for (const [s, alpha] of [[5, 0.45], [1, 1]] as const) {
    c.strokeStyle = look.grid; c.globalAlpha = alpha
    for (let x = Math.ceil(toX(v, w, 0) / (gx / s)) * (gx / s); x < toX(v, w, w); x += gx / s) line(crisp(pxOf(v, w, x)), 0, crisp(pxOf(v, w, x)), h)
    for (let y = Math.ceil(toY(v, h, h) / (gy / s)) * (gy / s); y < toY(v, h, 0); y += gy / s) line(0, crisp(pyOf(v, h, y)), w, crisp(pyOf(v, h, y)))
  }
  c.globalAlpha = 1
  c.strokeStyle = look.axis; c.lineWidth = 1.5
  if (ax >= 0 && ax <= w) line(crisp(ax), 0, crisp(ax), h)
  if (ay >= 0 && ay <= h) line(0, crisp(ay), w, crisp(ay))

  c.lineJoin = c.lineCap = 'round'
  for (const k of curves) {
    c.strokeStyle = k.color; c.lineWidth = 2.25
    for (const r of runs(k.f, v, w, h)) { c.beginPath(); r.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke() }
  }

  // Axis numbers sit on a background plate so curves never run through them.
  const label = (t: string, x: number, y: number, align: CanvasTextAlign) => {
    c.textAlign = align; c.textBaseline = 'middle'
    const tw = c.measureText(t).width
    const left = align === 'center' ? x - tw / 2 : align === 'right' ? x - tw : x
    c.fillStyle = look.bg; c.globalAlpha = 0.85; c.fillRect(left - 3, y - 8, tw + 6, 16); c.globalAlpha = 1
    c.fillStyle = look.text; c.fillText(t, x, y)
  }
  const ly = Math.min(h - 12, Math.max(12, ay + 14))
  for (let i = Math.ceil(toX(v, w, 0) / gx); i * gx < toX(v, w, w); i++) { const p = pxOf(v, w, i * gx); if (i !== 0 && p > 22 && p < w - 22) label(tick(i * gx, gx), p, ly, 'center') }
  const right = ax > w - 60
  const lx = right ? Math.min(w - 8, ax - 8) : Math.max(8, Math.min(ax + 8, w - 60))
  for (let i = Math.ceil(toY(v, h, h) / gy); i * gy < toY(v, h, 0); i++) { const p = pyOf(v, h, i * gy); if (i !== 0 && p > 12 && p < h - 14) label(tick(i * gy, gy), lx, p, right ? 'right' : 'left') }

  const dot = (x: number, y: number, r: number, color: string) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = color; c.fill(); c.lineWidth = 2; c.strokeStyle = look.bg; c.stroke() }
  for (const f of opts.features ?? []) dot(pxOf(v, w, f.x), pyOf(v, h, f.y), f === opts.active ? 7 : 4.5, f.kind === 'intersection' ? look.ink : curves[f.fns[0]]?.color ?? look.ink)
  if (opts.hover && curves[opts.hover.i]) {
    const { x, i } = opts.hover
    const y = curves[i].f(x)
    c.strokeStyle = look.axis; c.lineWidth = 1; c.setLineDash([4, 4]); line(pxOf(v, w, x), 0, pxOf(v, w, x), h); c.setLineDash([])
    if (Number.isFinite(y)) dot(pxOf(v, w, x), pyOf(v, h, y), 6, curves[i].color)
  }
}

export function exportPng(v: View, curves: Curve[], look: Look, w: number, h: number, features: Feature[]): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  const legend = 28 * curves.length + 24
  canvas.width = w * 2; canvas.height = (h + legend) * 2
  const c = canvas.getContext('2d')!
  c.scale(2, 2)
  draw(c, w, h, v, curves, look, { features })
  c.fillStyle = look.bg; c.fillRect(0, h, w, legend)
  c.font = '15px "JetBrains Mono Variable", ui-monospace, monospace'; c.textAlign = 'left'; c.textBaseline = 'middle'
  curves.forEach((k, i) => { const y = h + 24 + i * 28; c.fillStyle = k.color; c.fillRect(20, y - 2, 22, 4); c.fillStyle = look.ink; c.fillText(`y = ${k.label}`, 54, y) })
  return new Promise((r) => canvas.toBlob(r, 'image/png'))
}
