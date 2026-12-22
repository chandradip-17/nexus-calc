import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { Aperture, Camera as CameraIcon, FileImage, ImageUp, RotateCcw, ScanLine, X } from 'lucide-react'
import type { Reply } from '../assistant/types.ts'
import { Tex, Prose } from '../components/Tex.tsx'
import { ResultCard } from '../components/Results.tsx'
import { Button, Card, cx, Empty, ErrorNote, Field, Input, PageHeader } from '../components/ui.tsx'
import { parse, toLatex } from '../engine/core.ts'
import { answerOnce } from '../lib/chat.ts'
import { useAi, useOnline, useTitle } from '../lib/hooks.ts'
import { useHistory, useSettings } from '../lib/store.ts'
import { prepare, read, sample } from '../lib/ocr.ts'

interface Box { x: number; y: number; w: number; h: number }
type Stage = { name: 'idle' } | { name: 'reading'; note: string; p: number } | { name: 'read'; confidence: number | null; by: string } | { name: 'error'; text: string }
const latex = (s: string) => { try { return s.split(';').map((l) => l.split('=').map((q) => toLatex(parse(q, { free: 'any' }))).join(' = ')).join(',\\quad ') } catch { return null } }

export default function Camera() {
  useTitle('Camera Solver')
  const ai = useAi()
  const online = useOnline()
  const useModel = useSettings((s) => s.useModel) && !!ai && online
  const add = useHistory((s) => s.add)
  const [image, setImage] = useState<HTMLCanvasElement | null>(null)
  const [url, setUrl] = useState('')
  const [box, setBox] = useState<Box | null>(null)
  const [stage, setStage] = useState<Stage>({ name: 'idle' })
  const [text, setText] = useState('')
  const [answer, setAnswer] = useState<Reply | null>(null)
  const [live, setLive] = useState(false)
  const [over, setOver] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const from = useRef<{ x: number; y: number } | null>(null)
  const job = useRef(0)

  const solve = (t: string) => { if (!t.trim()) return; const r = answerOnce(t); setAnswer(r); const c = r.cards[0]; if (c) add({ kind: 'solution', input: t, result: c.type === 'solution' ? c.solution.answerText : c.type === 'evaluation' ? c.result.text : r.text.slice(0, 80), checked: c.type === 'solution' ? c.solution.verification.status === 'verified' : c.type === 'evaluation' && c.result.verification.status === 'verified', to: `/assistant?q=${encodeURIComponent(t)}` }) }
  const scan = async (src: HTMLCanvasElement, crop: Box | null) => {
    const id = ++job.current
    setAnswer(null); setText(''); setStage({ name: 'reading', note: 'Getting the reader ready', p: 0 })
    const c = crop ?? { x: 0, y: 0, w: src.width, h: src.height }
    const part = document.createElement('canvas'); part.width = c.w; part.height = c.h
    part.getContext('2d')!.drawImage(src, c.x, c.y, c.w, c.h, 0, 0, c.w, c.h)
    try {
      let got: { text: string; confidence: number | null; by: string } | null = null
      if (useModel) try {
        const res = await fetch('/api/ai/vision', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image: part.toDataURL('image/jpeg', 0.9) }) })
        if (res.ok) { const r = (await res.json()) as { expression: string; confident: boolean }; if (r.expression.trim()) got = { text: r.expression, confidence: r.confident ? 95 : 60, by: ai!.model } }
      } catch { /* the on-device reader takes over */ }
      if (!got) { const r = await read(prepare(part, c.w, c.h), (p, s) => { if (id === job.current) setStage({ name: 'reading', p, note: /recogniz/i.test(s) ? 'Reading the picture' : 'Getting the reader ready' }) }); got = { ...r, by: 'this device' } }
      if (id !== job.current) return
      if (!got.text.trim()) { setStage({ name: 'error', text: 'I could not find any maths there. Try a closer, sharper picture, or drag a box around the problem.' }); return }
      setText(got.text); setStage({ name: 'read', confidence: got.confidence, by: got.by }); solve(got.text)
    } catch (e) { console.error(e); if (id === job.current) setStage({ name: 'error', text: 'The reader could not start. It needs a connection the first time it is used.' }) }
  }
  const take = (c: HTMLCanvasElement) => { setImage(c); setUrl(c.toDataURL('image/jpeg', 0.92)); setBox(null); setLive(false); void scan(c, null) }
  const open = async (f?: File | null) => {
    if (!f) return
    if (!f.type.startsWith('image/')) { setStage({ name: 'error', text: 'That file is not a picture.' }); return }
    try { const b = await createImageBitmap(f, { imageOrientation: 'from-image' }); const k = Math.min(1, 2200 / Math.max(b.width, b.height)); const c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height); take(c) } catch { setStage({ name: 'error', text: 'That picture could not be opened. Try a PNG or JPEG.' }) }
  }
  useEffect(() => { const on = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].find((q) => q.type.startsWith('image/')); if (f) void open(f) }; addEventListener('paste', on); return () => removeEventListener('paste', on) })
  const reset = () => { job.current++; setImage(null); setUrl(''); setBox(null); setText(''); setAnswer(null); setStage({ name: 'idle' }) }

  const at = (e: PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * image!.width, y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * image!.height } }
  const drag = (e: PointerEvent) => { if (!from.current) return; const p = at(e); const f = from.current; setBox({ x: Math.min(p.x, f.x), y: Math.min(p.y, f.y), w: Math.abs(p.x - f.x), h: Math.abs(p.y - f.y) }) }
  const drop = () => { from.current = null; if (box && image) { if (box.w > 30 && box.h > 16) void scan(image, box); else setBox(null) } }
  const typeset = text ? latex(text) : null
  return (
    <>
      <PageHeader title="Camera Solver" actions={image && <Button icon={RotateCcw} onClick={reset}>Start again</Button>}>Photograph a printed problem. Check what was read, then see it solved and tested.</PageHeader>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void open(e.target.files?.[0]); e.target.value = '' }} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card>
          {live ? <Viewfinder onShot={take} onClose={() => setLive(false)} /> : image ? (
            <>
              <div className="relative touch-none overflow-hidden rounded-xl select-none" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); from.current = at(e) }} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop} style={{ cursor: 'crosshair' }}>
                <img src={url} alt="Your problem" draggable={false} className="block w-full" />
                {box && <div className="absolute border-2 border-blue bg-blue/10" style={{ left: `${(box.x / image.width) * 100}%`, top: `${(box.y / image.height) * 100}%`, width: `${(box.w / image.width) * 100}%`, height: `${(box.h / image.height) * 100}%` }} />}
              </div>
              <p className="mt-3 text-sm text-muted">Drag a box over the problem to read only that part.</p>
            </>
          ) : (
            <div onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void open(e.dataTransfer.files[0]) }} className={cx('grid justify-items-center gap-5 rounded-xl border-2 border-dashed px-5 py-12 text-center transition-colors', over ? 'border-blue bg-blue-soft' : 'border-line-strong')}>
              <ScanLine size={34} className="text-blue-text" aria-hidden />
              <div><p className="text-lg font-semibold">Add a picture of the problem</p><p className="mt-1 text-muted">Drop it here, paste it, or use one of these.</p></div>
              <div className="flex flex-wrap justify-center gap-2"><Button variant="primary" icon={CameraIcon} onClick={() => setLive(true)}>Use the camera</Button><Button icon={ImageUp} onClick={() => file.current?.click()}>Choose a picture</Button></div>
              <div className="flex flex-wrap items-center justify-center gap-1.5 border-t border-line pt-5 text-sm text-muted">No picture to hand? {['A quadratic', 'A linear equation', 'A sum'].map((n, i) => <Button key={n} size="sm" icon={FileImage} onClick={() => take(sample(i))}>{n}</Button>)}</div>
            </div>
          )}
          <p className="mt-4 text-sm text-faint">{useModel ? `Pictures are sent to ${ai!.model} to be read. Turn this off in Settings to keep them on this device.` : 'Pictures are read on this device and never uploaded. Printed text works best. Handwriting is hit and miss.'}</p>
        </Card>
        <div className="grid min-w-0 gap-5">
          {stage.name === 'idle' && <Card><Empty icon={ScanLine} title="Waiting for a picture">You will see the equation it read, the solution, the steps and the check.</Empty></Card>}
          {stage.name === 'reading' && <Card><div role="status" className="py-8 text-center"><p className="breathe font-medium">{stage.note}</p><div className="mx-auto mt-4 h-1.5 max-w-60 overflow-hidden rounded-full bg-line"><div className="h-full origin-left bg-blue transition-transform duration-300" style={{ transform: `scaleX(${Math.max(0.04, stage.p)})` }} /></div></div></Card>}
          {stage.name === 'error' && <ErrorNote>{stage.text}</ErrorNote>}
          {stage.name === 'read' && <Card title="What was read">
            {typeset && <Tex block className="mb-4 text-[1.25rem]">{typeset}</Tex>}
            <form onSubmit={(e) => { e.preventDefault(); solve(text) }} className="flex items-end gap-2"><Field className="flex-1" label="Fix anything it got wrong"><Input value={text} onChange={(e) => { setText(e.target.value); setAnswer(null) }} className="font-mono" /></Field><Button type="submit" variant="primary">Solve</Button></form>
            {stage.confidence !== null && <p className={cx('mt-3 text-sm', stage.confidence < 75 ? 'text-amber-text' : 'text-muted')}>Read by {stage.by} with {Math.round(stage.confidence)}% confidence.{stage.confidence < 75 && ' Compare it with your picture before trusting the answer.'}</p>}
          </Card>}
          {answer && <Card title={answer.cards.length ? 'Solution' : undefined}>{answer.cards.length ? <ResultCard card={answer.cards[0]} /> : <Prose>{answer.text}</Prose>}</Card>}
        </div>
      </div>
    </>
  )
}
function Viewfinder({ onShot, onClose }: { onShot: (c: HTMLCanvasElement) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let stream: MediaStream | null = null
    let gone = false
    if (!navigator.mediaDevices?.getUserMedia) { setError('This browser cannot use the camera here. Choose a picture instead.'); return }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } } }).then((s) => { stream = s; if (gone) { s.getTracks().forEach((t) => t.stop()); return } video.current!.srcObject = s }).catch((e: DOMException) => setError(e.name === 'NotAllowedError' ? 'The camera is blocked. Allow it in your browser’s site settings, or choose a picture.' : 'No camera was found. Choose a picture instead.'))
    return () => { gone = true; stream?.getTracks().forEach((t) => t.stop()) }
  }, [])
  const shoot = () => { const v = video.current!; const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d')!.drawImage(v, 0, 0); onShot(c) }
  if (error) return <div className="grid gap-4"><ErrorNote>{error}</ErrorNote><Button onClick={onClose}>Back</Button></div>
  return (
    <div className="grid gap-3"><video ref={video} autoPlay playsInline muted onLoadedData={() => setReady(true)} className="aspect-4/3 w-full rounded-xl bg-sunken object-cover" /><div className="flex justify-center gap-2"><Button icon={X} onClick={onClose}>Cancel</Button><Button variant="primary" icon={Aperture} disabled={!ready} onClick={shoot}>Take the picture</Button></div></div>
  )
}
