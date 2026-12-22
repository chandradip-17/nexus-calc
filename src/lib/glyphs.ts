/**
 * Page layout for printed maths. Text recognisers read words along a line, so they lose powers, confuse − with = and
 * drop ÷. Here every mark is found first, symbols are recognised by their geometry, and only letters and digits are
 * handed to the recogniser, one group at a time.
 */
export interface Glyph { x0: number; y0: number; x1: number; y1: number; area: number; ids: number[] }
export interface Page { W: number; H: number; labels: Int32Array; glyphs: Glyph[] }
export type Read = (group: Glyph[], cap: number, raised: boolean) => Promise<string>

export function components(mask: Uint8Array, W: number, H: number): Page {
  const labels = new Int32Array(W * H)
  const glyphs: Glyph[] = []
  const stack: number[] = []
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || labels[s]) continue
    const id = glyphs.length + 1
    const g: Glyph = { x0: W, y0: H, x1: 0, y1: 0, area: 0, ids: [id] }
    labels[s] = id; stack.push(s)
    while (stack.length) {
      const p = stack.pop()!
      const x = p % W; const y = (p - x) / W
      g.area++
      if (x < g.x0) g.x0 = x; if (x > g.x1) g.x1 = x; if (y < g.y0) g.y0 = y; if (y > g.y1) g.y1 = y
      for (let j = Math.max(0, y - 1); j <= Math.min(H - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(W - 1, x + 1); i++) { const q = j * W + i; if (mask[q] && !labels[q]) { labels[q] = id; stack.push(q) } }
    }
    glyphs.push(g)
  }
  return { W, H, labels, glyphs }
}

const w = (g: Glyph) => g.x1 - g.x0 + 1
const h = (g: Glyph) => g.y1 - g.y0 + 1
const pick = (a: number[], q: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))]

function shape(p: Page, g: Glyph) {
  const has = (x: number, y: number) => g.ids.includes(p.labels[y * p.W + x])
  /** Share of ink inside a rectangle given as fractions of the glyph's own box. */
  const ink = (a: number, b: number, c: number, d: number) => {
    let n = 0; let t = 0
    for (let y = g.y0 + Math.floor(b * h(g)); y < g.y0 + Math.max(b * h(g) + 1, d * h(g)) && y <= g.y1; y++) for (let x = g.x0 + Math.floor(a * w(g)); x < g.x0 + Math.max(a * w(g) + 1, c * w(g)) && x <= g.x1; x++) { t++; if (has(x, y)) n++ }
    return t ? n / t : 0
  }
  const rows = () => {
    const mid: number[] = []; let widest = 0; let split = 0
    for (let y = g.y0; y <= g.y1; y++) { let a = -1; let b = -1; let runs = 0; let on = false; for (let x = g.x0; x <= g.x1; x++) { const q = has(x, y); if (q) { if (a < 0) a = x; b = x; if (!on) runs++ } on = q } if (runs > 1) split++; widest = Math.max(widest, b - a + 1); mid.push(((a + b) / 2 - g.x0) / w(g)) }
    const at = (f: number) => { const k = Math.floor(f * (mid.length - 1)); const s = mid.slice(Math.max(0, k - 2), k + 3); return s.reduce((x, y) => x + y, 0) / s.length }
    return { at, widest: widest / w(g), split: split / mid.length }
  }
  return { ink, rows }
}

/** Counts enclosed gaps: two in an 8, one in 0, 4, 6 and 9, none in 3. Specks do not count. */
export function holes(p: Page, g: Glyph): number {
  const [W, H] = [w(g) + 2, h(g) + 2]
  const seen = new Uint8Array(W * H)
  const solid = (x: number, y: number) => x > 0 && y > 0 && x < W - 1 && y < H - 1 && g.ids.includes(p.labels[(g.y0 + y - 1) * p.W + g.x0 + x - 1])
  let n = -1
  for (let s = 0; s < seen.length; s++) {
    if (seen[s] || solid(s % W, Math.floor(s / W))) continue
    let area = 0; const st = [s]; seen[s] = 1
    while (st.length) { const q = st.pop()!; area++; const x = q % W; const y = (q - x) / W; for (const [i, j] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (i >= 0 && j >= 0 && i < W && j < H) { const k = j * W + i; if (!seen[k] && !solid(i, j)) { seen[k] = 1; st.push(k) } } }
    if (n < 0 || area > 0.006 * W * H) n++
  }
  return n
}

const flat = (g: Glyph, cap: number) => h(g) < 0.3 * cap && w(g) > 1.8 * h(g) && w(g) > 0.22 * cap
const dot = (g: Glyph, cap: number) => h(g) < 0.32 * cap && w(g) < 0.32 * cap && !flat(g, cap)

/** Names a mark from its shape alone, or null when it needs the recogniser. */
function symbol(p: Page, g: Glyph, cap: number, base: number): string | null {
  const ratio = w(g) / h(g)
  if (flat(g, cap)) return '-'
  if (dot(g, cap)) return base - g.y1 > 0.33 * cap ? '×' : h(g) > 1.55 * w(g) || g.y1 - base > 0.12 * cap ? ',' : '.'
  const s = shape(p, g)
  if (ratio > 0.65 && ratio < 1.5 && h(g) > 0.3 * cap) {
    const corners = [s.ink(0, 0, 0.28, 0.28), s.ink(0.72, 0, 1, 0.28), s.ink(0, 0.72, 0.28, 1), s.ink(0.72, 0.72, 1, 1)]
    const best = (f: (k: number) => number) => Math.max(...Array.from({ length: 13 }, (_, i) => f(0.38 + i * 0.02)))
    if (Math.max(...corners) < 0.12 && best((k) => s.ink(k, 0, k, 1)) > 0.8 && best((k) => s.ink(0, k, 1, k)) > 0.7) return '+'
    const edges = [s.ink(0.42, 0, 0.58, 0.12), s.ink(0.42, 0.88, 0.58, 1), s.ink(0, 0.42, 0.12, 0.58), s.ink(0.88, 0.42, 1, 0.58)]
    if (Math.max(...edges) < 0.2 && s.ink(0.4, 0.4, 0.6, 0.6) > 0.55 && Math.min(...corners) > 0.16) return base - g.y1 > 0.07 * cap && h(g) < 0.85 * cap ? '×' : 'x'
  }
  if (h(g) > 0.85 * cap && ratio < 0.75) {
    const r = s.rows()
    if (r.split < 0.06) {
      const [top, mid, low] = [r.at(0.03), r.at(0.5), r.at(0.97)]
      if (ratio < 0.5 && top - mid > 0.22 && low - mid > 0.22) return '('
      if (ratio < 0.5 && mid - top > 0.22 && mid - low > 0.22) return ')'
      if (top - low > 0.5 && r.widest < 0.55 && Math.abs(mid - (top + low) / 2) < 0.12) return '/'
    }
  }
  return null
}

async function line(p: Page, all: Glyph[], read: Read): Promise<string> {
  const top = Math.max(...all.map(h))
  const tall = all.filter((g) => h(g) > 0.4 * top && w(g) < 3 * h(g))
  if (!tall.length) return ''
  const cap = pick(tall.map(h), 0.5)
  const left = [...all].sort((a, b) => a.x0 - b.x0)
  const used = new Set<Glyph>()
  const over = (a: Glyph, b: Glyph) => (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) + 1) / Math.min(w(a), w(b))
  const merge = (...gs: Glyph[]): Glyph => ({ x0: Math.min(...gs.map((g) => g.x0)), y0: Math.min(...gs.map((g) => g.y0)), x1: Math.max(...gs.map((g) => g.x1)), y1: Math.max(...gs.map((g) => g.y1)), area: gs.reduce((s, g) => s + g.area, 0), ids: gs.flatMap((g) => g.ids) })
  interface Item { g: Glyph; text: string | null; raised: boolean }
  const items: Item[] = []
  // Stacked fractions first: a bar with whole characters close above and below it.
  for (const bar of left) {
    if (h(bar) > 0.25 * cap || w(bar) < 0.45 * cap || w(bar) < 3 * h(bar)) continue
    const inside = left.filter((g) => g !== bar && !used.has(g) && g.x0 > bar.x0 - 0.15 * cap && g.x1 < bar.x1 + 0.15 * cap)
    const up = inside.filter((g) => g.y1 < bar.y0); const down = inside.filter((g) => g.y0 > bar.y1)
    const real = (gs: Glyph[]) => gs.some((g) => h(g) > 0.4 * cap)
    if (!real(up) || !real(down) || bar.y0 - Math.max(...up.map((g) => g.y1)) > 0.6 * cap || Math.min(...down.map((g) => g.y0)) - bar.y1 > 0.6 * cap) continue
    ;[bar, ...up, ...down].forEach((g) => used.add(g))
    const [a, b] = [await line(p, up, read), await line(p, down, read)]
    const side = (t: string) => (/^[\w.]+$/.test(t) ? t : `(${t})`)
    items.push({ g: merge(bar, ...up, ...down), text: `${items.length || left.some((g) => !used.has(g)) ? `(${side(a)}/${side(b)})` : `${side(a)}/${side(b)}`}`, raised: false })
  }
  // With fractions set aside, the rest share one baseline.
  const rest = tall.filter((g) => !used.has(g))
  const base = pick((rest.length ? rest : tall).map((g) => g.y1), 0.6)
  for (const g of left) {
    if (used.has(g)) continue
    used.add(g)
    const near = left.filter((q) => !used.has(q) && over(g, q) > 0.6 && Math.max(g.y0, q.y0) - Math.min(g.y1, q.y1) < 0.6 * cap)
    const bars = [g, ...near].filter((q) => flat(q, cap)); const dots = [g, ...near].filter((q) => dot(q, cap))
    if (bars.length === 2 && !dots.length) { near.forEach((q) => used.add(q)); items.push({ g: merge(...bars), text: '=', raised: false }); continue }
    if (bars.length === 1 && dots.length === 2) { near.forEach((q) => used.add(q)); items.push({ g: merge(bars[0], ...dots), text: '÷', raised: false }); continue }
    // The dot of an i or j belongs to its stem.
    const whole = near.length === 1 && dots.length === 1 && !bars.length ? (near.forEach((q) => used.add(q)), merge(g, near[0])) : g
    const raised = h(whole) > 0.3 * cap && h(whole) < 0.88 * cap && base - whole.y1 > 0.3 * cap
    const name = symbol(p, whole, cap, base)
    items.push({ g: whole, text: raised && name === '×' ? null : name, raised: raised && !['+', '-', '×'].includes(name ?? '') })
  }
  items.sort((a, b) => a.g.x0 - b.g.x0)
  // A power needs something to its left. Without it, the "raised" mark is just small print.
  let out = ''
  for (let i = 0; i < items.length;) {
    const it = items[i]
    let j = i + 1
    const raised = it.raised && /[0-9a-zA-Z)]$/.test(out)
    while (it.text === null && j < items.length && items[j].text === null && items[j].raised === it.raised && items[j].g.x0 - items[j - 1].g.x1 < 0.75 * cap) j++
    const text = it.text ?? (await read(items.slice(i, j).map((q) => q.g), cap, raised))
    out += raised && text ? `^${text.length > 1 ? `(${text})` : text}` : text
    i = j
  }
  return out.replace(/\^\((\d+)\)/g, '^$1')
}

/** Reads every line of a page. Lines come back in order from the top. */
export async function layout(page: Page, read: Read): Promise<string[]> {
  const biggest = page.glyphs.filter((g) => h(g) < 0.95 * page.H && w(g) < 0.98 * page.W)
  if (!biggest.length) return []
  const ref = pick(biggest.filter((g) => g.area > 30).map(h).concat(1), 0.7)
  const marks = biggest.filter((g) => g.area > 0.004 * ref * ref && Math.max(w(g), h(g)) > 0.07 * ref)
  if (!marks.length || marks.length > 160) return []
  // Tilt: the median slope between neighbouring characters of similar height.
  const chars = marks.filter((g) => h(g) > 0.45 * ref).sort((a, b) => a.x0 - b.x0)
  const slopes = chars.flatMap((a, i) => { const b = chars.slice(i + 1).find((q) => Math.abs(q.y1 - a.y1) < 0.6 * ref && h(q) / h(a) > 0.75 && h(q) / h(a) < 1.33); const m = b && b.x0 > a.x1 ? (b.y1 - a.y1) / (b.x0 - a.x0) : 1; return Math.abs(m) < 0.12 ? [m] : [] })
  const tilt = slopes.length > 1 ? pick(slopes, 0.5) : 0
  const level = new Map(marks.map((g) => [g, tilt * g.x0]))
  // Straightening moves each mark's box. Pixels stay put, so the box remembers its shift through ids and labels.
  const lines: Glyph[][] = []
  const mid = (g: Glyph) => (g.y0 + g.y1) / 2 - level.get(g)!
  for (const g of [...marks].sort((a, b) => h(b) - h(a))) {
    const home = lines.map((l) => ({ l, d: Math.min(...l.filter((q) => h(q) > 0.45 * ref || l.length === 1).map((q) => Math.max(0, Math.abs(mid(g) - mid(q)) - h(q) / 2))) })).sort((a, b) => a.d - b.d)[0]
    if (home && home.d < 0.42 * ref) home.l.push(g); else if (h(g) > 0.35 * ref || flat(g, ref)) lines.push([g])
  }
  // Join lines that a fraction bar ties together.
  const tied = (a: Glyph[], b: Glyph[]) => a.some((bar) => flat(bar, ref) && w(bar) > 0.6 * ref && b.some((g) => h(g) > 0.4 * ref && g.x0 > bar.x0 - 0.2 * ref && g.x1 < bar.x1 + 0.2 * ref && Math.max(g.y0 - bar.y1, bar.y0 - g.y1) < 0.6 * ref))
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) if (tied(lines[i], lines[j]) || tied(lines[j], lines[i])) { lines[i].push(...lines[j]); lines.splice(j, 1); i = -1; break }
  const texts: { y: number; t: string }[] = []
  for (const l of lines) {
    const shifted = straighten(page, l, tilt)
    const t = await line(shifted.page, shifted.glyphs, read)
    if (t) texts.push({ y: Math.min(...l.map(mid)), t })
  }
  return texts.sort((a, b) => a.y - b.y).map((q) => q.t)
}

/** Shears one line level so a baseline is a single height. */
function straighten(p: Page, l: Glyph[], tilt: number): { page: Page; glyphs: Glyph[] } {
  if (Math.abs(tilt) < 0.002) return { page: p, glyphs: l }
  const pad = Math.ceil(Math.abs(tilt) * p.W) + 2
  const H = p.H + pad * 2
  const labels = new Int32Array(p.W * H)
  const ids = new Set(l.flatMap((g) => g.ids))
  const boxes = new Map<number, Glyph>()
  for (let x = 0; x < p.W; x++) {
    const dy = Math.round(-tilt * x) + pad
    for (let y = 0; y < p.H; y++) {
      const id = p.labels[y * p.W + x]
      if (!id || !ids.has(id)) continue
      const Y = y + dy
      labels[Y * p.W + x] = id
      const g = boxes.get(id)
      if (!g) boxes.set(id, { x0: x, x1: x, y0: Y, y1: Y, area: 1, ids: [id] })
      else { g.x0 = Math.min(g.x0, x); g.x1 = Math.max(g.x1, x); g.y0 = Math.min(g.y0, Y); g.y1 = Math.max(g.y1, Y); g.area++ }
    }
  }
  return { page: { W: p.W, H, labels, glyphs: [...boxes.values()] }, glyphs: [...boxes.values()] }
}
