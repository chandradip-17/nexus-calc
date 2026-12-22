/** Reads the features of plotted functions: roots, turning points, intersections. */
import { CalcError, bigValue, big, compile, formatBig, freeSymbols, identify, parse, toFunction, toLatex, toText } from './core.ts'
import type { Node } from './core.ts'
import { minimise, scanRoots } from './solve.ts'

export interface PlotFn { source: string; latex: string; params: string[]; f: (x: number) => number; node: Node }
export function parsePlot(source: string, values: Record<string, number> = {}): PlotFn {
  let s = source.trim()
  const m = s.match(/^(?:y|[a-zA-Z]\s*\(\s*x\s*\))\s*=\s*(.+)$/)
  if (m) s = m[1]
  if (s.includes('=')) throw new CalcError('Write this as y = ... so it can be plotted.')
  const node = parse(s, { free: 'any' })
  const params = freeSymbols(node).filter((n) => n !== 'x')
  if (params.includes('y')) throw new CalcError('Write this as y = ... so it can be plotted.')
  if (params.length > 5) throw new CalcError('Up to five adjustable letters are supported.')
  const scope = Object.fromEntries(params.map((p) => [p, values[p] ?? 1]))
  return { source, latex: toLatex(node), params, f: toFunction(node, 'x', scope), node: params.length ? bind(node, scope) : node }
}
const bind = (n: Node, scope: Record<string, number>): Node => parse(toText(n), { free: ['x'], vars: Object.fromEntries(Object.entries(scope).map(([k, v]) => [k, `(${v})`])) })

export interface Feature { kind: 'root' | 'max' | 'min' | 'intercept' | 'intersection'; x: number; y: number; xText: string; yText: string; fns: number[] }

const nameValue = (v: number): string => {
  if (Math.abs(v) < 1e-9) return '0'
  const near = Number(v.toPrecision(10))
  if (Math.abs(near - Math.round(near)) < 1e-9) return String(Math.round(near))
  return String(Number(v.toPrecision(6)))
}
/** Names a coordinate exactly when 64-digit refinement confirms it. */
function exactRoot(node: Node, x0: number): { x: number; text: string } {
  const B = big()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const num = (v: string | number) => B.bignumber(String(v)) as any
  try {
    const f = compile(node, 'k64', 'rad')
    let v = num(x0)
    for (let i = 0; i < 9; i++) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const y = f({ x: v }) as any
      if (!B.isBigNumber(y) || y.isZero()) break
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const d = (B.subtract(f({ x: v.plus('1e-20') }) as any, y) as any).div('1e-20')
      if (d.isZero()) break
      v = v.minus(y.div(d))
    }
    if (v.minus(x0).abs().lt(1e-4)) { const id = v.abs().lt('1e-30') ? { text: '0' } : identify(v); return { x: Number(v), text: id && id.text.length < 12 ? id.text : nameValue(Number(v)) } }
  } catch { /* fall through */ }
  return { x: x0, text: nameValue(x0) }
}

export function analyse(fns: (PlotFn | null)[], from: number, to: number): Feature[] {
  const out: Feature[] = []
  const w = to - from
  fns.forEach((p, i) => {
    if (!p) return
    const { f, node } = p
    const at0 = f(0)
    if (from <= 0 && to >= 0 && Number.isFinite(at0)) { const b = bigValue(node, { x: big().bignumber(0) as never }); const id = b && identify(b); out.push({ kind: 'intercept', x: 0, y: at0, xText: '0', yText: id && id.text.length < 12 ? id.text : b ? formatBig(b, 6) : nameValue(at0), fns: [i] }) }
    const N = 1500
    const h = w / N
    const ys = Array.from({ length: N + 1 }, (_, k) => f(from + k * h))
    const finite = ys.filter(Number.isFinite)
    const flat = finite.length > 0 && Math.max(...finite) - Math.min(...finite) < 1e-12
    if (flat) return
    for (const r of scanRoots(f, from, to, 3000).slice(0, 40)) { const e = exactRoot(node, r); out.push({ kind: 'root', x: e.x, y: 0, xText: e.text, yText: '0', fns: [i] }) }
    for (let k = 1; k < N; k++) {
      const [a, b, c] = [ys[k - 1], ys[k], ys[k + 1]]
      if (![a, b, c].every(Number.isFinite)) continue
      const max = b > a && b >= c
      const min = b < a && b <= c
      if (!max && !min) continue
      const x = minimise((t) => (max ? -f(t) : f(t)), from + (k - 1) * h, from + (k + 1) * h)
      const y = f(x)
      // Next to a pole the values swing wildly; a real turning point is locally flat.
      if (!Number.isFinite(y) || Math.abs(f(x + h * 0.01) - y) > 0.05 * Math.max(Math.abs(a - b), Math.abs(c - b), 1e-300) + 1e-9 * Math.max(1, Math.abs(y))) continue
      const nx = Math.abs(x) < 1e-6 * Math.max(1, w / 20) ? 0 : x
      const snap = Number(nx.toPrecision(6))
      const same = Math.abs(f(snap) - y) <= 1e-12 * Math.max(1, Math.abs(y))
      const px = same ? snap : nx
      out.push({ kind: max ? 'max' : 'min', x: px, y: f(px), xText: nameValue(px), yText: nameValue(f(px)), fns: [i] })
    }
  })
  for (let i = 0; i < fns.length; i++) for (let j = i + 1; j < fns.length; j++) {
    const [p, q] = [fns[i], fns[j]]
    if (!p || !q) continue
    const d = (x: number) => p.f(x) - q.f(x)
    if ([0.13, 0.37, 0.71].every((t) => Math.abs(d(from + t * w)) < 1e-12)) continue
    const diff = new (big().OperatorNode)('-', 'subtract', [p.node, q.node]) as Node
    for (const r of scanRoots(d, from, to, 3000).slice(0, 40)) { const e = exactRoot(diff, r); const y = p.f(e.x); out.push({ kind: 'intersection', x: e.x, y, xText: e.text, yText: nameValue(y), fns: [i, j] }) }
  }
  return out
}
