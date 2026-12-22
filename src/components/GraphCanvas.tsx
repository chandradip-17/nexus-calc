import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent as RPointer } from 'react'
import type { Feature } from '../engine/graph.ts'
import { draw, pxOf, pyOf, readLook, toX, zoomAt, clampView } from '../lib/plot.ts'
import type { Curve, View } from '../lib/plot.ts'
import { useSize, useTheme } from '../lib/hooks.ts'
import { cx } from './ui.tsx'

const NAMES: Record<Feature['kind'], string> = { root: 'Crosses the x-axis', max: 'Local maximum', min: 'Local minimum', intercept: 'Crosses the y-axis', intersection: 'Curves meet' }
export const featureName = (f: Feature) => NAMES[f.kind]
const num = (x: number, s: number) => String(Number(x.toFixed(Math.max(0, Math.min(9, 1 - Math.floor(Math.log10(s))))))).replace('-', '−')

export interface GraphProps { fns: { f: (x: number) => number; label: string; slot: number }[]; view: View; onView: (v: View) => void; onSize?: (w: number, h: number) => void; features?: Feature[]; active?: Feature | null; wheel?: boolean; className?: string; onHome?: () => void }
export function GraphCanvas({ fns, view, onView, onSize, features = [], active, wheel, className, onHome }: GraphProps) {
  const [box, { w, h }, host] = useSize<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const theme = useTheme()
  const [hover, setHover] = useState<{ x: number; i: number } | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const live = useRef({ view, w, h })
  live.current = { view, w, h }

  useEffect(() => { if (w && h) onSize?.(w, h) }, [w, h])
  const curves = useMemo<Curve[]>(() => { if (!host) return []; const { series } = readLook(host); return fns.map((k) => ({ f: k.f, label: k.label, color: series[k.slot % 6] })) }, [fns, host, theme])

  useEffect(() => {
    if (!canvas.current || !w || !h || !host) return
    const id = requestAnimationFrame(() => {
      const cv = canvas.current!
      const d = Math.min(3, devicePixelRatio || 1)
      if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d) }
      const c = cv.getContext('2d')!
      c.setTransform(d, 0, 0, d, 0, 0)
      draw(c, w, h, view, curves, readLook(host), { features, hover, active })
    })
    return () => cancelAnimationFrame(id)
  }, [w, h, view, curves, features, hover, active, host])

  useEffect(() => {
    if (!host || !wheel) return
    const on = (e: WheelEvent) => { e.preventDefault(); const r = host.getBoundingClientRect(); const s = live.current; onView(zoomAt(s.view, s.w, s.h, e.clientX - r.left, e.clientY - r.top, Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0028))) }
    host.addEventListener('wheel', on, { passive: false })
    return () => host.removeEventListener('wheel', on)
  }, [host, wheel, onView])

  const at = (e: RPointer) => { const r = host!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  const trace = (p: { x: number; y: number }) => {
    const near = features.find((f) => Math.hypot(pxOf(view, w, f.x) - p.x, pyOf(view, h, f.y) - p.y) < 14)
    const x = near ? near.x : toX(view, w, p.x)
    let best = -1; let d = Infinity
    curves.forEach((k, i) => { const q = Math.abs(pyOf(view, h, k.f(x)) - p.y); if (q < d) { d = q; best = i } })
    setHover(best >= 0 && d < Math.max(90, h / 4) ? { x, i: best } : null)
  }
  const move = (e: RPointer) => {
    const p = at(e)
    const prev = pointers.current.get(e.pointerId)
    if (!prev) { if (e.pointerType === 'mouse') trace(p); return }
    if (pointers.current.size === 1) { onView(clampView({ ...view, x: view.x - (p.x - prev.x) * view.sx, y: view.y + (p.y - prev.y) * view.sy })); if (hover) setHover(null) }
    else {
      const other = [...pointers.current].find(([id]) => id !== e.pointerId)![1]
      const before = Math.hypot(prev.x - other.x, prev.y - other.y)
      const after = Math.hypot(p.x - other.x, p.y - other.y)
      if (before > 4 && after > 4) onView(zoomAt(view, w, h, (p.x + other.x) / 2, (p.y + other.y) / 2, before / after))
    }
    pointers.current.set(e.pointerId, p)
  }
  const down = (e: RPointer) => { (e.target as Element).setPointerCapture(e.pointerId); pointers.current.set(e.pointerId, at(e)); if (e.pointerType !== 'mouse') trace(at(e)) }
  const up = (e: RPointer) => { pointers.current.delete(e.pointerId) }
  const key = (e: KeyboardEvent) => {
    const pan = (dx: number, dy: number) => onView(clampView({ ...view, x: view.x + dx * view.sx * 50, y: view.y + dy * view.sy * 50 }))
    const go: Record<string, () => void> = {
      ArrowLeft: () => pan(-1, 0), ArrowRight: () => pan(1, 0), ArrowUp: () => pan(0, 1), ArrowDown: () => pan(0, -1),
      '+': () => onView(zoomAt(view, w, h, w / 2, h / 2, 0.8)), '=': () => onView(zoomAt(view, w, h, w / 2, h / 2, 0.8)), '-': () => onView(zoomAt(view, w, h, w / 2, h / 2, 1.25)), '0': () => onHome?.(),
    }
    if (go[e.key] && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); go[e.key]() }
  }
  const y = hover && curves[hover.i] ? curves[hover.i].f(hover.x) : NaN
  const near = hover && features.find((f) => f.x === hover.x)
  const left = hover ? pxOf(view, w, hover.x) : 0
  return (
    <div ref={box} role="application" tabIndex={0} aria-label={`Graph of ${fns.map((f) => `y = ${f.label}`).join(', ') || 'nothing yet'}. Arrow keys move, plus and minus zoom, zero resets.`} onKeyDown={key} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setHover(null)} className={cx('relative cursor-crosshair touch-none overflow-hidden rounded-[inherit] select-none active:cursor-grabbing', className)}>
      <canvas ref={canvas} className="absolute inset-0 size-full" />
      {hover && Number.isFinite(y) && (
        <div className="pointer-events-none absolute top-3 z-10 rounded-lg border border-line-strong bg-raised px-3 py-2 text-sm shadow-card" style={left > w / 2 ? { right: w - left + 14 } : { left: left + 14 }}>
          {near && <p className="font-medium">{featureName(near)}</p>}
          <p className="flex items-center gap-2 text-muted"><span className="h-0.5 w-3.5" style={{ background: curves[hover.i].color }} />{fns[hover.i].label}</p>
          <p className="font-mono">x = {near ? near.xText : num(hover.x, view.sx)}</p><p className="font-mono">y = {near ? near.yText : num(y, view.sy)}</p>
        </div>
      )}
    </div>
  )
}
