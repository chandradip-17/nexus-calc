/** Reads printed maths from a picture, on this device. The model is served by this app, not a third party. */
import type { Worker } from 'tesseract.js'
import { components, holes, layout } from './glyphs.ts'
import type { Glyph } from './glyphs.ts'

export interface Reading { text: string; confidence: number }

let worker: Promise<Worker> | null = null
let report: (p: number, stage: string) => void = () => {}
function start(): Promise<Worker> {
  worker ??= (async () => {
    const { createWorker } = await import('tesseract.js')
    const w = await createWorker('eng', 1, { workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr', workerBlobURL: false, logger: (m) => report(m.progress, m.status) })
    return w
  })().catch((e) => { worker = null; throw e })
  return worker
}

/** Greyscale, even out the lighting, then threshold. Phone photos are rarely lit evenly. */
export function prepare(src: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const k = Math.min(3, Math.max(0.2, h > 500 ? 1400 / Math.max(w, h) : 260 / h))
  const c = document.createElement('canvas')
  const pad = 24
  const [W, H] = [Math.round(w * k), Math.round(h * k)]
  c.width = W + pad * 2; c.height = H + pad * 2
  const x = c.getContext('2d', { willReadFrequently: true })!
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height)
  x.imageSmoothingQuality = 'high'
  x.drawImage(src, pad, pad, W, H)
  const img = x.getImageData(pad, pad, W, H)
  const d = img.data
  const g = new Float32Array(W * H)
  for (let i = 0; i < g.length; i++) g[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]
  // Writing is the minority. Whichever extreme lies further from the middle tone is the ink.
  const tones = Float32Array.from({ length: Math.min(g.length, 20000) }, (_, i) => g[Math.floor((i * g.length) / Math.min(g.length, 20000))]).sort()
  const tone = (q: number) => tones[Math.floor(q * (tones.length - 1))]
  const [low, mid, high] = [tone(0.004), tone(0.5), tone(0.996)]
  if (high - mid > mid - low) for (let i = 0; i < g.length; i++) g[i] = 255 - g[i]
  const contrast = Math.max(high - mid, mid - low)
  if (contrast < 18) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); return c }
  const offset = Math.min(34, Math.max(10, contrast * 0.33))
  const S = new Float64Array((W + 1) * (H + 1))
  for (let j = 0; j < H; j++) { let row = 0; for (let i = 0; i < W; i++) { row += g[j * W + i]; S[(j + 1) * (W + 1) + i + 1] = S[j * (W + 1) + i + 1] + row } }
  const r = Math.max(12, Math.round(Math.min(W, H) / 5))
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const [a, b, e, f] = [Math.max(0, i - r), Math.max(0, j - r), Math.min(W, i + r), Math.min(H, j + r)]
    const local = (S[f * (W + 1) + e] - S[b * (W + 1) + e] - S[f * (W + 1) + a] + S[b * (W + 1) + a]) / ((e - a) * (f - b))
    // Soft threshold: keeps the anti-aliased edges the recogniser relies on.
    const v = Math.max(0, Math.min(255, (g[j * W + i] - (local - offset)) * 5 + 128))
    const o = (j * W + i) * 4
    d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255
  }
  x.putImageData(img, pad, pad)
  return c
}

/** Settles what shape alone cannot: 3 x 5 is a product, and an o beside digits is a zero. */
export function tidy(s: string): string {
  return s.replace(/[—–−]/g, '-').replace(/X/g, 'x').replace(/(?<=\d)[oO]|[oO](?=\d)/g, '0').replace(/(?<=\d)l|l(?=\d)/g, '1')
    .replace(/(?<=[\d)])x(?=\d)/g, '×').replace(/(^|[-+=×÷/(])×|×(?=[-+=)/]|$)/g, '$1x').replace(/\s*([+=×÷])\s*/g, ' $1 ').replace(/(?<=[\w)])\s*-\s*/g, ' - ').replace(/\s+/g, ' ').replace(/[.,]+$/, '').trim()
}

const SOLO = '0123456789abcdefghikmnpqrstuvwxyz√π'
const WORD = `${SOLO}ol`
export async function read(canvas: HTMLCanvasElement, onProgress: (p: number, stage: string) => void): Promise<Reading> {
  report = onProgress
  const w = await start()
  report = () => {}
  const { PSM } = await import('tesseract.js')
  const { width: W, height: H } = canvas
  const px = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data
  const mask = new Uint8Array(W * H)
  for (let i = 0; i < mask.length; i++) mask[i] = px[i * 4] < 140 ? 1 : 0
  const page = components(mask, W, H)
  const scores: number[] = []
  let mode = ''
  /** Draws just these marks, at the size the recogniser was trained on. */
  const crop = (gs: Glyph[], cap: number, raised: boolean, size: number) => {
    const ids = new Map(gs.flatMap((g) => g.ids).map((id) => [id, true]))
    const box = { x0: Infinity, y0: Infinity, x1: 0, y1: 0 }
    for (const g of page.glyphs) if (ids.has(g.ids[0])) { box.x0 = Math.min(box.x0, g.x0); box.y0 = Math.min(box.y0, g.y0); box.x1 = Math.max(box.x1, g.x1); box.y1 = Math.max(box.y1, g.y1) }
    const [bw, bh] = [box.x1 - box.x0 + 5, box.y1 - box.y0 + 5]
    const c = document.createElement('canvas'); c.width = bw; c.height = bh
    const x = c.getContext('2d')!
    const im = x.createImageData(bw, bh)
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
      const [X, Y] = [box.x0 + i - 2, box.y0 + j - 2]
      let v = 255
      if (X >= 0 && Y >= 0 && X < W && Y < H) { const at = Y * W + X; const id = page.labels[at]; if (id ? ids.has(id) : [at - 1, at + 1, at - W, at + W].some((q) => ids.has(page.labels[q] ?? 0))) v = px[at * 4] }
      im.data.set([v, v, v, 255], (j * bw + i) * 4)
    }
    x.putImageData(im, 0, 0)
    const k = size / (raised ? bh : Math.max(cap, bh * 0.7))
    const o = document.createElement('canvas'); o.width = Math.round(bw * k) + 48; o.height = Math.round(bh * k) + 48
    const y = o.getContext('2d')!
    y.fillStyle = '#fff'; y.fillRect(0, 0, o.width, o.height); y.imageSmoothingQuality = 'high'
    y.drawImage(c, 24, 24, o.width - 48, o.height - 48)
    return o
  }
  const ask = async (gs: Glyph[], cap: number, raised: boolean, size = 44) => {
    const psm = gs.length > 1 ? PSM.SINGLE_WORD : PSM.SINGLE_CHAR
    const list = raised ? '0123456789nxyk' : gs.length > 2 ? WORD : SOLO
    if (mode !== psm + list) { await w.setParameters({ tessedit_pageseg_mode: psm, tessedit_char_whitelist: list }); mode = psm + list }
    const { data } = await w.recognize(crop(gs, cap, raised, size))
    return { text: data.text.replace(/\s/g, ''), confidence: data.confidence }
  }
  /** One doubtful character is read at several sizes, and the readings vote. */
  const single = async (g: Glyph, cap: number, raised: boolean) => {
    const seen: number[] = []
    const votes = new Map<string, number>()
    for (const size of [44, 34, 58, 26]) {
      const r = await ask([g], cap, raised, size)
      if (r.text.length === 1) { votes.set(r.text, (votes.get(r.text) ?? 0) + r.confidence); seen.push(r.confidence); if (r.confidence > 93 && size === 44) break }
    }
    const [top, second] = [...votes].sort((a, b) => b[1] - a[1])
    if (!top) { scores.push(0); return '?' }
    const total = [...votes.values()].reduce((a, b) => a + b, 0)
    // Sizes that all agree are strong evidence, even when each reading alone was unsure.
    scores.push(second ? (top[1] / total) * 95 : Math.max(seen.length > 2 ? 88 : 0, top[1] / seen.length))
    return top[0]
  }
  /** The shape has the last word on 8 and 3, which look alike when small. */
  const settle = (c: string, g: Glyph) => { const k = '38'.includes(c) ? holes(page, original(g)) : -1; return k === 2 ? '8' : k === 0 ? '3' : c }
  const original = (g: Glyph) => page.glyphs.find((q) => q.ids[0] === g.ids[0]) ?? g
  let done = 0
  const lines = await layout(page, async (gs, cap, raised) => {
    onProgress(Math.min(0.95, 0.1 + ++done * 0.12), 'recognizing')
    if (gs.length > 1) { const whole = await ask(gs, cap, raised); if (whole.text.length === gs.length && whole.confidence > 85) { scores.push(...gs.map(() => whole.confidence)); return [...whole.text].map((c, i) => settle(c, gs[i])).join('') } }
    let out = ''
    for (const g of gs) out += settle(await single(g, cap, raised), g)
    return out
  })
  return { text: lines.map(tidy).filter(Boolean).join('; '), confidence: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : lines.length ? 80 : 0 }
}

/** A printed problem on paper, drawn on the spot, so the solver can be tried without a camera. */
export function sample(kind = 0): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 900; c.height = 300
  const x = c.getContext('2d')!
  const g = x.createLinearGradient(0, 0, 900, 300)
  g.addColorStop(0, '#f7f3e8'); g.addColorStop(1, '#d9d3c3')
  x.fillStyle = g; x.fillRect(0, 0, 900, 300)
  x.save(); x.translate(110, 190); x.rotate(-0.012); x.fillStyle = '#20242e'
  let at = 0
  const put = (t: string, up = false) => { x.font = `${up ? 58 : 100}px Georgia, "Times New Roman", serif`; x.fillText(t, at, up ? -46 : 0); at += x.measureText(t).width + (up ? 6 : 2) }
  if (kind === 0) { put('x'); put('2', true); put(' − 5x + 6 = 0') } else if (kind === 1) put('3x + 7 = 22'); else put('48 ÷ (2 + 4)')
  x.restore()
  return c
}
